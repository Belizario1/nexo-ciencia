"""Spanish search, trie and sparse TF-IDF. No HTTP or UI dependencies."""
from collections import Counter, defaultdict
from dataclasses import dataclass, field
import math
import re
import unicodedata

from .models import Research
from .universities import UNIVERSITIES

STOPWORDS = set("a al ante bajo con contra de del desde durante e el ella en entre es esta este estos hay hacia hasta la las le les lo los o para por que se sin sobre su sus un una unos unas y".split())


def normalize(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.casefold())
    return "".join(c for c in decomposed if unicodedata.category(c) != "Mn")


def tokenize(value: str, remove_stop: bool = False) -> list[str]:
    terms = re.findall(r"[a-z0-9]+", normalize(value))
    return [t for t in terms if not remove_stop or t not in STOPWORDS]


@dataclass
class TrieNode:
    children: dict[str, "TrieNode"] = field(default_factory=dict)
    frequency: int = 0


class Trie:
    def __init__(self):
        self.root = TrieNode()

    def insert(self, term: str, frequency: int = 1):
        node = self.root
        for char in term:
            node = node.children.setdefault(char, TrieNode())
        node.frequency += frequency

    def completions(self, prefix: str, limit: int = 8) -> list[str]:
        node = self.root
        for char in prefix:
            if char not in node.children:
                return []
            node = node.children[char]
        found = []
        stack = [(prefix, node)]
        while stack:
            term, child = stack.pop()
            if child.frequency:
                found.append((child.frequency, term))
            stack.extend((term + c, n) for c, n in child.children.items())
        return [t for _, t in sorted(found, key=lambda pair: (-pair[0], pair[1]))[:limit]]


CATEGORIES = (
    ("ia", "Inteligencia artificial", r"inteligencia artificial|aprendizaje (profundo|automatico)|red(es)? neuronal(es)?|machine learning|deep learning|reconocimiento facial|vision (artificial|computacional)|clasificacion automatica"),
    ("software", "Ingeniería de software", r"ingenieria de software|sistema(s)? (web|de informacion|informatico|administrativo)|desarrollo (web|de software|de aplicacion)|scrum|programacion (extrema|orientada)|aplicacion (web|movil)|software"),
    ("datos", "Ciencia de datos", r"ciencia de datos|mineria de datos|base(s)? de datos|inteligencia de negocios|analisis de datos|big data|data mining|business intelligence|data warehouse"),
    ("redes", "Redes y comunicaciones", r"redes de (computadoras|comunicacion|datos)|comunicacion(es)? de datos|red(es)? inalambrica(s)?|telecomunicaciones|red lan|red wan|enrutamiento|fibra optica|red de computadoras|network"),
    ("seguridad", "Ciberseguridad", r"ciberseguridad|seguridad (informatica|de la informacion|de informacion|de redes)|ataque(s)? informatico(s)?|vulnerabilidad(es)?|criptografia|autenticacion"),
    ("iot", "IoT y automatización", r"internet de las cosas|\biot\b|automatiza(cion|do|da)|arduino|sensor(es)?|microcontrolador(es)?|domotica|monitoreo automatizado"),
    ("salud", "Salud y bienestar", r"salud|enfermedad(es)?|paciente(s)?|nutricion|odontologia|anemia|epidemiologia|calidad de vida"),
    ("agro", "Agricultura y biodiversidad", r"agricultur[a-z]*|agronom[a-z]*|cultivo(s)?|ganaderia|biodiversidad|quinua|produccion agricola|fitopatologia"),
    ("ambiente", "Ambiente y territorio", r"contaminacion|calidad (del agua|de agua|del aire)|cambio climatico|ecosistema(s)?|residuos solidos|recurso(s)? hidrico(s)?|medio ambiente"),
    ("educacion", "Educación y aprendizaje", r"educacion|aprendizaje|ensenanza|rendimiento academico|competencia(s)? pedagogica(s)?|docencia|estudiante(s)?"),
    ("sociedad", "Sociedad y cultura", r"interculturalidad|identidad cultural|violencia|comunidad(es)? campesina(s)?|patrimonio cultural|participacion ciudadana|comunicacion social"),
    ("economia", "Economía y gestión", r"rentabilidad|gestion publica|gestion empresarial|desarrollo economico|crecimiento economico|contabilidad|financiamiento|turismo|comercializacion"),
    ("derecho", "Derecho y justicia", r"derecho penal|derecho civil|justicia|sentencia(s)? judicial(es)?|proceso(s)? judicial(es)?|derechos humanos|delito(s)?"),
    ("infraestructura", "Infraestructura y energía", r"infraestructura|concreto|pavimento(s)?|construccion|energia renovable|ingenieria civil|vivienda(s)?|transporte"),
)
LABELS = {key: label for key, label, _ in CATEGORIES}


def classify(title: str, keywords: list[str]) -> list[str]:
    text = normalize(" ".join([title, *keywords]))
    return [key for key, _, pattern in CATEGORIES if re.search(pattern, text)]


class SearchEngine:
    def __init__(self, documents: list[Research]):
        self.documents = {d.id: d for d in documents}
        self.postings: dict[str, dict[str, float]] = defaultdict(dict)
        self.trie = Trie()
        frequencies = {}
        self.university_counts = Counter(d.university_id for d in documents)
        for doc in documents:
            university = UNIVERSITIES[doc.university_id]
            fields = [(doc.title, 4), (" ".join(doc.keywords), 3),
                      (" ".join(doc.authors), 2),
                      (" ".join(LABELS[c] for c in doc.categories), 2), (doc.career, 1),
                      (university.name, 1), (doc.university_id, 2)]
            for text, weight in fields:
                for term, n in Counter(tokenize(text)).items():
                    self.postings[term][doc.id] = self.postings[term].get(doc.id, 0) + weight * min(n, 3)
            frequencies[doc.id] = Counter(tokenize(doc.title + " " + " ".join(doc.keywords), True))
        for term, posting in self.postings.items():
            self.trie.insert(term, len(posting))
        df = Counter(term for counts in frequencies.values() for term in counts)
        self.vectors = {}
        self.vector_postings = defaultdict(list)
        self._related_matches: dict[str, list[tuple[float, str, list[str]]]] = {}
        for doc_id, counts in frequencies.items():
            weights = {term: (1 + math.log(tf)) * (math.log((len(documents)+1)/(df[term]+1))+1)
                       for term, tf in counts.items()}
            norm = math.sqrt(sum(w*w for w in weights.values()))
            self.vectors[doc_id] = {t: w/norm for t,w in weights.items()} if norm else {}
            for term in weights:
                self.vector_postings[term].append(doc_id)

    def categories(self):
        return [{"id": key, "label": label, "count": sum(key in d.categories for d in self.documents.values())}
                for key, label, _ in CATEGORIES if any(key in d.categories for d in self.documents.values())]

    def universities(self):
        return [{"id": key, "label": u.label, "name": u.name, "repository_url": u.url,
                 "count": self.university_counts[key]}
                for key, u in UNIVERSITIES.items() if self.university_counts[key]]

    def schools(self):
        counts = Counter(d.school_id for d in self.documents.values())
        schools = {d.school_id: d for d in self.documents.values() if d.school_id}
        return [{"id": key, "label": d.career, "area": d.academic_area,
                 "university_id": d.university_id, "count": counts[key]}
                for key, d in sorted(schools.items(), key=lambda pair: pair[1].career)]

    def suggest(self, query: str, limit: int = 8):
        tokens = tokenize(query)
        if not tokens or len(tokens[-1]) < 2:
            return []
        prefix = tokens[-1]
        base = " ".join(tokens[:-1])
        return [f"{base} {term}".strip() for term in self.trie.completions(prefix, limit)]

    def search(self, query="", category="", from_year=None, to_year=None, offset=0, limit=20,
               sort="relevance", school="", university=""):
        tokens = list(dict.fromkeys(tokenize(query, True) or tokenize(query)))
        scores: dict[str, float] = {}
        if tokens:
            candidates = None
            for term in tokens:
                posting = self.postings.get(term, {})
                matches = set(posting)
                candidates = matches if candidates is None else candidates & matches
                for doc_id, weight in posting.items():
                    scores[doc_id] = scores.get(doc_id, 0) + weight
            ids = candidates or set()
        else:
            ids = set(self.documents)
        records = [self.documents[i] for i in ids]
        records = [d for d in records if (not category or category in d.categories)
                   and (not university or university == d.university_id)
                   and (not school or school == d.school_id)
                   and (from_year is None or d.year is not None and d.year >= from_year)
                   and (to_year is None or d.year is not None and d.year <= to_year)]
        if sort == "oldest":
            records.sort(key=lambda d: (d.year is None, d.year or 0, d.id))
        else:
            records.sort(key=lambda d: (-scores.get(d.id, 0) if sort == "relevance" else 0, -(d.year or 0), d.id))
        return {"total": len(records), "items": [d.public() for d in records[offset:offset+limit]],
                "offset": offset, "limit": limit}

    def related(self, doc_id: str, limit: int = 5):
        if doc_id not in self._related_matches:
            self._related_matches[doc_id] = self._rank_related(doc_id)
        return [{"research": self.documents[other_id].public(), "score": round(score, 4),
                 "terms": list(terms), "relation": "thematic_similarity",
                 "method": "TF-IDF/coseno de título y palabras clave"}
                for score, other_id, terms in self._related_matches[doc_id][:limit]]

    def _rank_related(self, doc_id: str):
        target = self.vectors[doc_id]
        matches = []
        candidates = {other_id for term in target for other_id in self.vector_postings[term]}
        for other_id in candidates:
            if other_id == doc_id:
                continue
            vector = self.vectors[other_id]
            shared = target.keys() & vector.keys()
            contributions = [(target[t] * vector[t], t) for t in sorted(shared)]
            score = sum(value for value, _ in contributions)
            if score < .12 or not contributions:
                continue
            terms = [t for _, t in sorted(contributions, key=lambda pair: (-pair[0], pair[1]))[:5]]
            matches.append((score, other_id, terms))
        matches.sort(key=lambda pair: (-pair[0], pair[1]))
        return matches

