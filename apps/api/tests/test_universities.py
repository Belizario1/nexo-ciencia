"""Integrity checks for the catalogue shared by Buscar, Atlas and Biblioteca."""
from collections import Counter
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from apps.api.app.main import app
from apps.api.app.repository import (
    ALICIA_SOURCE, UNIVERSITY_SOURCE, alicia_document, load_catalog, project_alicia,
)
from apps.api.app.universities import UNIVERSITIES


def example():
    return {
        "university_id": "unt", "title": "Software para el estudio del agua",
        "oai_id": "oai:dspace.unitru.edu.pe:20.500.14414/123",
        "alicia_id": "UNIT_" + "a" * 32, "year": 2022,
        "authors": ["Autor de prueba"], "keywords": ["Software"],
    }


class InstitutionalIdentityTests(unittest.TestCase):
    def test_reject_inconsistent_or_invalid_identifiers(self):
        for change in (
            {"university_id": "unap"}, {"university_id": "otra"},
            {"university_id": "unsa"}, {"alicia_id": "UNSA_" + "b" * 32},
            {"oai_id": "oai:repositorio.unsa.edu.pe:20.500.14414/123"},
            {"oai_id": "oai:dspace.unitru.edu.pe:20.500.12773/123"},
            {"oai_id": "oai:dspace.unitru.edu.pe:20.500.14414/123?otra"},
            {"alicia_id": example()["alicia_id"] + "/otra"},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                alicia_document(example() | change)

    def test_aliased_handle_and_reused_alicia_id_are_duplicates(self):
        other_domain = example() | {
            "oai_id": "oai:repositorio.unitru.edu.pe:20.500.14414/123",
            "alicia_id": "UNIT_" + "b" * 32,
        }
        self.assertEqual(alicia_document(example()).id, alicia_document(other_domain).id)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "alicia.jsonl"
            for second in (other_domain, example() | {"oai_id": example()["oai_id"] + "4"}):
                path.write_text(json.dumps(example()) + "\n" + json.dumps(second), encoding="utf-8")
                with self.subTest(second=second), self.assertRaisesRegex(ValueError, "line 2: Duplicate"):
                    project_alicia(path)

    def test_external_metadata_does_not_inherit_unap_defaults(self):
        public = alicia_document(example()).public()
        self.assertEqual(public["university_label"], "UNT")
        self.assertEqual(public["university"], "Universidad Nacional de Trujillo")
        self.assertEqual(public["original_url"], "https://hdl.handle.net/20.500.14414/123")
        self.assertEqual(public["alicia_url"], "https://alicia.concytec.gob.pe/vufind/Record/" + example()["alicia_id"])
        for key in ("career", "school_id", "academic_area", "metadata_license", "document_license"):
            self.assertFalse(public[key], key)


@unittest.skipUnless(UNIVERSITY_SOURCE.is_file() and ALICIA_SOURCE.is_file(), "Local multi-university sample unavailable")
class MultiUniversityCatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = cls.enterClassContext(tempfile.TemporaryDirectory())
        cls.enterClassContext(patch.dict(os.environ, {"NEXO_DATABASE": str(Path(folder) / "catalog.sqlite3")}))
        os.environ.pop("NEXO_SOURCE", None)
        cls.client = cls.enterClassContext(TestClient(app))
        cls.discovery = cls.client.get("/api/discover").json()
        cls.graph = cls.client.get("/api/atlas").json()

    def test_external_sources_are_distinct_and_correctly_attributed(self):
        originals = [json.loads(line) for line in ALICIA_SOURCE.read_text(encoding="utf-8").splitlines()]
        documents = [n["research"] for n in self.graph["nodes"]]
        self.assertEqual(len(documents), len({d["id"] for d in documents}))
        external = {d["id"]: d for d in documents if d["university_id"] != "unap"}
        self.assertEqual(len(external), len(originals))
        self.assertEqual(len({d["alicia_url"] for d in external.values()}), len(external))
        for row in originals:
            handle = row["oai_id"].split(":")[-1]
            record = external["hdl:" + handle]
            self.assertEqual(record["university_id"], row["university_id"])
            self.assertEqual(record["original_url"], "https://hdl.handle.net/" + handle)
            self.assertTrue(record["alicia_url"].endswith("/" + row["alicia_id"]))
            self.assertEqual(record["title"], row["title"])

    def test_filters_pagination_and_detail(self):
        nodes = [n["research"] for n in self.graph["nodes"]]
        totals = Counter(d["university_id"] for d in nodes)
        self.assertEqual(set(totals), set(UNIVERSITIES))
        self.assertEqual(self.discovery["total"], sum(totals.values()))
        self.assertEqual(self.discovery["universities"], self.graph["universities"])
        self.assertEqual({u["id"]: u["count"] for u in self.discovery["universities"]}, totals)
        for key, institution in UNIVERSITIES.items():
            with self.subTest(university=key):
                ids = set()
                for offset in range(0, totals[key], 50):
                    page = self.client.get("/api/search", params={"university": key, "limit": 50, "offset": offset}).json()
                    self.assertEqual(page["total"], totals[key])
                    self.assertTrue(all(d["university_id"] == key for d in page["items"]))
                    ids.update(d["id"] for d in page["items"])
                self.assertEqual(ids, {d["id"] for d in nodes if d["university_id"] == key})
                first = min(ids)
                detail = self.client.get("/api/research", params={"id": first}).json()
                self.assertEqual(detail["university"], institution.name)
                self.assertEqual(detail["university_label"], institution.label)
                self.assertEqual(detail["original_url"], next(d["original_url"] for d in nodes if d["id"] == first))
        self.assertEqual(self.client.get("/api/search?university=otra").status_code, 400)

    def test_cross_university_connections_and_routes(self):
        docs = {n["research"]["id"]: n["research"] for n in self.graph["nodes"]}
        cross = [e for e in self.graph["edges"]
                 if docs[e["source"]]["university_id"] != docs[e["target"]]["university_id"]]
        self.assertTrue(cross)
        for summary in (self.discovery, self.graph):
            self.assertEqual(summary["interuniversity_connections"], len(cross))
        source, target = cross[0]["source"], cross[0]["target"]
        route = self.client.get("/api/routes", params={"origin": source, "destination": target}).json()
        self.assertEqual(route["bfs"]["nodes"], [source, target])
        self.assertLessEqual(route["dijkstra"]["cost"], route["bfs"]["cost"])

    def test_explicit_source_is_isolated(self):
        with tempfile.TemporaryDirectory() as tmp:
            docs = load_catalog(source=UNIVERSITY_SOURCE, database=Path(tmp) / "isolated.sqlite3")
        self.assertEqual({d.university_id for d in docs}, {"unap"})
        self.assertEqual(len(docs), next(u["count"] for u in self.discovery["universities"] if u["id"] == "unap"))
