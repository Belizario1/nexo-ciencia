import type { Research, University } from '../../services/api';

export interface AtlasNode {
  research: Research;
  group: string;
  position: [number, number, number];
  degree: number;
}
export interface AtlasGroup {
  id: string;
  label: string;
  count: number;
  position: [number, number];
  region: [number, number, number, number];
}
export interface AtlasEdge {
  source: string;
  target: string;
  weight: number;
  terms: string[];
}
export interface AtlasData {
  nodes: AtlasNode[];
  groups: AtlasGroup[];
  edges: AtlasEdge[];
  threshold: number;
  neighbors: number;
  isolated: number;
  interdisciplinary_connections: number;
  interuniversity_connections: number;
  universities: University[];
}
export const colors: Record<string, [number, number, number]> = {
  ia: [115, 77, 176],
  software: [40, 78, 200],
  datos: [186, 102, 47],
  redes: [30, 120, 102],
  seguridad: [155, 61, 79],
  iot: [39, 111, 145],
  salud: [188, 74, 107],
  agro: [62, 129, 70],
  ambiente: [15, 130, 120],
  educacion: [155, 100, 37],
  sociedad: [110, 90, 160],
  economia: [153, 133, 38],
  derecho: [117, 81, 77],
  infraestructura: [65, 109, 151],
  other: [108, 117, 137],
};
export const color = (group: string) => 'rgb(' + (colors[group] ?? colors.other).join(',') + ')';
export const shortTitle = (title: string) =>
  title.length > 31 ? title.slice(0, 30).trim() + '…' : title;
export function neighbors(data: AtlasData, id: string) {
  return data.edges
    .filter((e) => e.source === id || e.target === id)
    .sort(
      (a, b) =>
        b.weight - a.weight || a.source.localeCompare(b.source) || a.target.localeCompare(b.target),
    )
    .slice(0, data.neighbors);
}
