import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Compass,
  Layers,
  List,
  Network,
  RotateCcw,
  Route as RouteIcon,
  Search,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api, affiliation } from '../services/api';
import { useAsync } from '../services/useAsync';
import { copyText, detailLink, navigate, type Route } from '../services/navigation';
import type { Library } from '../features/library/useLibrary';
import { ErrorState, Loading } from '../shared/States';
import {
  color,
  neighbors,
  type AtlasData,
  type AtlasEdge,
  type AtlasNode,
} from '../features/atlas/model';
import {
  createExploration,
  otherEnd,
  persistExploration,
  readExploration,
  reconcile,
  setRoot,
  suggestedNodes,
  toggleBranch,
  togglePin,
  visibleGraph,
  type Exploration,
} from '../features/explorer/exploration';
import { NetworkCanvas, ThemeImage } from '../features/explorer/NetworkCanvas';
import { ResearchFocus } from '../features/explorer/ResearchFocus';
import { labels } from '../features/explorer/themes';
import { RoutePanel, type Endpoint } from '../features/routes/RoutePanel';
import { isAlgorithm, routeView, type Algorithm } from '../features/routes/model';
import './explorer.css';
import '../features/explorer/focus.css';

const LegacyAtlas = lazy(() => import('./LegacyAtlas').then((m) => ({ default: m.LegacyAtlas })));
interface Props {
  route: Route;
  library: Library;
  notify: (text: string) => void;
}
type Drawer = 'search' | 'areas' | 'saved' | 'suggestions' | null;

export function Atlas(props: Props) {
  if (props.route.params.get('experiment') === '004')
    return (
      <Suspense fallback={<Loading />}>
        <LegacyAtlas {...props} />
      </Suspense>
    );
  return <ExplorerLoader {...props} />;
}
function ExplorerLoader(props: Props) {
  const result = useAsync((signal) => api.atlas(signal), 'explorer');
  if (result.loading)
    return (
      <main className="page">
        <Loading />
      </main>
    );
  if (!result.data)
    return (
      <main className="page">
        <ErrorState error={result.error ?? 'Atlas no disponible'} retry={result.retry} />
      </main>
    );
  return <Explorer {...props} data={result.data} />;
}
function Explorer({ data, route, library, notify }: Props & { data: AtlasData }) {
  const initialId = route.params.get('id') ?? undefined;
  const [state, setState] = useState(() => readExploration(data, initialId));
  const [history, setHistory] = useState<Exploration[]>([]);
  const [drawer, setDrawer] = useState<Drawer>(
    route.params.get('q')
      ? 'search'
      : route.params.get('saved') === '1'
        ? 'saved'
        : route.params.get('interdisciplinary') === '1'
          ? 'suggestions'
          : route.params.get('category')
          ? 'areas'
          : null,
  );
  const [query, setQuery] = useState(route.params.get('q') ?? '');
  const [search, setSearch] = useState(query);
  const [group, setGroup] = useState(route.params.get('category') ?? '');
  const [school, setSchool] = useState('');
  const [university, setUniversity] = useState('');
  const [betweenUniversities, setBetweenUniversities] = useState(
    data.interuniversity_connections > 0 && route.params.get('interdisciplinary') !== '1'
  );
  const [panel, setPanel] = useState(false);
  const [overview, setOverview] = useState(!initialId && route.params.get('route') !== '1');
  const [sheet, setSheet] = useState(false);
  const [focusMode, setFocusMode] = useState(route.params.get('route') !== '1');
  const [relation, setRelation] = useState<AtlasEdge | null>(null);
  const [storageOk, setStorageOk] = useState(true);
  const [canvasVersion, setCanvasVersion] = useState(0);
  const [routesOpen, setRoutesOpen] = useState(route.params.get('route') === '1');
  const [origin, setOrigin] = useState(() => route.params.get('origin') ?? state.root);
  const [destination, setDestination] = useState(() => route.params.get('destination') ?? '');
  const [algorithm, setAlgorithm] = useState<Algorithm>(() => {
    const requested = route.params.get('algorithm');
    return isAlgorithm(requested) ? requested : 'bfs';
  });
  const [picking, setPicking] = useState<Endpoint | null>(null);
  const [routeSheet, setRouteSheet] = useState(false);
  const [requested, setRequested] = useState<{ origin: string; destination: string } | null>(() =>
    routesOpen && data.nodes.some(n => n.research.id === origin) && data.nodes.some(n => n.research.id === destination) ? { origin, destination } : null,
  );
  const graph = useMemo(() => visibleGraph(data, state), [data, state]);
  const byId = useMemo(() => new Map(data.nodes.map((n) => [n.research.id, n])), [data]);
  const root = byId.get(state.root);
  const routeResult = useAsync(
    (signal) =>
      requested ? api.routes(requested.origin, requested.destination, signal) : Promise.resolve(null),
    JSON.stringify(requested),
    !!requested,
  );
  const comparison =
    requested && routeResult.data?.origin === origin && routeResult.data?.destination === destination
      ? routeResult.data
      : null;
  const path = routesOpen ? (comparison?.[algorithm] ?? null) : null;
  const routeNetwork = useMemo(
    () => (routesOpen && comparison ? routeView(path, [origin, destination]) : null),
    [routesOpen, comparison, path, origin, destination],
  );
  const displayGraph = routeNetwork?.graph ?? graph;
  const displayState = routeNetwork?.state ?? state;
  const suggestions = useMemo(() => suggestedNodes(data), [data]);
  const filteredNodes = useMemo(() => university
    ? suggestions.filter(n => n.research.university_id === university) : suggestions,
    [suggestions, university]);
  const areas = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of filteredNodes) counts.set(node.group, (counts.get(node.group) ?? 0) + 1);
    return data.groups.map(g => ({...g, count:counts.get(g.id) ?? 0})).filter(g => g.count > 0);
  }, [data.groups, filteredNodes]);
  const schools = useMemo(() => {
    const options = new Map<string, string>();
    for (const {research} of filteredNodes) {
      if (research.school_id) options.set(research.school_id, university ? research.career : affiliation(research));
    }
    return [...options.entries()].sort((a,b) => a[1].localeCompare(b[1]));
  }, [filteredNodes, university]);
  function universityFilter() {
    return <label className="explorer-school-filter university-select">Universidad
      <select value={university} onChange={e => {
        setUniversity(e.target.value);
        setSchool('');
        setGroup('');
      }}>
        <option value="">Todas las universidades ({data.nodes.length})</option>
        {data.universities.map(u => <option key={u.id} value={u.id} title={u.name}>{u.label} ({u.count})</option>)}
      </select>
    </label>;
  }
  const crossLinks = useMemo(() => data.edges.filter(e => {
    const a = byId.get(e.source)?.research, b = byId.get(e.target)?.research;
    if (!a || !b) return false;
    if (betweenUniversities) return a.university_id !== b.university_id &&
      (!university || a.university_id === university || b.university_id === university);
    return a.school_id && b.school_id && a.school_id !== b.school_id &&
      (!school || a.school_id === school || b.school_id === school);
  }).sort((a,b) => b.weight-a.weight || a.source.localeCompare(b.source)), [data, byId, school, university, betweenUniversities]);
  const matches = useAsync(
    (signal) => api.catalog(signal, search, university),
    JSON.stringify([search, university]),
    drawer === 'search' && !!search,
  );
  const results = useMemo(() => {
    if (drawer === 'saved') return suggestions.filter((n) => library.saved.includes(n.research.id));
    if (drawer === 'areas') return filteredNodes.filter((n) => (!group || n.group === group) && (!school || n.research.school_id === school));
    if (drawer === 'search' && !search) return filteredNodes;
    if (drawer === 'search')
      return (matches.data ?? []).map((r) => byId.get(r.id)).filter((n): n is AtlasNode => !!n);
    return suggestions.slice(0, 12);
  }, [drawer, suggestions, filteredNodes, library.saved, group, school, search, matches.data, byId]);
  useEffect(() => {
    setStorageOk(persistExploration(state));
  }, [state]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [state.root, overview, focusMode, routesOpen]);
  useEffect(() => {
    if (initialId && byId.has(initialId) && initialId !== state.root) {
      setHistory((h) => [...h, state]);
      setState(setRoot(data, state, initialId));
      setPanel(false);
      setOverview(false);
      setFocusMode(true);
      setDrawer(null);
    } else if (!initialId && route.params.size === 0) {
      setOverview(true);
      setPanel(false);
      setRoutesOpen(false);
      setDrawer(null);
    }
  }, [initialId]);
  function select(id: string, keepMap = false) {
    if (routesOpen && picking) {
      chooseEndpoint(picking, id);
      return;
    }
    if (routeNetwork) {
      navigate('investigacion', { id });
      return;
    }
    setOverview(false);
    if (id !== state.root) {
      setHistory((h) => [...h, state]);
      setState(setRoot(data, state, id));
    }
    setDrawer(null);
    setPanel(keepMap);
    setSheet(false);
    setRelation(null);
    setFocusMode(!keepMap);
    navigate('atlas', { id });
  }
  function goBack() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory((h) => h.slice(0, -1));
    setState(reconcile(data, { ...previous, pinned: state.pinned }));
    setPanel(false);
    setOverview(false);
    setRelation(null);
    setDrawer(null);
    navigate('atlas', { id: previous.root });
  }
  function reset() {
    setState(createExploration(data));
    setHistory([]);
    setQuery('');
    setSearch('');
    setGroup('');
    setSchool('');
    setUniversity('');
    setDrawer(null);
    setPanel(false);
    setSheet(false);
    setFocusMode(false);
    setOverview(true);
    setRelation(null);
    setRoutesOpen(false);
    setPicking(null);
    setRequested(null);
    setCanvasVersion((n) => n + 1);
    navigate('atlas');
  }
  function save(id: string) {
    const saved = library.isSaved(id);
    library.toggle(id);
    notify(saved ? 'Investigación retirada' : 'Guardada en biblioteca');
  }
  const actions = {
    select: (id: string) => select(id, true),
    toggle: (id: string) => setState((previous) => toggleBranch(data, previous, id)),
    pin: (id: string) => setState((previous) => togglePin(data, previous, id)),
    save,
    inspect: (id: string) => {
      if (routeNetwork) {
        navigate('investigacion', { id });
        return;
      }
      setPanel(true);
      setSheet(false);
      setDrawer(null);
      setRelation(null);
    },
  };
  function openDrawer(next: Drawer) {
    if (next === 'suggestions' && drawer !== next) {
      setBetweenUniversities(data.interuniversity_connections > 0);
      setSchool('');
    }
    setDrawer((d) => (d === next ? null : next));
    setRelation(null);
    if (next) setPanel(false);
    if (routesOpen) setPicking(drawer === next ? null : (picking ?? 'destination'));
  }
  function chooseEndpoint(endpoint: Endpoint, id: string) {
    if (!byId.has(id)) return;
    if (endpoint === 'origin') setOrigin(id);
    else setDestination(id);
    setRequested(null);
    setPicking(null);
    setDrawer(null);
    setRelation(null);
  }
  function beginPick(endpoint: Endpoint) {
    setPicking(endpoint);
    setDrawer('search');
    setSearch(query.trim());
    setPanel(false);
  }
  // While browsing areas, the previously saved centre may belong to another
  // university. Keep it in history and use the first ranked match on entry.
  function enterSelection() {
    if (!overview || !university || root?.research.university_id === university) return state.root;
    const id = filteredNodes[0]?.research.id;
    if (!id) return state.root;
    setHistory(previous => [...previous, state]);
    setState(setRoot(data, state, id));
    return id;
  }
  function openView(map: boolean) {
    const id = enterSelection();
    setOverview(false);
    setFocusMode(!map);
    setPanel(false);
    setRelation(null);
    setDrawer(null);
    setRoutesOpen(false);
    setRequested(null);
    setPicking(null);
    navigate('atlas', { id });
  }
  function toggleRoutes() {
    if (!routesOpen && (!destination || !byId.has(origin))) setOrigin(enterSelection());
    if (routesOpen && route.params.get('route') === '1') navigate('atlas', { id: state.root });
    setRoutesOpen(!routesOpen);
    setOverview(false);
    setPicking(null);
    setDrawer(null);
    setPanel(false);
    setRelation(null);
    setFocusMode(routesOpen);
  }
  function startRoute() {
    setOrigin(state.root);
    setDestination('');
    setRequested(null);
    setRoutesOpen(true);
    setOverview(false);
    setFocusMode(false);
    setPicking('destination');
    setSearch('');
    setQuery('');
    setDrawer('search');
    setPanel(false);
  }
  function showOverview() {
    setOverview(true);
    setFocusMode(false);
    setPanel(false);
    setRoutesOpen(false);
    setRequested(null);
    setPicking(null);
    setRelation(null);
    setDrawer(null);
    navigate('atlas');
  }
  if (!root)
    return (
      <main className="page">
        <ErrorState error="No hay investigaciones en el catálogo." retry={() => location.reload()} />
      </main>
    );
  return (
    <main className="knowledge-explorer">
      <header className="explorer-heading">
        <div>
          <h1>Atlas del conocimiento</h1>
        </div>
        <div className="explorer-corpus">
          <div>
            <strong>{data.nodes.length} investigaciones</strong>
            <small>{data.universities.length} universidades · {data.interuniversity_connections} conexiones entre universidades</small>
          </div>
        </div>
      </header>
      {initialId && !byId.has(initialId) && <div className="explorer-link-notice" role="status">La investigación enlazada ya no está disponible en el catálogo. Puedes continuar explorando. <button onClick={()=>navigate('atlas')}>Cerrar aviso</button></div>}
      <section className="explorer-shell" aria-label="Explorador del conocimiento">
        <div className="explorer-toolbar">
          <form
            className="explorer-search"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(query.trim());
              setDrawer('search');
              setPanel(false);
              if (routesOpen) setPicking(picking ?? 'destination');
            }}
          >
            <Search size={19} />
            <input
              aria-label="Buscar en el atlas"
              placeholder="Tema, autor o universidad"
              value={query}
              maxLength={200}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => {
                  setQuery('');
                  setSearch('');
                }}
              >
                <X size={16} />
              </button>
            )}
            <button className="explorer-submit" type="submit">
              Buscar
            </button>
          </form>
          <div className="explorer-toolbar-actions">
            <button
              className={drawer === 'areas' ? 'active' : ''}
              aria-expanded={drawer === 'areas'}
              onClick={() => openDrawer('areas')}
            >
              <SlidersHorizontal size={17} /> Filtros
            </button>
            <button
              className={drawer === 'suggestions' ? 'active' : ''}
              aria-expanded={drawer === 'suggestions'}
              onClick={() => openDrawer('suggestions')}
            >
              <Compass size={17} /> Conexiones
            </button>
            <button
              className={'route-toggle' + (routesOpen ? ' active' : '')}
              aria-label="Rutas del conocimiento"
              aria-pressed={routesOpen}
              onClick={toggleRoutes}
              title="Rutas del conocimiento"
            >
              <RouteIcon size={19} />
              <span>Rutas</span>
            </button>
          </div>
          <div className="explorer-view">
            <button aria-pressed={overview} onClick={showOverview} title="Panorama">
              <Layers size={18} /><span>Áreas</span>
            </button>
            <button aria-pressed={!overview && focusMode && !routesOpen} onClick={() => openView(false)} title="Explorar investigación">
              <List size={18} /><span>Investigación</span>
            </button>
            <button aria-pressed={!overview && !focusMode && !routesOpen} onClick={() => openView(true)} title="Mapa de conexiones">
              <Network size={18} /><span>Mapa</span>
            </button>
          </div>
        </div>
        <div className={'explorer-stage' + (overview ? ' overview-mode' : focusMode && !routesOpen ? ' focus-mode' : '') + (panel || (routesOpen && !picking) ? ' with-panel' : '')}>
          <div className="explorer-map">
            {!overview && !focusMode && <div className="explorer-map-top">
              <div className="explorer-status">
                <span className="status-dot" />
                <strong>{displayGraph.ids.length} investigaciones</strong>
                <span>·</span>
                {displayGraph.edges.length} conexiones
                {routeNetwork ? (
                  <span>
                    · {path ? 'Ruta ' + (algorithm === 'bfs' ? 'BFS' : 'Dijkstra') : 'Sin ruta'}
                  </span>
                ) : (
                  state.pinned.length > 0 && <span>· {state.pinned.length} fijadas</span>
                )}
              </div>
              <div className="explorer-history">
                <button
                  disabled={!history.length}
                  aria-label="Investigación anterior"
                  title="Investigación anterior"
                  onClick={goBack}
                >
                  <ArrowLeft size={19} />
                </button>
                <button
                  aria-label="Restablecer exploración"
                  title="Restablecer exploración"
                  onClick={reset}
                >
                  <RotateCcw size={18} />
                </button>
              </div>
            </div>}
            {overview ? (
              <section className="atlas-overview" aria-label="Áreas del conocimiento">
                <div className="atlas-overview-head"><div><h2>Áreas de investigación</h2><p>Elige una universidad o un área para explorar las investigaciones.</p></div>{!drawer && universityFilter()}</div>
                <div className="atlas-overview-grid">
                  {[...areas].sort((a,b)=>Number(a.id==='other')-Number(b.id==='other')||b.count-a.count||a.label.localeCompare(b.label)).map(g=>(
                    <button key={g.id} className="atlas-area-card" style={{borderLeftColor:color(g.id)}} onClick={()=>{setGroup(g.id);setSchool('');setDrawer('areas');setPanel(false);setRelation(null);}}>
                      <ThemeImage group={g.id} className="atlas-area-photo"/>
                      <span><strong>{g.label}</strong><small>{g.count} investigaciones</small></span><ArrowRight size={17}/>
                    </button>
                  ))}
                </div>
              </section>
            ) : focusMode && !routesOpen ? (
              <ResearchFocus key={root.research.id} root={root} data={data} saved={library.isSaved(root.research.id)} canGoBack={history.length > 0}
                onBack={goBack} onAreas={showOverview} onSelect={select} onSave={()=>save(root.research.id)}
                onMap={()=>{setFocusMode(false);setPanel(false);setDrawer(null);setRelation(null);}} onRoute={startRoute}/>
            ) : (
              <NetworkCanvas
                key={routeNetwork ? JSON.stringify([algorithm, displayGraph.ids]) : canvasVersion}
                data={data}
                state={displayState}
                graph={displayGraph}
                routeAlgorithm={routeNetwork ? algorithm : undefined}
                saved={library.saved}
                actions={actions}
                onRelation={(edge) => {
                  setRelation(edge);
                  setDrawer(null);
                }}
              />
            )}
            {!overview && !focusMode && !routeNetwork && root.degree === 0 && (
              <div className="explorer-isolated">
                Esta investigación no tiene conexiones sobre el umbral de similitud.
              </div>
            )}
            {relation && (
              <section className="explorer-relation" role="status">
                <button aria-label="Cerrar conexión" onClick={() => setRelation(null)}>
                  <X size={18} />
                </button>
                <span className="explorer-kicker">{byId.get(relation.source)?.research.university_id !== byId.get(relation.target)?.research.university_id
                  ? 'CONEXIÓN ENTRE UNIVERSIDADES'
                  : byId.get(relation.source)?.research.school_id !== byId.get(relation.target)?.research.school_id
                    ? 'CONEXIÓN ENTRE ESCUELAS' : 'CONEXIÓN TEMÁTICA'}</span>
                <strong>Similitud del coseno {relation.weight.toFixed(4)}</strong>
                <p>{byId.get(relation.source)?.research.title}<br/><small>{affiliation(byId.get(relation.source)!.research)}</small></p>
                <p>{byId.get(relation.target)?.research.title}<br/><small>{affiliation(byId.get(relation.target)!.research)}</small></p>
                <small>Términos compartidos: {relation.terms.join(' · ')}</small>
              </section>
            )}
            {drawer && (
              <aside className="explorer-drawer" aria-label="Selector de investigaciones">
                <div className="explorer-drawer-head">
                  <div>
                    <span className="explorer-kicker">EXPLORAR</span>
                    <h2>
                      {picking
                        ? picking === 'origin'
                          ? 'Elegir origen'
                          : 'Elegir destino'
                        : drawer === 'areas'
                          ? 'Áreas temáticas'
                          : drawer === 'saved'
                            ? 'Tu biblioteca'
                            : drawer === 'search'
                              ? 'Resultados de búsqueda'
                              : 'Conexiones temáticas'}
                    </h2>
                  </div>
                  <button
                    aria-label="Cerrar selector"
                    onClick={() => {
                      setDrawer(null);
                      setPicking(null);
                    }}
                  >
                    <X size={20} />
                  </button>
                </div>
                {drawer === 'suggestions' && <label className="explorer-school-filter">Tipo de conexión
                  <select value={betweenUniversities ? 'universities' : 'schools'} onChange={e => {
                    setBetweenUniversities(e.target.value === 'universities');
                    setSchool('');
                    setUniversity('');
                  }}>
                    <option value="universities">Entre universidades ({data.interuniversity_connections})</option>
                    <option value="schools">Entre escuelas ({data.interdisciplinary_connections})</option>
                  </select>
                </label>}
                {(drawer === 'areas' || drawer === 'search' || (drawer === 'suggestions' && betweenUniversities)) && universityFilter()}
                {drawer === 'areas' && <label className="explorer-school-filter">Área temática
                  <select value={group} onChange={e=>setGroup(e.target.value)}>
                    <option value="">Todas las áreas ({filteredNodes.length})</option>
                    {areas.map(g=><option key={g.id} value={g.id}>{g.label} ({g.count})</option>)}
                  </select>
                </label>}
                {!!schools.length && (drawer === 'areas' || (drawer === 'suggestions' && !betweenUniversities)) && <label className="explorer-school-filter">Escuela o programa
                  <select value={school} onChange={e=>setSchool(e.target.value)}><option value="">Todas las escuelas</option>{schools.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select>
                </label>}
                {drawer === 'suggestions' ? <div className="explorer-drawer-scroll">
                  <p className="explorer-result-count">{crossLinks.length} conexiones · {Math.min(40,crossLinks.length)} de mayor similitud</p>
                  {crossLinks.slice(0, 40).map(edge => {
                    const a=byId.get(edge.source)!.research, b=byId.get(edge.target)!.research;
                    return <article className="interdisciplinary-pair" key={edge.source+'|'+edge.target}>
                      <button onClick={()=>select(a.id)}><small>{affiliation(a)}</small><strong>{a.title}</strong></button>
                      <p>{edge.terms.join(' · ')} · {(edge.weight*100).toFixed(1)}% similitud</p>
                      <button onClick={()=>select(b.id)}><small>{affiliation(b)}</small><strong>{b.title}</strong></button>
                      <button className="button secondary compact" onClick={()=>{setOrigin(a.id);setDestination(b.id);setRequested({origin:a.id,destination:b.id});setOverview(false);setFocusMode(false);setRoutesOpen(true);setDrawer(null);setPicking(null);setPanel(false);}}>Comparar rutas <RouteIcon size={15}/></button>
                    </article>;
                  })}
                </div> : drawer === 'search' && matches.loading ? (
                  <Loading />
                ) : drawer === 'search' && matches.error ? (
                  <ErrorState error={matches.error} retry={matches.retry} />
                ) : (
                  <div className="explorer-drawer-scroll">
                    <p className="explorer-result-count">{results.length} investigaciones</p>
                    {results.length ? (
                      results.map((n) => (
                        <button
                          className="explorer-result"
                          key={n.research.id}
                          onClick={() => select(n.research.id)}
                        >
                          <span className="research-topic-mark" style={{background:color(n.group)}} aria-hidden="true"/>
                          <span>
                            <strong>{n.research.title}</strong>
                            <small>
                              {affiliation(n.research)} · {n.research.year ?? 'Sin año'} · {n.degree} conexiones
                            </small>
                          </span>
                          <ArrowUpRight size={16} />
                        </button>
                      ))
                    ) : (
                      <p>
                        {drawer === 'saved'
                          ? 'Guarda una investigación para encontrarla aquí.'
                          : 'No se encontraron investigaciones.'}
                      </p>
                    )}
                  </div>
                )}
              </aside>
            )}
          </div>
          {routesOpen && !picking && (
            <RoutePanel
              byId={byId}
              origin={origin}
              destination={destination}
              central={state.root}
              algorithm={algorithm}
              comparison={comparison}
              loading={!!requested && routeResult.loading}
              error={requested ? routeResult.error : undefined}
              expanded={routeSheet}
              library={library}
              notify={notify}
              onPick={beginPick}
              onEndpoint={chooseEndpoint}
              onCalculate={() => {
                if (requested?.origin === origin && requested?.destination === destination)
                  routeResult.retry();
                else setRequested({ origin, destination });
                setFocusMode(false);
              }}
              onAlgorithm={(method) => {
                setAlgorithm(method);
                setFocusMode(false);
                setRelation(null);
              }}
              onExpand={() => setRouteSheet(!routeSheet)}
              onClose={toggleRoutes}
            />
          )}
          {panel && !focusMode && !routesOpen && (
            <ResearchPanel
              root={root}
              data={data}
              library={library}
              notify={notify}
              save={save}
              select={id=>select(id,true)}
              expanded={sheet}
              onExpand={() => setSheet(!sheet)}
              close={() => {
                setPanel(false);
                setSheet(false);
              }}
            />
          )}
        </div>
        {!storageOk && <footer className="explorer-footer" role="status">El navegador no permitió guardar la exploración.</footer>}
      </section>
    </main>
  );
}
function ResearchPanel({
  root,
  data,
  library,
  notify,
  save,
  select,
  expanded,
  onExpand,
  close,
}: {
  root: AtlasNode;
  data: AtlasData;
  library: Library;
  notify: (t: string) => void;
  save: (id: string) => void;
  select: (id: string) => void;
  expanded: boolean;
  onExpand: () => void;
  close: () => void;
}) {
  const r = root.research;
  const related = neighbors(data, r.id);
  const byId = new Map(data.nodes.map((n) => [n.research.id, n]));
  return (
    <aside
      className={'explorer-inspector' + (expanded ? ' expanded' : '')}
      aria-label="Información de investigación"
    >
      <div className="explorer-inspector-top">
        <span className="explorer-kicker">INVESTIGACIÓN CENTRAL</span>
        <button
          className="inspector-expand"
          aria-label={expanded ? 'Reducir información' : 'Expandir información'}
          aria-expanded={expanded}
          onClick={onExpand}
        >
          {expanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
        </button>
        <button aria-label="Cerrar información" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="explorer-inspector-scroll">
        <ThemeImage group={root.group} className="inspector-photo" />
        <div className="inspector-title">
          <span
            className="inspector-category"
            style={{ '--topic-color': color(root.group) } as React.CSSProperties}
          >
            {labels[root.group]}
          </span>
          <h2>{r.title}</h2>
          <p>
            {r.authors.length ? r.authors.join(' · ') : 'Autores no disponibles'} ·{' '}
            {r.year ?? 'Año no informado'}
          </p>
          <small>{affiliation(r)}</small>
        </div>
        <div className="inspector-keywords">
          <h3>Palabras clave</h3>
          {r.keywords.length ? (
            <div>
              {r.keywords.map((word, i) => (
                <span key={i}>{word}</span>
              ))}
            </div>
          ) : (
            <p>No registradas.</p>
          )}
        </div>
        <div className="inspector-related">
          <h3>Conexiones ({root.degree})</h3>
          <p>Hasta cinco vecinos por similitud TF-IDF. Relaciones temáticas.</p>
          {related.length ? (
            related.map((e) => {
              const n = byId.get(otherEnd(e, r.id))!;
              return (
                <button
                  key={n.research.id}
                  onClick={() => select(n.research.id)}
                  className="inspector-neighbor"
                >
                  <span className="research-topic-mark" style={{background:color(n.group)}} aria-hidden="true"/>
                  <span>
                    <strong>{n.research.title}</strong>
                    <small>{n.research.university_label} · Similitud {e.weight.toFixed(4)}</small>
                    <small>Términos: {e.terms.join(' · ')}</small>
                  </span>
                  <ArrowRight size={15} />
                </button>
              );
            })
          ) : (
            <p>Sin conexiones sobre el umbral.</p>
          )}
        </div>
        <a className="inspector-source" href={r.original_url} target="_blank" rel="noreferrer">
          Repositorio institucional <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="inspector-actions">
        <a href={detailLink(r.id)} className="inspector-primary">
          Ver ficha completa <ArrowUpRight size={16} />
        </a>
        <button
          aria-label={library.isSaved(r.id) ? 'Quitar de biblioteca' : 'Guardar en biblioteca'}
          aria-pressed={library.isSaved(r.id)}
          onClick={() => save(r.id)}
        >
          <Bookmark size={21} fill={library.isSaved(r.id) ? 'currentColor' : 'none'} />
        </button>
        <button
          aria-label="Compartir enlace original"
          onClick={() =>
            copyText(r.original_url)
              .then(() => notify('Enlace copiado'))
              .catch(() => notify('No se pudo copiar el enlace.'))
          }
        >
          <Share2 size={21} />
        </button>
      </div>
    </aside>
  );
}

