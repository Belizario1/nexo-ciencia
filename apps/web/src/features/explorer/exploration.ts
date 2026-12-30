import type { AtlasData, AtlasEdge, AtlasNode } from '../atlas/model';
import { neighbors } from '../atlas/model';

export interface Point {
  x: number;
  y: number;
}
export interface Exploration {
  root: string;
  expanded: string[];
  pinned: string[];
  positions: Record<string, Point>;
}

export interface VisibleGraph {
  ids: string[];
  edges: AtlasEdge[];
  parents: Map<string, string>;
}

export const otherEnd = (edge: AtlasEdge, id: string) =>
  edge.source === id ? edge.target : edge.source;
export const edgeKey = (edge: AtlasEdge) => JSON.stringify([edge.source, edge.target].sort());

export function suggestedNodes(data: AtlasData): AtlasNode[] {
  return [...data.nodes].sort(
    (a, b) =>
      Number(b.group !== 'other') - Number(a.group !== 'other') ||
      b.degree - a.degree ||
      (b.research.year ?? 0) - (a.research.year ?? 0) ||
      a.research.id.localeCompare(b.research.id),
  );
}

export function visibleGraph(data: AtlasData, state: Exploration): VisibleGraph {
  const known = new Set(data.nodes.map((node) => node.research.id));
  const expanded = new Set(state.expanded);
  const ids = [...new Set([state.root, ...state.pinned])].filter((id) => known.has(id));
  const visited = new Set(ids);
  const edges = new Map<string, AtlasEdge>();
  const parents = new Map<string, string>();
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index];
    if (!expanded.has(id)) continue;
    for (const edge of neighbors(data, id)) {
      const target = otherEnd(edge, id);
      if (!known.has(target)) continue;
      edges.set(edgeKey(edge), edge);
      if (!visited.has(target)) {
        visited.add(target);
        ids.push(target);
        parents.set(target, id);
      }
    }
  }
  return { ids, edges: [...edges.values()], parents };
}

// Fixed-size card envelopes on deterministic radial rings. A new branch occupies free slots
// around its parent; surviving cards are not moved.
const STEP_X = 335;
const STEP_Y = 186;
const BASE_SLOTS: Point[] = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: -1, y: 1 },
  { x: 1, y: 1 },
  { x: 0, y: -2 },
  { x: 0, y: 2 },
];
const slotKey = (point: Point) => point.x + ',' + point.y;

export function placeGraph(graph: VisibleGraph, root: string, previous: Record<string, Point> = {}) {
  const positions: Record<string, Point> = {};
  const occupied = new Set<string>();
  const zero = { x: 0, y: 0 };
  if (graph.ids.includes(root)) {
    positions[root] = zero;
    occupied.add(slotKey(zero));
  }
  for (const id of graph.ids) {
    if (id === root) continue;
    const point = previous[id];
    if (
      point &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      point.x % STEP_X === 0 &&
      point.y % STEP_Y === 0 &&
      !occupied.has(slotKey(point))
    ) {
      positions[id] = point;
      occupied.add(slotKey(point));
    }
  }
  for (const id of graph.ids) {
    if (positions[id]) continue;
    const parent = positions[graph.parents.get(id) ?? root] ?? zero;
    let candidate: Point | undefined;
    for (let radius = 1; !candidate; radius++) {
      const slots =
        radius === 1
          ? BASE_SLOTS
          : Array.from({ length: 2 * radius + 1 }, (_, i) => i - radius).flatMap((x) =>
              Array.from({ length: 2 * radius + 1 }, (_, i) => i - radius)
                .filter((y) => Math.max(Math.abs(x), Math.abs(y)) === radius)
                .map((y) => ({ x, y })),
            );
      for (const slot of slots) {
        const point = { x: parent.x + slot.x * STEP_X, y: parent.y + slot.y * STEP_Y };
        if (!occupied.has(slotKey(point))) {
          candidate = point;
          break;
        }
      }
    }
    positions[id] = candidate;
    occupied.add(slotKey(candidate));
  }
  return positions;
}

export function reconcile(data: AtlasData, state: Exploration, preserve = true): Exploration {
  const known = new Set(data.nodes.map((node) => node.research.id));
  const root = known.has(state.root) ? state.root : (suggestedNodes(data)[0]?.research.id ?? '');
  const valid = (ids: string[]) => [...new Set(ids.filter((id) => known.has(id)))];
  const next = {
    root,
    expanded: valid(state.expanded),
    pinned: valid(state.pinned),
    positions: state.positions,
  };
  const graph = visibleGraph(data, next);
  next.expanded = next.expanded.filter((id) => graph.ids.includes(id));
  return { ...next, positions: placeGraph(graph, root, preserve ? state.positions : {}) };
}

export function createExploration(data: AtlasData, root?: string): Exploration {
  const chosen = data.nodes.some((n) => n.research.id === root)
    ? root!
    : (suggestedNodes(data)[0]?.research.id ?? '');
  return reconcile(data, { root: chosen, expanded: [chosen], pinned: [], positions: {} });
}

export function setRoot(data: AtlasData, state: Exploration, root: string): Exploration {
  if (!data.nodes.some((node) => node.research.id === root) || state.root === root) return state;
  return reconcile(data, { ...state, root, expanded: [root], positions: {} }, false);
}

export function toggleBranch(data: AtlasData, state: Exploration, id: string): Exploration {
  if (!visibleGraph(data, state).ids.includes(id)) return state;
  const expanded = state.expanded.includes(id)
    ? state.expanded.filter((v) => v !== id)
    : [...state.expanded, id];
  return reconcile(data, { ...state, expanded });
}

export function togglePin(data: AtlasData, state: Exploration, id: string): Exploration {
  if (!visibleGraph(data, state).ids.includes(id)) return state;
  const pinned = state.pinned.includes(id)
    ? state.pinned.filter((v) => v !== id)
    : [...state.pinned, id];
  return reconcile(data, { ...state, pinned });
}

const KEY = 'nexo-explorer-004b-v1';
export function readExploration(data: AtlasData, requested?: string): Exploration {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (
      raw &&
      typeof raw.root === 'string' &&
      Array.isArray(raw.expanded) &&
      Array.isArray(raw.pinned) &&
      raw.positions &&
      typeof raw.positions === 'object' &&
      data.nodes.some((n) => n.research.id === raw.root)
    ) {
      const restored = reconcile(data, {
        root: raw.root,
        expanded: raw.expanded.filter((v: unknown) => typeof v === 'string'),
        pinned: raw.pinned.filter((v: unknown) => typeof v === 'string'),
        positions: raw.positions,
      });
      if (requested && requested !== restored.root) return setRoot(data, restored, requested);
      return restored;
    }
  } catch {
    /* storage may be unavailable or corrupt */
  }
  return createExploration(data, requested);
}

export function persistExploration(state: Exploration) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
