import { AlertCircle, LoaderCircle, SearchX } from 'lucide-react';
export function Loading() { return <div className="state-panel" role="status"><LoaderCircle className="spin" size={25} aria-hidden="true"/><p>Cargando investigaciones…</p></div>; }
export function ErrorState({ error, retry }: { error: string; retry: () => void }) { return <div className="state-panel" role="alert"><AlertCircle size={27} aria-hidden="true"/><p>{error}</p><button className="button secondary" onClick={retry}>Reintentar</button></div>; }
export function Empty({ text, action }: { text: string; action?: () => void }) { return <div className="state-panel" role="status"><SearchX size={29} aria-hidden="true"/><p>{text}</p>{action && <button className="button secondary" onClick={action}>Limpiar filtros</button>}</div>; }

