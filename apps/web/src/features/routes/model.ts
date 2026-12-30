import type { AtlasEdge } from '../atlas/model';
import type { Exploration, VisibleGraph } from '../explorer/exploration';

export type Algorithm = 'bfs' | 'dijkstra';
export interface RouteStep extends AtlasEdge {
  cost: number;
}
export interface KnowledgePath {
  nodes: string[];
  steps: RouteStep[];
  hops: number;
  cost: number;
  average_similarity: number | null;
}
export interface RouteComparison {
  origin: string;
  destination: string;
  bfs: KnowledgePath | null;
  dijkstra: KnowledgePath | null;
}
export interface SavedRoute {
  origin: string;
  destination: string;
  algorithm: Algorithm;
  nodes: string[];
  hops: number;
  cost: number;
  average_similarity: number | null;
}

export const algorithmNames: Record<Algorithm, string> = { bfs: 'BFS', dijkstra: 'Dijkstra' };
export const isAlgorithm = (value: unknown): value is Algorithm =>
  value === 'bfs' || value === 'dijkstra';
export const savedRouteKey = (route: Pick<SavedRoute, 'origin' | 'destination' | 'algorithm'>) =>
  JSON.stringify([route.origin, route.destination, route.algorithm]);

export function isSavedRoute(value: unknown): value is SavedRoute {
  if (!value || typeof value !== 'object') return false;
  const route = value as Partial<SavedRoute>;
  return (
    typeof route.origin === 'string' &&
    typeof route.destination === 'string' &&
    isAlgorithm(route.algorithm) &&
    Array.isArray(route.nodes) &&
    route.nodes.every((id) => typeof id === 'string') &&
    new Set(route.nodes).size === route.nodes.length &&
    route.nodes[0] === route.origin &&
    route.nodes.at(-1) === route.destination &&
    Number.isInteger(route.hops) &&
    (route.hops ?? -1) >= 0 &&
    route.nodes.length === (route.hops ?? -1) + 1 &&
    Number.isFinite(route.cost) &&
    (route.cost ?? -1) >= 0 &&
    (route.hops === 0
      ? route.average_similarity === null && route.cost === 0
      : Number.isFinite(route.average_similarity) &&
        (route.average_similarity ?? -1) >= 0 &&
        (route.average_similarity ?? 2) <= 1)
  );
}

// A dedicated, ordered layout of the selected route. The normal exploration is preserved.
export function routeView(
  path: KnowledgePath | null,
  endpoints: [string, string],
): { graph: VisibleGraph; state: Exploration } {
  const nodes = path?.nodes ?? [...new Set(endpoints)];
  const positions: Exploration['positions'] = {};
  const columns = Math.min(3, nodes.length);
  nodes.forEach((id, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    positions[id] = { x: (row % 2 === 0 ? column : columns - 1 - column) * 350, y: row * 205 };
  });
  return {
    graph: { ids: nodes, edges: path?.steps ?? [], parents: new Map() },
    state: { root: nodes[0], expanded: [], pinned: [], positions },
  };
}
