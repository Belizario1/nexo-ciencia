import { useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Filter, SlidersHorizontal } from 'lucide-react';
import { api, type Discovery } from '../services/api';
import { navigate, type Route } from '../services/navigation';
import { useAsync } from '../services/useAsync';
import { ResearchRow } from '../shared/ResearchRow';
import { SearchBox } from '../shared/SearchBox';
import { Empty, ErrorState, Loading } from '../shared/States';
import type { Library } from '../features/library/useLibrary';

type Props = { route: Route; discovery?: Discovery; discoveryLoading: boolean; discoveryError?: string; retryDiscovery: () => void; library: Library; notify: (t: string) => void };

export function Discover({ route, discovery, discoveryLoading, discoveryError, retryDiscovery, library, notify }: Props) {
  const p = route.params;
  const university = p.get('university') ?? '';
  const institution = discovery?.universities.find(u => u.id === university);
  const schools = discovery?.schools.filter(s => !university || s.university_id === university);
  const q = p.get('q') ?? '', category = p.get('category') ?? '', school = p.get('school') ?? '';
  const from = p.get('from_year') ?? '', to = p.get('to_year') ?? '', sort = p.get('sort') ?? 'relevance';
  const page = Math.max(0, Number(p.get('page') ?? '0') || 0);
  const filtered = !!(q || university || category || school || from || to || p.has('sort') || p.has('page') || p.has('all'));
  const activeFilters = [category, school, from, to, sort !== 'relevance' ? sort : ''].filter(Boolean).length;
  const [filtersOpen, setFiltersOpen] = useState(activeFilters > 0);
  const params = new URLSearchParams({ q, university, category, school, sort, limit: '16', offset: String(page*16) });
  if (from) params.set('from_year', from);
  if (to) params.set('to_year', to);
  const searchResult = useAsync(signal => api.search(params, signal), params.toString(), filtered);
  const result = filtered ? searchResult : {
    data: discovery && { total: discovery.total, items: discovery.recent, limit: 8, offset: 0 },
    loading: discoveryLoading, error: discoveryError, retry: retryDiscovery,
  };
  function refine(changes: Record<string,string>) {
    navigate('descubrir', { q, university, category, school, from_year: from, to_year: to, sort: sort === 'relevance' ? '' : sort, all: p.get('all') ?? '', ...changes });
  }
  function reset() { navigate('descubrir'); setFiltersOpen(false); }
  const chosen = discovery?.categories.find(c => c.id === category);
  return <main className="page discover discovery-search-page">
    <div className="page-title"><h1>Buscar investigaciones</h1><p>Explora una selección de investigaciones de universidades peruanas.</p></div>
    <SearchBox value={q} onSubmit={value => refine({ q: value, page: '' })} placeholder="Tema, autor o universidad" />
    {discovery && <section className="university-filter" aria-label="Filtrar por universidad">
      <div className="university-options">
        <button aria-pressed={!university} onClick={() => refine({university:'', school:''})}>Todas <span>{discovery.total}</span></button>
        {discovery.universities.map(u => <button key={u.id} aria-pressed={university === u.id} title={u.name}
          onClick={() => refine({university:u.id, school:''})}>{u.label} <span>{u.count}</span></button>)}
      </div>
      {institution && <div className="university-source">
        <strong>{institution.name}</strong>
        <a href={institution.repository_url} target="_blank" rel="noreferrer">Abrir repositorio <ExternalLink size={14}/></a>
      </div>}
    </section>}
    <section className="results-section" aria-labelledby="results-heading">
      <div className="section-head"><h2 id="results-heading">{q ? 'Resultados para “' + q + '”' : chosen ? chosen.label : filtered ? 'Investigaciones' : 'Investigaciones recientes'}</h2>
        <button className="button secondary compact" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={17}/> Filtros{activeFilters ? ' ('+activeFilters+')' : ''}</button></div>
      {filtersOpen && <div className="filterbar">
        {!!schools?.length && <label>Escuela o programa<select value={school} onChange={e=>refine({school:e.target.value,page:''})}><option value="">Todas las escuelas</option>{schools.map(c=><option value={c.id} key={c.id}>{!university && discovery?.universities.find(u=>u.id===c.university_id)?.label + ' · '}{c.label}</option>)}</select></label>}
        <label>Tema<select value={category} onChange={e=>refine({category:e.target.value,page:''})}><option value="">Todos</option>{discovery?.categories.map(c => <option value={c.id} key={c.id}>{c.label}</option>)}</select></label>
        <label>Desde<select value={from} onChange={e => refine({from_year:e.target.value,page:''})}><option value="">Todos</option>{discovery?.years.map(y=><option value={y} key={y}>{y}</option>)}</select></label>
        <label>Hasta<select value={to} onChange={e => refine({to_year:e.target.value,page:''})}><option value="">Todos</option>{discovery?.years.map(y=><option value={y} key={y}>{y}</option>)}</select></label>
        <label>Orden<select value={sort} onChange={e=>refine({sort:e.target.value,page:''})}><option value="relevance">Relevancia</option><option value="recent">Recientes</option><option value="oldest">Antiguas</option></select></label>
        <button className="text-button" onClick={reset}><Filter size={15}/> Limpiar</button>
      </div>}
      {result.loading ? <Loading/> : result.error ? <ErrorState error={result.error} retry={result.retry}/> : result.data && <>
        <p className="result-count" aria-live="polite">{filtered ? result.data.total + ' investigaciones encontradas' : result.data.total + ' investigaciones en el catálogo'}</p>
        {result.data.items.length ? <div className="research-list">{result.data.items.map(record => <ResearchRow key={record.id} record={record} library={library} notify={notify}/>)}</div> : <Empty text="No encontramos investigaciones con estos criterios." action={reset}/>}
        {!filtered && result.data.total>8 && <button className="button secondary all-results" onClick={()=>refine({all:'1',page:''})}>Ver todas las investigaciones <ArrowRight size={18}/></button>}
        {filtered && result.data.total>16 && <div className="pagination"><button disabled={page<=0} className="button secondary" onClick={()=>refine({page:String(page-1)})}><ChevronLeft size={18}/> Anterior</button><span>Página {page+1} de {Math.ceil(result.data.total/16)}</span><button disabled={(page+1)*16>=result.data.total} className="button secondary" onClick={()=>refine({page:String(page+1)})}>Siguiente <ChevronRight size={18}/></button></div>}
      </>}
    </section>
  </main>;
}
