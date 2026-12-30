import { useState } from 'react';
import { Bookmark, Folder, FolderPlus, Search, Pencil, Trash2, X, Copy, Route as RouteIcon } from 'lucide-react';
import { api } from '../services/api';
import { normalized, navigate, copyText, routeUrl } from '../services/navigation';
import { useAsync } from '../services/useAsync';
import { ResearchRow } from '../shared/ResearchRow';
import { Loading, ErrorState, Empty } from '../shared/States';
import type { Library } from '../features/library/useLibrary';
import { algorithmNames, savedRouteKey } from '../features/routes/model';
import '../features/routes/routes.css';

export function LibraryPage({ library, notify }: { library: Library; notify: (t: string)=>void }) {
  const [query,setQuery]=useState(''),[collection,setCollection]=useState(''),[edit,setEdit]=useState<string|null>(null),[name,setName]=useState('');
  const all=useAsync(signal=>api.catalog(signal),'library-catalog',library.saved.length>0||library.routes.length>0);
  const chosen=library.collections.find(c=>c.id===collection);
  const ids=chosen?.researchIds??library.saved;
  const filtered=all.data?.filter(d=>ids.includes(d.id)&&normalized([d.title,d.university_label,d.university,...d.authors,...d.keywords].join(' ')).includes(normalized(query.trim())))??[];
  const routeTitle=(id:string)=>all.data?.find(item=>item.id===id)?.title??id;
  const filteredRoutes=library.routes.filter(route=>normalized([routeTitle(route.origin),routeTitle(route.destination),algorithmNames[route.algorithm]].join(' ')).includes(normalized(query.trim())));
  function begin(id: string) { setEdit(id); setName(library.collections.find(c=>c.id===id)?.name??''); }
  function submit(e: React.FormEvent) { e.preventDefault(); if(!name.trim())return; if(edit==='new'){library.create(name);notify('Colección creada');}else if(edit){library.rename(edit,name);notify('Colección renombrada');}setEdit(null);setName(''); }
  return <main className="page library-page"><div className="page-title"><span className="copper-line"/><h1>Tu biblioteca</h1><p>Organiza las investigaciones que quieres volver a leer.</p></div>
    <div className="search-field library-search"><Search size={22}/><input aria-label="Buscar en biblioteca" type="search" placeholder="Buscar en mi biblioteca" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button className="icon-button" aria-label="Limpiar búsqueda de biblioteca" onClick={()=>setQuery('')}><X size={19}/></button>}</div>
    {library.error && <div role="alert" className="info-note">{library.error}</div>}
    <section className="collections-section"><div className="section-head"><div><h2>Colecciones</h2><p>Guarda tus lecturas por proyectos o temas.</p></div><button className="button primary" onClick={()=>begin('new')}><FolderPlus size={18}/> Nueva colección</button></div>
      {edit!==null && <form className="collection-form" onSubmit={submit}><label htmlFor="collection-name">{edit==='new'?'Nombre de colección':'Nuevo nombre'}</label><input id="collection-name" autoFocus value={name} maxLength={80} placeholder="Ej. Antecedentes de tesis" onChange={e=>setName(e.target.value)}/><button className="button primary" type="submit">Guardar</button><button className="button secondary" onClick={()=>setEdit(null)} type="button">Cancelar</button></form>}
      <div className="collections-list"><button className={'collection-tile '+(!collection?'active':'')} onClick={()=>setCollection('')}><span className="folder-mark"><Bookmark size={22}/></span><div><strong>Todas las investigaciones</strong><small>{library.saved.length} {library.saved.length===1?'guardada':'guardadas'}</small></div></button>
      {library.collections.map(c=><div key={c.id} className={'collection-tile '+(collection===c.id?'active':'')}><button className="collection-main" onClick={()=>setCollection(c.id)}><span className="folder-mark"><Folder size={23}/></span><span><strong>{c.name}</strong><small>{c.researchIds.length} {c.researchIds.length===1?'investigación':'investigaciones'}</small></span></button><button className="icon-button" title="Renombrar colección" aria-label={'Renombrar '+c.name} onClick={()=>begin(c.id)}><Pencil size={17}/></button><button className="icon-button" title="Eliminar colección" aria-label={'Eliminar colección '+c.name} onClick={()=>{if(window.confirm('¿Eliminar esta colección? Los documentos seguirán guardados.')){library.removeCollection(c.id);if(collection===c.id)setCollection('');notify('Colección eliminada');}}}><Trash2 size={17}/></button></div>)}</div>
    </section><section className="library-records"><div className="section-head"><div><h2>{chosen?.name??'Investigaciones guardadas'}</h2><p>{filtered.length} {filtered.length===1?'documento':'documentos'} {query?(filtered.length===1?'encontrado':'encontrados'):'en esta vista'}</p></div></div>
      {all.loading?<Loading/>:all.error?<ErrorState error={all.error} retry={all.retry}/>:filtered.length?filtered.map(d=><div key={d.id} className="library-record"><ResearchRow record={d} library={library} notify={notify} share/>{library.collections.length>0&&<label className="assign-detail">Organizar en colección <select aria-label={'Organizar '+d.title} value="" onChange={e=>{if(e.target.value){library.assign(e.target.value,d.id);notify('Colección actualizada');}}}><option value="">Elegir colección…</option>{library.collections.map(c=><option key={c.id} value={c.id}>{c.researchIds.includes(d.id)?'✓ ':''}{c.name}</option>)}</select></label>}</div>):<div className="library-empty"><Empty text={query?'No hay coincidencias en tu biblioteca.':'Aún no hay investigaciones guardadas aquí.'}/>{!query&&<button className="button primary" onClick={()=>navigate('descubrir')}>Descubrir investigaciones</button>}</div>}
    </section>{library.routes.length>0&&<section className="library-records" aria-label="Rutas guardadas">
      <div className="section-head"><div><h2>Rutas del conocimiento</h2><p>{filteredRoutes.length} {filteredRoutes.length===1?'ruta guardada':'rutas guardadas'}</p></div></div>
      <div className="route-library-list">{filteredRoutes.map(route=><article className="route-library-item" key={savedRouteKey(route)}>
        <span className="folder-mark"><RouteIcon size={21}/></span><div><strong>{routeTitle(route.origin)} → {routeTitle(route.destination)}</strong><p>{algorithmNames[route.algorithm]} · {route.hops} {route.hops===1?'salto':'saltos'} · Costo {route.cost.toLocaleString('es-PE',{maximumFractionDigits:4})}</p></div>
        <button className="button secondary" onClick={()=>navigate('atlas',{route:'1',origin:route.origin,destination:route.destination,algorithm:route.algorithm})}>Abrir ruta</button>
        <button className="icon-button" aria-label="Copiar enlace de ruta" onClick={()=>copyText(routeUrl(route.origin,route.destination,route.algorithm)).then(()=>notify('Enlace copiado')).catch(()=>notify('No se pudo copiar.'))}><Copy size={18}/></button><button className="icon-button" aria-label="Eliminar ruta guardada" onClick={()=>{library.removeRoute(savedRouteKey(route));notify('Ruta retirada de la biblioteca');}}><Trash2 size={18}/></button>
      </article>)}</div>
    </section>}<p className="local-note">Colección local: se guarda en este navegador y no se sincroniza entre dispositivos.</p>
  </main>;
}


