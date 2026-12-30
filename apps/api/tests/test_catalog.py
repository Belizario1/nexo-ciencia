import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from apps.api.app.algorithms import SearchEngine, Trie, classify, normalize
from apps.api.app.main import app
from apps.api.app.models import Research
from apps.api.app.repository import SOURCE, UNIVERSITY_SOURCE, project


def doc(identity, title, keywords, year=2024, authors=None, categories=None):
    return Research(identity, title, authors or ["Autor Ejemplo"], year, "Sistemas", keywords,
                    categories or classify(title, keywords), "https://hdl.handle.net/20.500.14082/123",
                    None, "CC BY-NC-SA 4.0", None)


class AlgorithmTests(unittest.TestCase):
    def setUp(self):
        self.engine = SearchEngine([
            doc("a", "Ingeniería de software para redes", ["software", "redes"], 2024),
            doc("b", "Investigación de software", ["software", "scrum"], 2023),
            doc("c", "Ciberseguridad aplicada", ["criptografía"], 2021, ["María Pérez"]),
        ])

    def test_spanish_and_weighted_search(self):
        self.assertEqual(normalize("Árbol, INGENIERÍA"), "arbol, ingenieria")
        result = self.engine.search("ingenieria software")
        # A receives higher title weight; B matches the classified Software area.
        self.assertEqual([r["id"] for r in result["items"]], ["a", "b"])
        self.assertEqual([r["id"] for r in self.engine.search("redes software")["items"]], ["a"])
        self.assertEqual(self.engine.search("maria perez")["total"], 1)
        self.assertEqual(self.engine.search("software noexiste")["total"], 0)

    def test_trie_and_prefix(self):
        trie = Trie()
        trie.insert("datos", 3); trie.insert("dataset", 1); trie.insert("dato", 2)
        self.assertEqual(trie.completions("dat"), ["datos", "dato", "dataset"])
        self.assertEqual(self.engine.suggest("soft"), ["software"])
        self.assertEqual(trie.completions("xyz"), [])

    def test_filters_and_pagination(self):
        result = self.engine.search(category="software", from_year=2024)
        self.assertEqual([r["id"] for r in result["items"]], ["a"])
        self.assertEqual(self.engine.search("software", offset=1, limit=1)["total"], 2)
        self.assertEqual(self.engine.search(sort="oldest")["items"][0]["id"], "c")

    def test_explain_similarity(self):
        related = self.engine.related("a")
        self.assertEqual(related[0]["research"]["id"], "b")
        self.assertIn("software", related[0]["terms"])
        self.assertEqual(related[0]["relation"], "thematic_similarity")
        self.assertGreater(related[0]["score"], .12)
        self.assertNotIn("c", [r["research"]["id"] for r in related])

    def test_related_reuses_ranking_and_preserves_response(self):
        related = self.engine.related("a", 1)
        related[0]["terms"].append("mutation")
        with patch.object(self.engine, "_rank_related", side_effect=AssertionError("ranking repeated")):
            refreshed = self.engine.related("a")
        self.assertNotIn("mutation", refreshed[0]["terms"])
        self.assertEqual(refreshed[0]["research"]["id"], "b")



class RealCatalogIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.env = patch.dict(os.environ, {"NEXO_SOURCE": str(SOURCE), "NEXO_DATABASE": str(Path(cls.temp.name) / "catalog.sqlite3")})
        cls.env.start()
        cls.client = TestClient(app)
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)
        cls.env.stop()
        cls.temp.cleanup()

    def test_real_catalog_and_licenses(self):
        data = self.client.get("/api/discover").json()
        self.assertEqual(data["total"], 150)
        counts = {c["id"]: c["count"] for c in data["categories"]}
        original = {"ia": 19, "software": 66, "datos": 16, "redes": 5, "seguridad": 7, "iot": 4}
        self.assertEqual({key: counts[key] for key in original}, original)
        rows = self.client.get("/api/search", params={"limit": 150}).json()["items"]
        self.assertEqual(len({r["id"] for r in rows}), 150)
        self.assertEqual(sum(r["document_license"] is None for r in rows), 11)
        self.assertTrue(all(r["abstract"] is None and r["access_status"] is None for r in rows))
        self.assertTrue(all(r["metadata_license"] == "CC BY-NC-SA 4.0" for r in rows))
        self.assertTrue(all(r["original_url"].startswith("https://repositorio.unap.edu.pe/") for r in rows))
        self.assertTrue(all(r["repository_link_status"] in {"valid", "invalid", "unverifiable"} for r in rows))
        audit = SOURCE.with_name("repository-links.json")
        if audit.exists():
            links = json.loads(audit.read_text(encoding="utf-8"))["items"]
            self.assertEqual(set(links), {r["id"] for r in rows})
            for row in rows:
                self.assertEqual(row["original_url"], links[row["id"]]["url"])
                self.assertEqual(row["repository_uuid"], links[row["id"]]["repository_uuid"])
        self.assertNotIn("advisors", rows[0])

    def test_api_responses_prevent_browser_caching(self):
        for path in ("/api/discover", "/api/atlas", "/api/search?limit=1", "/api/research?id=missing"):
            response = self.client.get(path)
            self.assertEqual(response.headers.get("Cache-Control"), "no-store")
            self.assertEqual(response.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(self.client.get("/api/discover").json()["recent"],
                         self.client.get("/api/search?limit=8").json()["items"])

    def test_search_filter_detail_and_errors(self):
        rows = self.client.get("/api/search", params={"q": "software", "category": "software",
                                                          "from_year": 2020, "limit": 150}).json()
        self.assertGreater(rows["total"], 0)
        self.assertTrue(all(x["year"] >= 2020 and "software" in x["categories"] for x in rows["items"]))
        d = self.client.get("/api/research", params={"id": rows["items"][0]["id"]}).json()
        self.assertTrue(d["title"])
        self.assertTrue(all(r["relation"] == "thematic_similarity" and r["terms"] for r in d["related"]))
        self.assertEqual(self.client.get("/api/research", params={"id":"unknown"}).status_code, 404)
        self.assertEqual(self.client.get("/api/search", params={"from_year":2025,"to_year":2010}).status_code, 400)
        self.assertEqual(self.client.get("/api/search", params={"q":"xyznonexistent"}).json()["total"], 0)
        self.assertTrue(self.client.get("/api/suggest", params={"q":"soft"}).json()["suggestions"])

    def test_school_filter(self):
        school = self.client.get("/api/discover").json()["schools"][0]
        rows = self.client.get("/api/search", params={"school": school["id"], "limit": 150}).json()
        self.assertEqual(rows["total"], school["count"])
        self.assertTrue(all(item["school_id"] == school["id"] for item in rows["items"]))
        self.assertEqual(self.client.get("/api/search", params={"school": "missing"}).status_code, 400)


@unittest.skipUnless(UNIVERSITY_SOURCE.is_file(), "University sample has not been imported")
class UniversityProjectionTests(unittest.TestCase):
    def test_scope_preservation_and_school_filter(self):
        initial = project(SOURCE)
        expanded = project(UNIVERSITY_SOURCE)
        documents = {d.id: d for d in expanded}
        self.assertEqual(len(documents), len(expanded))
        for old in initial:
            self.assertIn(old.id, documents)
            self.assertEqual(documents[old.id].original_url, old.original_url)
            self.assertEqual(documents[old.id].title, old.title)
        engine = SearchEngine(expanded)
        schools = engine.schools()
        self.assertGreater(len(schools), 1)
        self.assertEqual(sum(s["count"] for s in schools), len(expanded))
        for school in schools:
            result = engine.search(school=school["id"], limit=150)
            self.assertEqual(result["total"], school["count"])
            self.assertTrue(all(d["school_id"] == school["id"] for d in result["items"]))


if __name__ == "__main__":
    unittest.main()
