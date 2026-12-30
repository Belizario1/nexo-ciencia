import type { RouteComparison } from '../features/routes/model';
import type { AtlasData } from '../features/atlas/model';
export interface Research {
  id: string; title: string; authors: string[]; year: number | null; career: string;
  keywords: string[]; categories: string[]; original_url: string; document_license: string | null;
  metadata_license: string | null; document_type: string | null; abstract: null; abstract_status: string; access_status: string | null;
  university_id: string; university: string; university_label: string; alicia_url: string | null;
  school_id: string; academic_area: string;
}
export interface Category { id: string; label: string; count: number }
export interface University extends Category { name: string; repository_url: string }
export interface School extends Category { area: string; university_id: string }
export interface Discovery { total: number; categories: Category[]; schools: School[]; universities: University[]; interdisciplinary_connections: number; interuniversity_connections: number; years: number[]; recent: Research[] }
export function affiliation(r: Research) {
  return [r.university_label, r.career.replace(/^Escuela Profesional de\s+/i, '')].filter(Boolean).join(' · ');
}
export interface SearchResult { total: number; items: Research[]; offset: number; limit: number }
export interface Related { research: Research; score: number; terms: string[]; relation: string; method: string }
export interface Detail extends Research { related: Related[] }
async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try { response = await fetch('/api/' + path, { signal, cache: 'no-store', headers: { Accept: 'application/json' } }); }
  catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('No se pudo conectar con el catálogo. Comprueba tu conexión e inténtalo de nuevo.');
  }
  if (!response.ok) throw new Error(response.status === 404 ? 'La investigación o uno de los extremos de la ruta ya no está en el catálogo.' : 'No se pudo consultar el catálogo. Inténtalo de nuevo.');
  return response.json();
}
export const api = {
  atlas: (signal?: AbortSignal) => get<AtlasData>('atlas', signal),
  routes: (origin: string, destination: string, signal?: AbortSignal) => get<RouteComparison>('routes?' + new URLSearchParams({ origin, destination }), signal),
  discover: (signal?: AbortSignal) => get<Discovery>('discover', signal),
  search: (params: URLSearchParams, signal?: AbortSignal) => get<SearchResult>('search?' + params, signal),
  async catalog(signal?: AbortSignal, query = '', university = ''): Promise<Research[]> {
    const items: Research[] = [];
    let total = 1;
    while (items.length < total) {
      const page = await get<SearchResult>('search?' + new URLSearchParams({ q: query, university, limit: '150', offset: String(items.length) }), signal);
      total = page.total;
      if (!page.items.length) break;
      items.push(...page.items);
    }
    return items;
  },
  suggestions: (q: string, signal?: AbortSignal) => get<{ suggestions: string[] }>('suggest?' + new URLSearchParams({ q }), signal),
  detail: (id: string, signal?: AbortSignal) => get<Detail>('research?' + new URLSearchParams({ id }), signal),
};


