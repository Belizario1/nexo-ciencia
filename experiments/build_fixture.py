"""Synthetic fixture shared by the isolated viewers and NEXO exploration prototype."""
import csv
import hashlib
import json
import math
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "runtime"
PROTOTYPE = ROOT.parent / "docs" / "design" / "prototypes" / "workspace"
GROUPS = [
    ("datos", "Datos y recuperación", "#397c92", (-2.5, 1.25), [
        ("Índice invertido de documentos", "texto búsqueda términos documentos índice"),
        ("Búsqueda por prefijo y Trie", "búsqueda términos prefijo trie texto"),
        ("Recuperación y relevancia de texto", "texto búsqueda documentos relevancia índice"),
        ("Deduplicación mediante tablas hash", "documentos índice hash datos duplicados"),
        ("Facetas de búsqueda bibliográfica", "búsqueda documentos términos filtros índice"),
        ("Comparación de índices y vectores", "texto búsqueda documentos vectores términos"),
    ]),
    ("redes", "Grafos y relaciones", "#8e6eaa", (2.05, 1.54), [
        ("Recorrido BFS de una red", "grafos nodos aristas recorrido búsqueda bfs"),
        ("DFS en grafos dirigidos", "grafos nodos aristas recorrido dfs"),
        ("Listas de adyacencia ponderadas", "grafos nodos aristas pesos adyacencia"),
        ("Vecindarios de similitud", "grafos nodos aristas similitud vectores"),
        ("Exploración de componentes", "grafos nodos recorrido componentes adyacencia"),
        ("Colas de prioridad para vecinos", "grafos pesos búsqueda vecinos prioridad"),
    ]),
    ("analisis", "Análisis de textos", "#44936b", (-1.9, -1.75), [
        ("Vectores dispersos de documentos", "texto vectores documentos términos tfidf"),
        ("Similitud del coseno", "texto vectores similitud términos coseno"),
        ("Ponderación TF-IDF", "texto vectores documentos términos tfidf"),
        ("Selección de términos relevantes", "texto documentos términos relevancia tfidf"),
        ("Comparación de textos breves", "texto documentos vectores similitud coseno"),
        ("Agrupación temática de ejemplos", "texto vectores similitud agrupación términos"),
    ]),
    ("vis", "Visualización e interacción", "#c17a42", (2.65, -1.4), [
        ("Mapa temático de documentos", "mapa visualización documentos agrupación nodos"),
        ("Selección coordinada de vistas", "mapa visualización nodos interacción selección"),
        ("Cronología de documentos", "mapa visualización documentos tiempo filtros"),
        ("Zoom y navegación de redes", "mapa visualización grafos nodos interacción"),
        ("Leyendas de relaciones ponderadas", "visualización grafos aristas pesos leyendas"),
        ("Exploración accesible de resultados", "visualización búsqueda documentos interacción lista"),
    ]),
]


def fixture():
    docs, themes = [], []
    for index, (key, label, color, center, entries) in enumerate(GROUPS):
        themes.append({"id": key, "label": label, "color": color, "x": center[0], "y": center[1]})
        for i, (title, words) in enumerate(entries):
            # Explicit schematic positions, independent of scientific distance.
            angle = math.tau * i / len(entries) + index * .28
            radius = .62 + .11 * (i % 2)
            docs.append({
                "id": f"DEMO-{index * 6 + i + 1:02d}", "title": title,
                "theme": key, "year": 2020 + i, "keywords": words.split(),
                "x": round(center[0] + radius * math.cos(angle), 4),
                "y": round(center[1] + radius * math.sin(angle), 4),
                "note": "Ficha sintética para evaluar navegación; no es una publicación.",
            })
    df = Counter(term for doc in docs for term in set(doc["keywords"]))
    vectors = []
    for doc in docs:
        v = {t: tf * (math.log((len(docs) + 1) / (df[t] + 1)) + 1)
             for t, tf in Counter(doc["keywords"]).items()}
        norm = math.sqrt(sum(w*w for w in v.values()))
        vectors.append({t: w/norm for t, w in v.items()})
    edges = []
    for i, a in enumerate(docs):
        for j in range(i + 1, len(docs)):
            b = docs[j]
            shared = sorted(vectors[i].keys() & vectors[j].keys())
            score = sum(vectors[i][t] * vectors[j][t] for t in shared)
            if score >= .35:
                edges.append({"source": a["id"], "target": b["id"], "weight": round(score, 4),
                              "type": "synthetic_tfidf_cosine", "shared": shared})
    return {"label": "Corpus sintético — no corresponde a investigaciones reales",
            "method": "TF-IDF/coseno sobre palabras de ejemplo; posiciones esquemáticas por grupo",
            "themes": themes, "documents": docs, "edges": edges}


def main():
    OUT.mkdir(exist_ok=True)
    PROTOTYPE.mkdir(parents=True, exist_ok=True)
    data = fixture()
    docs = data["documents"]
    themes = {x["id"]: x for x in data["themes"]}
    with (OUT / "nexo-map.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["work_id", "x", "y", "publication_year", "title"])
        writer.writeheader()
        for doc in docs:
            writer.writerow(dict(work_id=doc["id"], x=doc["x"], y=doc["y"],
                                 publication_year=doc["year"], title="SINTÉTICO · " + doc["title"]))
    rows = []
    for doc in docs:
        theme = themes[doc["theme"]]
        rows.append(dict(id=doc["id"], relation="", identifier=doc["id"],
                         title="SINTÉTICO · " + doc["title"], paper_abstract=doc["note"],
                         published_in="Fixture NEXO", year=f'{doc["year"]}-01-01',
                         subject_orig="; ".join(doc["keywords"]), subject="; ".join(doc["keywords"]),
                         authors="", link="", oa_state="unknown", url="", relevance=1,
                         lang_detected="spa", cluster_labels=theme["label"], x=str(doc["x"]/100),
                         y=str(doc["y"]/100), area_uri=list(themes).index(doc["theme"])+1,
                         area=theme["label"]))
    context = {"id": "nexo-synthetic-002b", "query": "NEXO · conjunto sintético",
               "service": "base", "timestamp": "2026-12-22 00:00:00",
               "params": json.dumps(dict(**{"from": "2020-01-01", "to": "2025-12-31"},
                    document_types=["121"], sorting="most-relevant", min_descsize="0",
                    repo="fixture", repo_name="Datos sintéticos", vis_type="overview"))}
    (OUT / "nexo-headstart.json").write_text(json.dumps({"context": context,
        "data": json.dumps(rows, ensure_ascii=False)}, ensure_ascii=False), encoding="utf-8")
    (PROTOTYPE / "fixture.js").write_text("const NEXO_FIXTURE = " +
        json.dumps(data, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
    assert len({d["id"] for d in docs}) == len(docs) == 24
    print(f'{len(docs)} documents; {len(themes)} themes; {len(data["edges"])} calculated synthetic links')
    for p in (OUT/"nexo-map.csv", OUT/"nexo-headstart.json", PROTOTYPE/"fixture.js"):
        print(p.name, hashlib.sha256(p.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
