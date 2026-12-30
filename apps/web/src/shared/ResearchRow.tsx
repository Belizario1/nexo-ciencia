import { ArrowUpRight, Bookmark, CalendarDays, Share2, Layers } from 'lucide-react';
import type { Research } from '../services/api';
import { detailLink, copyText, researchUrl } from '../services/navigation';
import type { Library } from '../features/library/useLibrary';
import { labels as topicLabels } from '../features/explorer/themes';
export { topicLabels };
export function TopicTags({ ids }: { ids: string[] }) {
  return <div className="tags">{ids.map(id => <span className={'tag tag-' + id} key={id}>{topicLabels[id] ?? id}</span>)}</div>;
}
export function ResearchRow({ record, library, notify, share = false }: { record: Research; library: Library; notify: (text: string) => void; share?: boolean }) {
  const saved = library.isSaved(record.id);
  return <article className="research-row">
    <div className="research-icon" aria-hidden="true"><span></span><span></span><span></span></div>
    <div className="research-body">
      <TopicTags ids={record.categories} />
      <a className="research-title" href={detailLink(record.id)}>{record.title}</a>
      <div className="research-meta"><span><CalendarDays size={14} />{record.year ?? 'Año no informado'}</span><strong title={record.university}>{record.university_label}</strong>{record.career && <span>{record.career}</span>}{record.authors.length > 0 && <span className="research-authors">{record.authors.join('; ')}</span>}</div>
    </div>
    <div className="row-actions"><a className="open-arrow" href={"#atlas?"+new URLSearchParams({id:record.id})} aria-label="Explorar en Atlas" title="Explorar en Atlas"><Layers size={17}/></a>
      <button className={'icon-button bookmark ' + (saved ? 'saved' : '')} aria-label={saved ? 'Eliminar de biblioteca' : 'Guardar investigación'} aria-pressed={saved} title={saved ? 'Quitar de biblioteca' : 'Guardar'} onClick={() => { library.toggle(record.id); notify(saved ? 'Investigación retirada' : 'Guardada en biblioteca'); }}><Bookmark size={21} fill={saved ? 'currentColor' : 'none'} /></button>
      {share ? <button className="icon-button" title="Copiar enlace directo de NEXO CIENCIA" aria-label="Compartir enlace" onClick={() => copyText(researchUrl(record.id)).then(() => notify('Enlace copiado')).catch(() => notify('No se pudo copiar el enlace'))}><Share2 size={18} /></button> : <a className="open-arrow" href={detailLink(record.id)} aria-label="Abrir investigación"><ArrowUpRight size={18} /></a>}
    </div>
  </article>;
}



