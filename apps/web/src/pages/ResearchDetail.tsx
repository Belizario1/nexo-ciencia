import { ArrowLeft, Bookmark, ExternalLink, Share2, Copy, Info, ArrowRight } from 'lucide-react';
import { api } from '../services/api';
import { useAsync } from '../services/useAsync';
import { copyText, researchUrl, shareAppLink } from '../services/navigation';
import { TopicTags, ResearchRow } from '../shared/ResearchRow';
import { Loading, ErrorState, Empty } from '../shared/States';
import type { Library } from '../features/library/useLibrary';

export function ResearchDetail({ id, library, notify }: { id: string; library: Library; notify: (t: string)=>void }) {
  const result = useAsync(signal => api.detail(id,signal), id);
  const copy = (text: string, label: string) => copyText(text).then(()=>notify(label)).catch(()=>notify('No se pudo copiar.'));
  if(result.loading) return <main className="page"><Loading/></main>;
  if(result.error || !result.data) return <main className="page"><ErrorState error={result.error ?? 'Investigación no encontrada'} retry={result.retry}/><a className="button secondary" href="#descubrir">Volver a descubrir investigaciones</a></main>;
  const d=result.data, saved=library.isSaved(id);
  const citation = [d.authors.join('; '), d.year ? '(' + d.year + ').' : '(s. f.).', d.title + '.', d.university + '.', d.original_url].filter(Boolean).join(' ');
  let back = '#descubrir';
  try { const previous=sessionStorage.getItem('nexo-last-discovery'); if(previous?.startsWith('#descubrir'))back=previous; } catch { /* Storage may be unavailable. */ }
  return <main className="page detail-page">
    <a className="back-link" href={back}><ArrowLeft size={18}/> Descubrir investigaciones</a>
    <div className="detail-layout"><article className="detail-main"><div className="section-kicker"><span className="copper-line"></span> INVESTIGACIÓN · REPOSITORIO {d.university_label}</div><TopicTags ids={d.categories}/><h1>{d.title}</h1><p className="detail-authors">{d.authors.length ? d.authors.join(' · ') : 'Autores no disponibles para exposición'}</p><div className="detail-meta"><span>{d.year ?? 'Año no informado'}</span><span>{d.university_label}</span>{d.career && <span>{d.career}</span>}</div>
      <div className="detail-actions"><a className="button secondary" href={"#atlas?"+new URLSearchParams({id})}>Ver en Atlas <ArrowRight size={18}/></a><a className="button primary" href={d.original_url} target="_blank" rel="noreferrer">Abrir en repositorio <ExternalLink size={18}/></a><button className="button secondary" aria-pressed={saved} onClick={()=>{library.toggle(id);notify(saved?'Investigación retirada':'Guardada en biblioteca');}}><Bookmark size={20} fill={saved?'currentColor':'none'}/>{saved?'Guardado':'Guardar'}</button><button className="button secondary" title="Copiar enlace directo de NEXO CIENCIA" onClick={()=>copy(researchUrl(id),'Enlace copiado')}><Copy size={18}/> Copiar enlace</button><button className="button secondary" onClick={()=>shareAppLink(researchUrl(id),d.title).then(action=>{if(action!=='cancelled')notify(action==='copied'?'Enlace copiado':'Enlace compartido');}).catch(()=>notify('No se pudo compartir.'))}><Share2 size={18}/> Compartir</button><button className="button secondary" onClick={()=>copy(citation,'Referencia copiada')}><Copy size={18}/> Copiar referencia</button></div>
      {library.collections.length >0 && <label className="assign-detail">Organizar en colección <select value="" onChange={e => { if(e.target.value){library.assign(e.target.value,id);notify('Colección actualizada');} }}><option value="">Seleccionar colección…</option>{library.collections.map(c=><option key={c.id} value={c.id}>{c.researchIds.includes(id)?'✓ ':''}{c.name}</option>)}</select></label>}
      <section className="detail-section"><h2>Palabras clave</h2>{d.keywords.length?<div className="keyword-list">{d.keywords.map((k,i)=><a key={i} href={'#descubrir?'+new URLSearchParams({q:k})}>{k}<ArrowRight size={13}/></a>)}</div>:<p>No informadas.</p>}</section>
      <section className="detail-section"><h2>Resumen</h2><div className="info-note"><Info size={20}/><p>Consulta el resumen y la disponibilidad del texto completo en la ficha del repositorio.</p></div></section>
    </article><aside className="source-panel"><span className="eyebrow">PROCEDENCIA</span><h2>Registro institucional</h2><dl><dt>Universidad</dt><dd><a href={'#descubrir?'+new URLSearchParams({university:d.university_id})}>{d.university}</a></dd>
      {d.career && <><dt>Escuela o programa</dt><dd>{d.career}</dd></>}
      {d.document_type && <><dt>Tipo de publicación</dt><dd>{d.document_type}</dd></>}
      {d.alicia_url && <><dt>Catálogo nacional</dt><dd><a href={d.alicia_url} target="_blank" rel="noreferrer">Ver ficha en ALICIA <ExternalLink size={14}/></a></dd></>}
      <dt>Identificador persistente</dt><dd className="mono">{d.id}</dd><dt>Licencia de metadatos</dt><dd>{d.metadata_license ?? 'No informada en la muestra'}</dd><dt>Licencia de la obra</dt><dd>{d.document_license ? <a href={d.document_license} target="_blank" rel="noreferrer">Ver licencia informada <ExternalLink size={14}/></a> : 'No informada'}</dd><dt>Acceso a la obra</dt><dd>{d.access_status ?? 'No informado en la muestra'}</dd></dl><a href={d.original_url} target="_blank" rel="noreferrer" className="text-button">Ver fuente original <ArrowRight size={17}/></a><button className="text-button" onClick={()=>copy(d.original_url,'Enlace copiado')}><Copy size={16}/> Copiar enlace del repositorio</button></aside></div>
    <section className="related-section"><div className="section-head"><div><span className="eyebrow">CONEXIONES TEMÁTICAS</span><h2>Investigaciones relacionadas</h2><p>Similitud del coseno TF-IDF de título y palabras clave. No representa citas científicas.</p></div></div>{d.related.length ? d.related.map(relation=><div key={relation.research.id} className="related-item"><ResearchRow record={relation.research} library={library} notify={notify}/><div className="relation-explainer"><span>Similitud {relation.score.toFixed(2)}</span><span>Coincidencias: {relation.terms.join(', ')}</span></div></div>):<Empty text="No hay coincidencias temáticas suficientes en la muestra."/>}</section>
  </main>;
}


