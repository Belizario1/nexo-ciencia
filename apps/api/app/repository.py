"""Rebuild SQLite from independent local sources, preserving the original UNA corpus."""
import json
import os
from pathlib import Path
import re
import sqlite3
from contextlib import closing

from .algorithms import classify
from .models import Research
from .universities import UNIVERSITIES
from scripts.unap_links import resolve_link

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "data/local/audit-20261222T041938409156Z/records.jsonl"
UNIVERSITY_SOURCE = ROOT / "data/local/university/records.jsonl"
ALICIA_SOURCE = ROOT / "data/local/repositories/alicia.jsonl"
DATABASE = ROOT / "data/local/nexo-003.sqlite3"
PRIVATE = re.compile(r"\b(?:DNI|pasaporte|passport)\s*[:#-]?\s*[A-Z0-9-]{5,20}\b|[\w.+%-]+@[\w.-]+\.[A-Za-z]{2,}|(?<!\d)\d{8}(?!\d)", re.I)


def public_text(value):
    return value if isinstance(value, str) and value.strip() and not PRIVATE.search(value) else None


def project(source: Path) -> list[Research]:
    documents = []
    seen = set()
    audit_path = source.with_name("repository-links.json")
    links = json.loads(audit_path.read_text(encoding="utf-8"))["items"] if audit_path.is_file() else {}
    scope_path = source.with_name("scope.json")
    scopes = {entry["uuid"]: entry for entry in json.loads(scope_path.read_text(encoding="utf-8"))["scopes"]} if scope_path.is_file() else {}
    pilot_scope = "850fa4d3-86b2-413d-b481-490fd483cc0f"
    for line in source.read_text(encoding="utf-8").splitlines():
        raw = json.loads(line)
        identity = raw.get("persistent_id", "")
        if not re.fullmatch(r"hdl:20\.500\.14082/\d+", identity) or identity in seen:
            raise ValueError("Invalid or duplicate UNAP handle")
        scope = raw.get("provenance", {}).get("collection_uuid")
        if scope != pilot_scope and scope not in scopes:
            raise ValueError("Unexpected UNAP community")
        area = scopes.get(scope, {}).get("area", "Ciencias de la Ingeniería")
        if scope != pilot_scope and raw["career"] != scopes[scope]["name"]:
            raise ValueError("Unexpected academic scope label")
        title = public_text(raw.get("title"))
        if not title:
            continue
        keywords = [t for k in raw.get("keywords", []) if (t := public_text(k))]
        authors = [t for a in raw.get("authors", []) if (t := public_text(a))]
        url = "https://hdl.handle.net/" + identity.removeprefix("hdl:")
        if raw.get("original_url") != url or raw.get("metadata_license") != "CC BY-NC-SA 4.0":
            raise ValueError("Missing attribution or invalid original URL")
        url, uuid, status = resolve_link(identity.removeprefix("hdl:"), raw, links.get(identity))
        documents.append(Research(identity, title, authors, raw.get("year"),
            raw["career"], keywords, classify(title, keywords), url,
            raw.get("document_license"), raw["metadata_license"], raw.get("document_type"), uuid, status, scope, area))
        seen.add(identity)
    if not documents:
        raise ValueError("No records permitted")
    return documents


def alicia_document(row: dict) -> Research:
    key = row["university_id"]
    if key not in UNIVERSITIES or key == "unap":
        raise ValueError("Unexpected external institution")
    handle = UNIVERSITIES[key].resolve(row["oai_id"], row["alicia_id"])
    title, year = public_text(row["title"]), row["year"]
    if not title or type(year) is not int or not 1000 <= year <= 9999:
        raise ValueError("Invalid title or publication year")
    if not all(isinstance(row[name], list) for name in ("authors", "keywords")):
        raise ValueError("Invalid bibliographic fields")
    authors = [text for a in row["authors"] if (text := public_text(a))]
    keywords = [text for k in row["keywords"] if (text := public_text(k))]
    # ALICIA's bibliographic fields do not always identify a school or a licence.
    return Research(id="hdl:" + handle, title=title, authors=authors, year=year,
                    career="", keywords=keywords, categories=classify(title, keywords),
                    original_url="https://hdl.handle.net/" + handle,
                    document_license=None, metadata_license=None, document_type=public_text(row.get("document_type")),
                    university_id=key, alicia_url="https://alicia.concytec.gob.pe/vufind/Record/" + row["alicia_id"])


def project_alicia(source: Path) -> list[Research]:
    documents = []
    handles, links = set(), set()
    with source.open(encoding="utf-8") as file:
        for number, line in enumerate(file, 1):
            try:
                document = alicia_document(json.loads(line))
                if document.id in handles or document.alicia_url in links:
                    raise ValueError("Duplicate identifier")
            except (ValueError, KeyError, TypeError, AttributeError) as exc:
                raise ValueError(f"Invalid ALICIA record on line {number}: {exc}") from exc
            handles.add(document.id)
            links.add(document.alicia_url)
            documents.append(document)
    if not documents:
        raise ValueError("Empty ALICIA source")
    return documents


def load_catalog(source: Path | None = None, database: Path | None = None) -> list[Research]:
    # Explicit sources remain isolated for audits and reproducing the 150-record pilot.
    include_external = source is None and "NEXO_SOURCE" not in os.environ
    default_source = UNIVERSITY_SOURCE if UNIVERSITY_SOURCE.is_file() else SOURCE
    source = source or Path(os.getenv("NEXO_SOURCE", str(default_source)))
    database = database or Path(os.getenv("NEXO_DATABASE", str(DATABASE)))
    if not source.is_file():
        raise FileNotFoundError("The pilot metadata source is unavailable")
    documents = project(source)
    if include_external and ALICIA_SOURCE.is_file():
        documents.extend(project_alicia(ALICIA_SOURCE))
    database.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database)) as conn, conn:
        conn.execute("CREATE TABLE IF NOT EXISTS research(id TEXT PRIMARY KEY, year INTEGER, payload TEXT NOT NULL)")
        conn.execute("DELETE FROM research")
        conn.executemany("INSERT INTO research VALUES(?,?,?)",
                         [(d.id, d.year, json.dumps(d.__dict__, ensure_ascii=False)) for d in documents])
        conn.execute("CREATE INDEX IF NOT EXISTS research_year ON research(year)")
        return [Research(**json.loads(row[0])) for row in conn.execute("SELECT payload FROM research ORDER BY id")]
