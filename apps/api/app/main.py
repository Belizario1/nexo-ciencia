"""Local API for the NEXO CIENCIA academic catalogue."""
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Query, Request
from .algorithms import LABELS, SearchEngine
from .repository import load_catalog
from .graph import AtlasGraph
from .routes import RouteFinder


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.engine = SearchEngine(load_catalog())
    graph = AtlasGraph(app.state.engine)
    app.state.atlas = graph.public()
    app.state.routes = RouteFinder(graph.ids, graph.edges)
    catalog = app.state.engine
    app.state.discovery = {"total": len(catalog.documents), "categories": catalog.categories(), "schools": catalog.schools(),
                           "universities": catalog.universities(),
                           "interuniversity_connections": app.state.atlas["interuniversity_connections"],
                           "interdisciplinary_connections": app.state.atlas["interdisciplinary_connections"],
                           "years": sorted({d.year for d in catalog.documents.values() if d.year is not None}),
                           "recent": catalog.search(limit=8, sort="recent")["items"]}
    yield


app = FastAPI(title="NEXO CIENCIA", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def private_api_response(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
    return response


def engine(request: Request) -> SearchEngine:
    return request.app.state.engine


@app.get("/api/health")
def health(request: Request):
    return {"status": "ok", "records": len(engine(request).documents)}


@app.get("/api/discover")
def discover(request: Request):
    return request.app.state.discovery


@app.get("/api/search")
def search(request: Request, q: str = Query("", max_length=200), category: str = "",
           from_year: int | None = None, to_year: int | None = None,
           offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=150),
           sort: str = "relevance", school: str = "", university: str = ""):
    if category and category not in LABELS:
        raise HTTPException(400, "Categoría desconocida")
    if from_year is not None and to_year is not None and from_year > to_year:
        raise HTTPException(400, "Rango de años inválido")
    if sort not in ("relevance", "recent", "oldest"):
        raise HTTPException(400, "Orden desconocido")
    if school and not any(d.school_id == school for d in engine(request).documents.values()):
        raise HTTPException(400, "Escuela desconocida")
    if university and university not in engine(request).university_counts:
        raise HTTPException(400, "Universidad desconocida")
    return engine(request).search(q, category, from_year, to_year, offset, limit, sort, school, university)


@app.get("/api/suggest")
def suggest(request: Request, q: str = Query("", max_length=200)):
    return {"suggestions": engine(request).suggest(q)}


@app.get("/api/research")
def research(request: Request, id: str = Query(..., max_length=100)):
    catalog = engine(request)
    document = catalog.documents.get(id)
    if document is None:
        raise HTTPException(404, "Investigación no encontrada")
    return document.public() | {"related": catalog.related(id)}

@app.get("/api/atlas")
def atlas(request: Request):
    return request.app.state.atlas

@app.get("/api/routes")
def knowledge_routes(request: Request, origin: str = Query(..., max_length=100),
                     destination: str = Query(..., max_length=100)):
    try:
        return request.app.state.routes.compare(origin, destination)
    except KeyError as exc:
        raise HTTPException(404, "Investigación de origen o destino no encontrada") from exc
