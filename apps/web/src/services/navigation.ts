export type Page = 'descubrir' | 'atlas' | 'biblioteca' | 'investigacion';
export interface Route { page: Page; params: URLSearchParams }
export function readRoute(): Route {
  const [name, query = ''] = location.hash.slice(1).split('?');
  const page = ['descubrir', 'atlas', 'biblioteca', 'investigacion'].includes(name) ? name as Page : 'atlas';
  return { page, params: new URLSearchParams(query) };
}
export function navigate(page: Page, params: Record<string, string> = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => !!value));
  location.hash = page + (query.size ? '?' + query : '');
}
export function detailLink(id: string): string { return '#investigacion?' + new URLSearchParams({ id }); }
export function routeLink(origin: string, destination: string, algorithm: 'bfs' | 'dijkstra'): string {
  return '#atlas?' + new URLSearchParams({ route: '1', origin, destination, algorithm });
}
export function absoluteAppLink(fragment: string, base = location.href): string {
  const url = new URL(base);
  url.search = '';
  url.hash = fragment.replace(/^#/, '');
  return url.href;
}
export const researchUrl = (id: string) => absoluteAppLink(detailLink(id));
export const routeUrl = (origin: string, destination: string, algorithm: 'bfs' | 'dijkstra') =>
  absoluteAppLink(routeLink(origin, destination, algorithm));
export function normalized(value: string): string { return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase(); }
export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* Browser may deny clipboard. */ }
  const input = document.createElement('textarea');
  input.value = text; input.style.position = 'fixed'; input.style.opacity = '0';
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.append(input); input.select();
  try { if (!document.execCommand('copy')) throw new Error('No se pudo copiar.'); }
  finally { input.remove(); focused?.focus({preventScroll:true}); }
}
export async function shareAppLink(url: string, title: string): Promise<'shared'|'copied'|'cancelled'> {
  if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare({title,url}))) {
    try { await navigator.share({title,url}); return 'shared'; }
    catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'; }
  }
  await copyText(url);
  return 'copied';
}
