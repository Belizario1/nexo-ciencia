"""Aggregate lexical classification audit of the existing sanitized catalogue."""
from collections import Counter
import json
import re

from apps.api.app.algorithms import normalize, tokenize
from apps.api.app.repository import project, SOURCE

# Candidate vocabulary for inspection only: no automatic reassignment.
CANDIDATES = {
    "software": r"\bsistema(s)? de gestion\b|\baplicativo(s)?\b|\bdesarrollo de sistemas\b|\bframework\b",
    "ia": r"\binteligencia computacional\b|\balgoritmo(s)? genetico(s)?\b|\breconocimiento de imagenes\b|\bprocesamiento de imagenes\b",
    "datos": r"\bminer[a-z]* de texto\b|\bprediccion\b|\bprocesamiento de datos\b",
    "redes": r"\bred(es)? (wifi|wi-fi|inalambrica[s]?)\b|\bconectividad\b",
    "seguridad": r"\bseguridad digital\b|\bintrusion\b|\bcontrol de acceso\b",
    "iot": r"\bdomotico\b|\btelemetria\b|\bsistema(s)? embebido(s)?\b",
}

def audit():
    docs = project(SOURCE)
    unknown = [d for d in docs if not d.categories]
    assigned = [d for d in docs if d.categories]
    matches = Counter()
    hit_count = Counter()
    terms = Counter()
    for doc in unknown:
        text = normalize(" ".join([doc.title, *doc.keywords]))
        terms.update(set(tokenize(text, True)))
        found = [key for key, pattern in CANDIDATES.items() if re.search(pattern,text)]
        matches.update(found)
        hit_count[len(found)] += 1
    report = {
        "records":len(docs),
        "before":{"classified":len(assigned),"unclassified":len(unknown)},
        "unclassified_no_keywords":sum(not d.keywords for d in unknown),
        "classified_no_keywords":sum(not d.keywords for d in assigned),
        "unclassified_with_keywords":sum(bool(d.keywords) for d in unknown),
        "unclassified_terms_document_frequency":terms.most_common(25),
        "candidate_hits_by_area":dict(matches),
        "candidate_matches_per_record":dict(hit_count),
        "potential_new_matches":sum(count for total,count in hit_count.items() if total>0),
        "after_production":{"classified":len(assigned),"unclassified":len(unknown)},
        "decision":"Candidate matches require semantic review. No rules changed.",
    }
    print(json.dumps(report,ensure_ascii=False,indent=2))

if __name__ == "__main__":
    audit()
