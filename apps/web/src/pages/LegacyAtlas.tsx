import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Crosshair,
  Layers,
  List,
  Minus,
  Plus,
  Search,
  X,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { api } from '../services/api';
import { useAsync } from '../services/useAsync';
import { detailLink, navigate } from '../services/navigation';
import type { Route } from '../services/navigation';
import type { Library } from '../features/library/useLibrary';
import { Loading, ErrorState } from '../shared/States';
import { TopicTags } from '../shared/ResearchRow';
const AtlasRenderer = lazy(() =>
  import('../features/atlas/AtlasRenderer').then((module) => ({ default: module.AtlasRenderer })),
);
import { color, neighbors } from '../features/atlas/model';
import './atlas.css';

export function LegacyAtlas({
  route,
  library,
  notify,
}: {
  route: Route;
  library: Library;
  notify: (message: string) => void;
}) {
  const result = useAsync((signal) => api.atlas(signal), 'atlas');
  const [query, setQuery] = useState(route.params.get('q') ?? '');
  const [search, setSearch] = useState(query);
  const [group, setGroup] = useState(route.params.get('category') ?? '');
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [list, setList] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [filters, setFilters] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [savedOnly, setSavedOnly] = useState(route.params.get('saved') === '1');
  const [cameraAction, setCameraAction] = useState<{
    kind: 'fit' | 'focus' | 'in' | 'out' | 'rotate';
    serial: number;
  }>({ kind: 'fit', serial: 0 });
  const id = route.params.get('id') ?? '';
  const data = result.data;
  const selected = data?.nodes.find((n) => n.research.id === id);
  const related = useMemo(
    () => (data && selected ? neighbors(data, selected.research.id) : []),
    [data, selected],
  );
  const matches = useAsync(
    (signal) => api.catalog(signal, search),
    search,
    !!search,
  );
  const matchingIds = useMemo(() => new Set(matches.data?.map((r) => r.id)), [matches.data]);
  const visible = useMemo(
    () =>
      data?.nodes.filter(
        (n) =>
          (!group || n.group === group) &&
          (!search || matchingIds.has(n.research.id)) &&
          (!savedOnly || library.saved.includes(n.research.id)),
      ) ?? [],
    [data, group, search, matchingIds, savedOnly, library.saved],
  );
  const visibleIds = useMemo(() => new Set(visible.map((n) => n.research.id)), [visible]);
  const move = (kind: typeof cameraAction.kind) =>
    setCameraAction((prev) => ({ kind, serial: prev.serial + 1 }));
  useEffect(() => {
    if (selected) {
      move('focus');
      setSheetExpanded(false);
    }
  }, [selected?.research.id, mode]);
  const select = (identity: string) =>
    navigate('atlas', { experiment: '004', id: identity, q: search, category: group, saved: savedOnly ? '1' : '' });
  if (result.loading)
    return (
      <main className="page">
        <Loading />
      </main>
    );
  if (!data)
    return (
      <main className="page">
        <ErrorState error={result.error ?? 'Atlas no disponible'} retry={result.retry} />
      </main>
    );
  const viewingList = list || unavailable;
  return (
    <main className="atlas-experience">
      <div className="atlas-heading">
        <div>
          <span className="eyebrow">CATÁLOGO ACADÉMICO</span>
          <h1>Atlas científico</h1>
        </div>
        <div className="atlas-count">
          {data.nodes.length} investigaciones <span>·</span>{' '}
          {data.groups.filter((g) => g.id !== 'other').length} áreas ·{' '}
          {data.nodes.filter((n) => n.group === 'other').length} sin clasificar
        </div>
      </div>
      <div className="atlas-shell">
        <div className="atlas-toolbar">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(query.trim());
              setList(true);
            }}
            className="atlas-search"
          >
            <Search size={19} />
            <input
              aria-label="Buscar en el atlas"
              placeholder="Tema, autor o palabra clave"
              value={query}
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
                <X size={18} />
              </button>
            )}
            <button type="submit" aria-label="Buscar">
              Buscar
            </button>
          </form>
          <button
            className="button secondary atlas-filter-toggle"
            aria-expanded={filters}
            onClick={() => setFilters(!filters)}
          >
            <SlidersHorizontal size={17} /> Filtros
          </button>
          <div className="atlas-modes" aria-label="Representación">
            <button
              disabled={unavailable}
              aria-pressed={!viewingList && mode === '2d'}
              onClick={() => {
                setMode('2d');
                setList(false);
              }}
            >
              2D
            </button>
            <button
              disabled={unavailable}
              aria-pressed={!viewingList && mode === '3d'}
              onClick={() => {
                setMode('3d');
                setList(false);
              }}
            >
              3D
            </button>
            <button aria-label="Ver lista" aria-pressed={viewingList} onClick={() => setList(!list)}>
              <List size={19} />
            </button>
          </div>
        </div>
        {filters && (
          <div className="atlas-filters">
            <label>
              Área{' '}
              <select value={group} onChange={(e) => setGroup(e.target.value)}>
                <option value="">Todas</option>
                {data.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={savedOnly}
                onChange={(e) => setSavedOnly(e.target.checked)}
              />{' '}
              Solo guardadas
            </label>
          </div>
        )}
        <div className={'atlas-stage ' + (selected ? 'has-selection' : '')}>
          {viewingList ? (
            <div className="atlas-results" aria-label="Lista de investigaciones">
              {unavailable && <p>WebGL no disponible. Puedes explorar mediante esta lista.</p>}
              <h2>
                {search ? 'Resultados de búsqueda' : 'Investigaciones'} <span>{visible.length}</span>
              </h2>
              {matches.loading && search ? (
                <Loading />
              ) : matches.error && search ? (
                <ErrorState error={matches.error} retry={matches.retry} />
              ) : visible.length ? (
                visible.map((n) => (
                  <button
                    className="atlas-result"
                    key={n.research.id}
                    onClick={() => {
                      select(n.research.id);
                      if (!unavailable) setList(false);
                    }}
                  >
                    <span style={{ background: color(n.group) }} />
                    <div>
                      <strong>{n.research.title}</strong>
                      <small>
                        {n.research.university_label} · {n.research.year ?? 'Año no informado'} · {n.degree} conexiones
                      </small>
                    </div>
                    <ArrowUpRight size={17} />
                  </button>
                ))
              ) : (
                <p>No hay investigaciones que coincidan.</p>
              )}
            </div>
          ) : (
            <>
              <Suspense fallback={<Loading />}>
                <AtlasRenderer
                  data={data}
                  selected={selected}
                  visibleIds={visibleIds}
                  related={related}
                  mode={mode}
                  cameraAction={cameraAction}
                  onSelect={select}
                  onUnavailable={() => setUnavailable(true)}
                />
              </Suspense>
              <div className="atlas-map-caption">
                <Layers size={16} />
                <span>{mode === '2d' ? 'Mapa temático' : '3D experimental · altura = grado'}</span>
              </div>
              <div className="atlas-camera">
                <button aria-label="Acercar" onClick={() => move('in')}>
                  <Plus size={23} />
                </button>
                <button aria-label="Alejar" onClick={() => move('out')}>
                  <Minus size={23} />
                </button>
                <button
                  aria-label="Centrar investigación"
                  disabled={!selected}
                  onClick={() => move('focus')}
                >
                  <Crosshair size={20} />
                </button>
                {mode === '3d' && (
                  <button aria-label="Girar 3D" title="Girar 30 grados" onClick={() => move('rotate')}>
                    <RotateCw size={20} />
                  </button>
                )}
                <button aria-label="Restablecer vista" onClick={() => move('fit')}>
                  <RotateCcw size={20} />
                </button>
              </div>
            </>
          )}
          {selected && (
            <aside
              className={'atlas-selection' + (sheetExpanded ? ' expanded' : '')}
              aria-label="Investigación seleccionada"
            >
              <div className="atlas-selection-top">
                <span className="eyebrow">INVESTIGACIÓN SELECCIONADA</span>
                <button
                  className="icon-button atlas-sheet-toggle"
                  aria-label={sheetExpanded ? 'Reducir ficha' : 'Expandir ficha'}
                  aria-expanded={sheetExpanded}
                  onClick={() => setSheetExpanded(!sheetExpanded)}
                >
                  {sheetExpanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
                </button>
                <button className="icon-button" aria-label="Cerrar ficha" onClick={() => select('')}>
                  <X size={20} />
                </button>
              </div>
              <TopicTags ids={selected.research.categories} />
              <h2>{selected.research.title}</h2>
              <p>
                {selected.research.university_label} · {selected.research.authors.join(' · ')}{' '}
                {selected.research.year ? ' · ' + selected.research.year : ''}
              </p>
              <div className="atlas-selection-actions">
                <a className="button primary" href={detailLink(id)}>
                  Ver ficha <ArrowUpRight size={17} />
                </a>
                <button
                  className="button secondary"
                  aria-pressed={library.isSaved(id)}
                  onClick={() => {
                    library.toggle(id);
                    notify(library.isSaved(id) ? 'Investigación retirada' : 'Guardada en biblioteca');
                  }}
                >
                  <Bookmark size={19} fill={library.isSaved(id) ? 'currentColor' : 'none'} />
                  {library.isSaved(id) ? 'Guardada' : 'Guardar'}
                </button>
              </div>
              <div className="atlas-related">
                <h3>Conexiones temáticas</h3>
                <p>Similitud de títulos y palabras clave · {selected.degree} conexiones.</p>
                {related.length ? (
                  related.map((e) => {
                    const n = data.nodes.find(
                      (n) => n.research.id === (e.source === id ? e.target : e.source),
                    )!;
                    return (
                      <button key={n.research.id} onClick={() => select(n.research.id)}>
                        <span className="atlas-weight">{e.weight.toFixed(2)}</span>
                        <span>
                          <strong>{n.research.title}</strong>
                          <small>{n.research.university_label} · {e.terms.join(' · ')}</small>
                        </span>
                        <ArrowUpRight size={15} />
                      </button>
                    );
                  })
                ) : (
                  <p>Sin conexiones que superen el umbral de similitud.</p>
                )}
              </div>
            </aside>
          )}
        </div>
        <div className="atlas-legend" aria-label="Áreas temáticas">
          {data.groups.map((g) => (
            <button
              key={g.id}
              aria-pressed={group === g.id}
              onClick={() => setGroup(group === g.id ? '' : g.id)}
            >
              <i style={{ background: color(g.id) }} />
              {g.label} <span>{g.count}</span>
            </button>
          ))}
        </div>
        <div className="atlas-footnote">
          <span>
            {data.isolated} investigaciones sin conexiones. Áreas por coincidencias léxicas · líneas por
            similitud temática · tamaño por grado.
          </span>
          {!unavailable && (
            <button className="text-button" onClick={() => setList(!list)}>
              {viewingList ? 'Abrir mapa' : 'Explorar lista accesible'}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

