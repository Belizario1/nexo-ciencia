import { affiliation } from '../../services/api';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import {
  Bookmark,
  ChevronDown,
  FileText,
  Plus,
  Pin,
  Minus,
  LocateFixed,
  Maximize2,
  Info,
  MoreHorizontal,
} from 'lucide-react';
import { color, type AtlasData, type AtlasEdge, type AtlasNode } from '../atlas/model';
import { edgeKey, type Exploration, type Point, type VisibleGraph } from './exploration';
import { pictures, thumbnails } from './themes';
import type { Algorithm } from '../routes/model';

interface Actions {
  select: (id: string) => void;
  toggle: (id: string) => void;
  pin: (id: string) => void;
  save: (id: string) => void;
  inspect: (id: string) => void;
}
interface CardProps {
  record: AtlasNode;
  central: boolean;
  saved: boolean;
  pinned: boolean;
  expanded: boolean;
  actions: Actions;
  routeAlgorithm?: Algorithm;
  routeIndex?: number;
  routeLength?: number;
}
interface View {
  x: number;
  y: number;
  zoom: number;
}
interface Size {
  width: number;
  height: number;
}
const clampZoom = (zoom: number) => Math.min(1.8, Math.max(0.12, zoom));
const CARD = { width: 270, height: 145 };
const CENTER = { width: 270, height: 145 };

export function ThemeImage({ group, className = '' }: { group: string; className?: string }) {
  return pictures[group] ? (
    <img className={className} src={thumbnails[group]} srcSet={thumbnails[group]+" 480w, "+pictures[group]+" 960w"} sizes={className==="inspector-photo"?"360px":className==="knowledge-photo"?"290px":"72px"} alt="" draggable={false} loading="lazy" decoding="async" />
  ) : (
    <span className={'explorer-neutral-image ' + className} aria-hidden="true">
      <FileText size={31} />
    </span>
  );
}
function ResearchCard({
  record,
  central,
  saved,
  pinned,
  expanded,
  actions,
  routeAlgorithm,
  routeIndex,
  routeLength,
}: CardProps) {
  const id = record.research.id;
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <article
      className={
        'knowledge-card' +
        (central ? ' central' : '') +
        (pinned ? ' pinned' : '') +
        (routeAlgorithm ? ' route-card ' + routeAlgorithm : '')
      }
      data-research-id={id}
      style={{ '--topic-color': color(record.group) } as CSSProperties}
    >
      <button
        className="knowledge-card-main"
        onClick={() => (central ? actions.inspect(id) : actions.select(id))}
        aria-label={(central ? 'Abrir información de ' : 'Explorar ') + record.research.title}
      >
        <div className="knowledge-content">
          {routeAlgorithm && routeIndex !== undefined ? (
            <span className="route-step-badge">
              {routeIndex === 0
                ? 'A · ORIGEN'
                : routeIndex === (routeLength ?? 0) - 1
                  ? 'B · DESTINO'
                  : 'PASO ' + (routeIndex + 1)}
              {routeLength === 1 ? ' Y DESTINO' : ''}
            </span>
          ) : (
            central && <span className="knowledge-central-caption">Investigación actual</span>
          )}
          <strong title={record.research.title}>{record.research.title}</strong>
          <span className="knowledge-school" title={record.research.university}>{affiliation(record.research)}</span>
          <span className="knowledge-meta">{record.research.year ?? 'Sin año'}</span>
        </div>
      </button>
      <button className="knowledge-more" type="button" aria-label={'Acciones de '+record.research.title} aria-expanded={menuOpen} onClick={()=>setMenuOpen(open=>!open)}><MoreHorizontal size={20}/></button>
      {menuOpen && <footer className="knowledge-actions knowledge-menu" aria-label="Acciones de investigación">
        {!routeAlgorithm && (
          <button
            aria-label={expanded ? 'Contraer vecinos' : 'Expandir vecinos'}
            aria-expanded={expanded}
            disabled={!record.degree}
            onClick={() => {actions.toggle(id);setMenuOpen(false);}}
          >
            {expanded ? <ChevronDown size={15} /> : <Plus size={15} />}{' '}
            {expanded ? 'Contraer conexiones' : 'Expandir conexiones'}
          </button>
        )}
        <div>
          {!routeAlgorithm && (
            <button
              title={pinned ? 'Desfijar investigación' : 'Fijar investigación'}
              aria-label={pinned ? 'Desfijar investigación' : 'Fijar investigación'}
              aria-pressed={pinned}
              onClick={() => {actions.pin(id);setMenuOpen(false);}}
            >
              <Pin size={16} fill={pinned ? 'currentColor' : 'none'} />{pinned ? 'Desfijar' : 'Fijar'}
            </button>
          )}
          <button
            title={saved ? 'Quitar de biblioteca' : 'Guardar en biblioteca'}
            aria-label={saved ? 'Quitar de biblioteca' : 'Guardar en biblioteca'}
            aria-pressed={saved}
            onClick={() => {actions.save(id);setMenuOpen(false);}}
          >
            <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />{saved ? 'Quitar de biblioteca' : 'Guardar'}
          </button>
        </div>
      </footer>}
    </article>
  );
}
function fit(graph: VisibleGraph, state: Exploration, size: Size): View {
  const points = graph.ids.map((id) => state.positions[id]);
  if (!points.length) return { x: 0, y: 0, zoom: 1 };
  const x1 = Math.min(...points.map((p) => p.x)) - CENTER.width / 2;
  const x2 = Math.max(...points.map((p) => p.x)) + CENTER.width / 2;
  const y1 = Math.min(...points.map((p) => p.y)) - CENTER.height / 2;
  const y2 = Math.max(...points.map((p) => p.y)) + CENTER.height / 2;
  const zoom = clampZoom(Math.min(1, (size.width - 80) / (x2 - x1), (size.height - 100) / (y2 - y1)));
  return { x: (-(x1 + x2) / 2) * zoom, y: (-(y1 + y2) / 2) * zoom, zoom };
}
function zoomAt(view: View, zoom: number, anchor: Point): View {
  const actual = clampZoom(zoom),
    ratio = actual / view.zoom;
  return {
    x: anchor.x - (anchor.x - view.x) * ratio,
    y: anchor.y - (anchor.y - view.y) * ratio,
    zoom: actual,
  };
}
function curve(a: Point, b: Point, aCenter: boolean, bCenter: boolean) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const da = aCenter ? CENTER : CARD,
    db = bCenter ? CENTER : CARD;
  const direction = Math.sign(horizontal ? dx : dy) || 1;
  const start = {
    x: a.x + (horizontal ? (direction * da.width) / 2 : 0),
    y: a.y + (horizontal ? 0 : (direction * da.height) / 2),
  };
  const end = {
    x: b.x - (horizontal ? (direction * db.width) / 2 : 0),
    y: b.y - (horizontal ? 0 : (direction * db.height) / 2),
  };
  const bend = horizontal ? (start.x + end.x) / 2 : (start.y + end.y) / 2;
  const c1 = horizontal ? { x: bend, y: start.y } : { x: start.x, y: bend };
  const c2 = horizontal ? { x: bend, y: end.y } : { x: end.x, y: bend };
  const path =
    'M ' +
    start.x +
    ' ' +
    start.y +
    ' C ' +
    c1.x +
    ' ' +
    c1.y +
    ' ' +
    c2.x +
    ' ' +
    c2.y +
    ' ' +
    end.x +
    ' ' +
    end.y;
  return {
    path,
    mid: {
      x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8,
      y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8,
    },
  };
}
function Connections({
  data,
  state,
  graph,
  onRelation,
  routeAlgorithm,
}: {
  data: AtlasData;
  state: Exploration;
  graph: VisibleGraph;
  onRelation: (relation: AtlasEdge) => void;
  routeAlgorithm?: Algorithm;
}) {
  const nodeById = new Map(data.nodes.map((n) => [n.research.id, n]));
  const links = graph.edges.map((edge) => {
    const central = edge.source === state.root || edge.target === state.root;
    const group = nodeById.get(edge.source === state.root ? edge.target : edge.source)?.group ?? 'other';
    return {
      edge,
      central,
      stroke: routeAlgorithm
        ? routeAlgorithm === 'bfs'
          ? '#88b4ff'
          : '#f0ae70'
        : central
          ? color(group)
          : '#718bad',
      ...curve(
        state.positions[edge.source],
        state.positions[edge.target],
        edge.source === state.root,
        edge.target === state.root,
      ),
    };
  });
  return (
    <>
      <svg className="knowledge-edges" aria-hidden="true">
        {links.map(({ edge, path, stroke, central }) => (
          <g key={edgeKey(edge)}>
            <path
              d={path}
              fill="none"
              stroke={stroke}
              strokeWidth={routeAlgorithm ? 4 : central ? 3 : 2}
              strokeLinecap="round"
            />
            <path
              d={path}
              fill="none"
              stroke="transparent"
              strokeWidth={18}
              className="knowledge-edge-hit"
              onClick={() => onRelation(edge)}
            />
          </g>
        ))}
      </svg>
      {links.map(({ edge, mid }) => (
        <button
          key={edgeKey(edge)}
          className="knowledge-edge-weight"
          data-source={edge.source}
          data-target={edge.target}
          data-weight={edge.weight}
          style={{ left: mid.x, top: mid.y }}
          title={'Términos: ' + edge.terms.join(', ')}
          aria-label={'Ver conexión, similitud ' + edge.weight.toFixed(4)}
          onClick={() => onRelation(edge)}
        >
          {Math.round(edge.weight * 100)}%
        </button>
      ))}
    </>
  );
}
export function NetworkCanvas({
  data,
  state,
  graph,
  saved,
  actions,
  onRelation,
  routeAlgorithm,
}: {
  data: AtlasData;
  state: Exploration;
  graph: VisibleGraph;
  saved: string[];
  actions: Actions;
  onRelation: (relation: AtlasEdge) => void;
  routeAlgorithm?: Algorithm;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 1000, height: 600 });
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 0.9 });
  const [smooth, setSmooth] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const previousRoot = useRef('');
  const byId = new Map(data.nodes.map((n) => [n.research.id, n]));
  useLayoutEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setSize({ width, height });
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (previousRoot.current === state.root) return;
    previousRoot.current = state.root;
    setSmooth(false);
    const bounds = host.current?.getBoundingClientRect();
    const viewport = bounds && bounds.width > 0 && bounds.height > 0 ? bounds : size;
    setView(
      window.matchMedia('(max-width:760px)').matches
        ? { x: 0, y: 0, zoom: 0.9 }
        : fit(graph, state, viewport),
    );
  }, [state.root, graph, state, size]);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest('button')) return;
      event.preventDefault();
      setSmooth(false);
      const bounds = element.getBoundingClientRect();
      const anchor = {
        x: event.clientX - bounds.left - bounds.width / 2,
        y: event.clientY - bounds.top - bounds.height / 2,
      };
      setView((v) => zoomAt(v, v.zoom * Math.exp(-event.deltaY * 0.0015), anchor));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);
  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest('button,.knowledge-card,.knowledge-camera,.knowledge-edge-hit'))
      return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    setSmooth(false);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const old = pointers.current.get(e.pointerId);
    if (!old) return;
    const next = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, next);
    if (other) {
      const before = Math.hypot(old.x - other.x, old.y - other.y),
        after = Math.hypot(next.x - other.x, next.y - other.y);
      const bounds = host.current!.getBoundingClientRect();
      const mid = {
        x: (old.x + other.x) / 2 - bounds.left - bounds.width / 2,
        y: (old.y + other.y) / 2 - bounds.top - bounds.height / 2,
      };
      if (before > 0) setView((v) => {
        const zoomed = zoomAt(v, (v.zoom * after) / before, mid);
        return { ...zoomed, x: zoomed.x + (next.x - old.x) / 2, y: zoomed.y + (next.y - old.y) / 2 };
      });
    } else setView((v) => ({ ...v, x: v.x + next.x - old.x, y: v.y + next.y - old.y }));
  }
  function pointerEnd(e: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
  }
  function move(action: 'in' | 'out' | 'center' | 'fit') {
    setSmooth(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    setView((v) =>
      action === 'in'
        ? zoomAt(v, v.zoom * 1.25, { x: 0, y: 0 })
        : action === 'out'
          ? zoomAt(v, v.zoom / 1.25, { x: 0, y: 0 })
          : action === 'center'
            ? { x: 0, y: 0, zoom: 1 }
            : fit(graph, state, size),
    );
  }
  return (
    <div
      className="knowledge-flow"
      ref={host}
      tabIndex={0}
      role="region"
      aria-label="Red interactiva. Usa flechas para desplazar, más y menos para ampliar."
      data-zoom={view.zoom}
      data-pan={view.x + ',' + view.y}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerEnd}
      onPointerCancel={pointerEnd}
      onLostPointerCapture={pointerEnd}
      onFocusCapture={event => {
        const target = event.target;
        if (!(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
        const card = target.closest('.knowledge-card');
        if (!card || !host.current) return;
        const viewport = host.current.getBoundingClientRect(), bounds = card.getBoundingClientRect();
        const margin = 12;
        const dx = bounds.left < viewport.left + margin ? viewport.left + margin - bounds.left :
          bounds.right > viewport.right - margin ? viewport.right - margin - bounds.right : 0;
        const dy = bounds.top < viewport.top + margin ? viewport.top + margin - bounds.top :
          bounds.bottom > viewport.bottom - margin ? viewport.bottom - margin - bounds.bottom : 0;
        if (dx || dy) { setSmooth(false); setView(v => ({...v, x:v.x+dx, y:v.y+dy})); }
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const shifts: Record<string, Point> = {
          ArrowLeft: { x: 48, y: 0 },
          ArrowRight: { x: -48, y: 0 },
          ArrowUp: { x: 0, y: 48 },
          ArrowDown: { x: 0, y: -48 },
        };
        if (shifts[e.key]) {
          e.preventDefault();
          const offset = shifts[e.key];
          setView((v) => ({ ...v, x: v.x + offset.x, y: v.y + offset.y }));
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          move('in');
        } else if (e.key === '-') {
          e.preventDefault();
          move('out');
        }
      }}
    >
      <div
        className={'knowledge-world' + (smooth ? ' smooth' : '')}
        style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.zoom + ')' }}
      >
        <Connections
          data={data}
          state={state}
          graph={graph}
          onRelation={onRelation}
          routeAlgorithm={routeAlgorithm}
        />
        {graph.ids.map((id, index) => {
          const node = byId.get(id)!;
          const position = state.positions[id];
          return (
            <div
              key={id}
              className="knowledge-node"
              style={{ left: position.x, top: position.y }}
              data-x={position.x}
              data-y={position.y}
            >
              <ResearchCard
                record={node}
                central={id === state.root}
                saved={saved.includes(id)}
                pinned={state.pinned.includes(id)}
                expanded={state.expanded.includes(id)}
                actions={actions}
                routeAlgorithm={routeAlgorithm}
                routeIndex={index}
                routeLength={graph.ids.length}
              />
            </div>
          );
        })}
      </div>
      <div className="knowledge-camera" aria-label="Controles del lienzo">
        <button aria-label="Acercar" onClick={() => move('in')}>
          <Plus size={22} />
        </button>
        <button aria-label="Alejar" onClick={() => move('out')}>
          <Minus size={22} />
        </button>
        <button aria-label="Centrar investigación" onClick={() => move('center')}>
          <LocateFixed size={20} />
        </button>
        <button aria-label="Ajustar red completa" onClick={() => move('fit')}>
          <Maximize2 size={19} />
        </button>
      </div>
      <div className="knowledge-canvas-note">
        <Info size={14} /> Selecciona una investigación para explorar sus conexiones. El porcentaje expresa similitud temática.
      </div>
    </div>
  );
}

