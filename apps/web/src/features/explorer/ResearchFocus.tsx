import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Network, Route, Search } from 'lucide-react';
import { affiliation } from '../../services/api';
import { detailLink } from '../../services/navigation';
import { color, type AtlasData, type AtlasNode } from '../atlas/model';
import { otherEnd } from './exploration';
import { ThemeImage } from './NetworkCanvas';
import { labels, pictures } from './themes';

interface Props {
  root: AtlasNode;
  data: AtlasData;
  saved: boolean;
  canGoBack: boolean;
  onBack: () => void;
  onAreas: () => void;
  onSelect: (id: string) => void;
  onSave: () => void;
  onMap: () => void;
  onRoute: () => void;
}

export function ResearchFocus({ root, data, saved, canGoBack, onBack, onAreas, onSelect, onSave, onMap, onRoute }: Props) {
  const research = root.research;
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState<'all' | 'schools' | 'universities'>('all');
  const related = useMemo(() => {
    const byId = new Map(data.nodes.map(node => [node.research.id, node]));
    return data.edges.filter(edge => edge.source === research.id || edge.target === research.id)
      .map(edge => ({ edge, node: byId.get(otherEnd(edge, research.id))! }))
      .sort((a, b) => b.edge.weight - a.edge.weight || a.node.research.id.localeCompare(b.node.research.id));
  }, [data, research.id]);
  const universities = related.filter(({node}) => node.research.university_id !== research.university_id);
  const schools = related.filter(({node}) => research.school_id && node.research.school_id && node.research.school_id !== research.school_id);
  const matches = filter === 'universities' ? universities : filter === 'schools' ? schools : related;
  const visible = all ? matches : matches.slice(0, 5);

  return <section className="research-focus" aria-label="Exploración de investigación">
    <nav className="focus-breadcrumb" aria-label="Navegación de exploración">
      <button onClick={onAreas}><ArrowLeft size={16}/> Áreas</button>
      {canGoBack && <button onClick={onBack}>Investigación anterior</button>}
      <span>{labels[root.group] ?? 'Investigaciones'}</span>
    </nav>
    <div className="focus-layout">
      <article className="focus-study">
        <div className="focus-study-body">
          <div className="focus-meta"><span className="focus-topic" style={{'--focus-topic':color(root.group)} as React.CSSProperties}>{labels[root.group]}</span><span>{research.year ?? 'Sin año'}</span></div>
          <h2>{research.title}</h2>
          <p className="focus-school">{affiliation(research)}</p>
          {research.authors.length > 0 && <p className="focus-authors">{research.authors.join(' · ')}</p>}
          <div className="focus-study-actions">
            <a href={detailLink(research.id)} className="button primary">Ver investigación <ArrowUpRight size={17}/></a>
            <button aria-pressed={saved} onClick={onSave} className="button secondary"><Bookmark size={17} fill={saved ? 'currentColor' : 'none'}/>{saved ? 'Guardada' : 'Guardar'}</button>
          </div>
          <button className="focus-mobile-related button secondary" onClick={()=>document.getElementById('focus-related-heading')?.scrollIntoView({block:'start',behavior:'auto'})}>Ver {related.length} investigaciones relacionadas <ArrowRight size={16}/></button>
          <div className="focus-secondary-actions">
            <button onClick={onMap}><Network size={18}/> Ver mapa de conexiones <ArrowRight size={15}/></button>
            <button onClick={onRoute}><Route size={18}/> Crear ruta desde aquí <ArrowRight size={15}/></button>
          </div>
          {research.keywords.length > 0 && <div className="focus-keywords"><h3>Palabras clave</h3><div>{research.keywords.map(keyword => <span key={keyword}>{keyword}</span>)}</div></div>}
        </div>
        {pictures[root.group] && <div className="focus-study-image">
          <ThemeImage group={root.group} className="focus-photo"/>
          <span>Fotografía temática de referencia</span>
        </div>}
      </article>
      <section className="focus-related" aria-labelledby="focus-related-heading">
        <header className="focus-related-header">
          <div><h2 id="focus-related-heading">Investigaciones relacionadas</h2><p>Conexiones por términos compartidos en títulos y palabras clave.</p></div>
          <span className="focus-total">{related.length}</span>
        </header>
        <div className="focus-filters" aria-label="Filtrar investigaciones relacionadas">
          <button onClick={()=>{setFilter('all');setAll(false);}} aria-pressed={filter === 'all'}>Todas ({related.length})</button>
          <button onClick={()=>{setFilter('universities');setAll(false);}} aria-pressed={filter === 'universities'}>Otras universidades ({universities.length})</button>
          {research.school_id && <button onClick={()=>{setFilter('schools');setAll(false);}} aria-pressed={filter === 'schools'}>Otras escuelas ({schools.length})</button>}
        </div>
        {visible.length > 0 ? <div className="focus-related-list">{visible.map(({edge,node}) => {
          const next=node.research;
          return <article key={next.id} className="focus-related-item">
            <button className="focus-related-link" onClick={()=>onSelect(next.id)} aria-label={'Explorar conexiones de '+next.title}>
              <span className="focus-related-meta"><span>{affiliation(next)} · {next.year ?? 'Sin año'}</span><span className="focus-score" title={'Similitud coseno TF-IDF: '+edge.weight.toFixed(4)}>{Math.round(edge.weight*100)}% similitud</span></span>
              <strong className="focus-related-title">{next.title}</strong>
              <span className="focus-terms"><strong>En común</strong> {edge.terms.join(' · ')}</span>
              <span className="focus-open">Explorar conexiones <ArrowRight size={15}/></span>
            </button>
          </article>;
        })}</div> : <div className="focus-empty"><Search size={24}/><p>{filter !== 'all' ? 'No hay conexiones para este filtro.' : 'No se encontraron conexiones temáticas sobre el umbral actual.'}</p></div>}
        {matches.length > 5 && <button className="button secondary focus-show-all" onClick={()=>setAll(!all)}>{all ? 'Mostrar las cinco más similares' : 'Ver todas las conexiones ('+matches.length+')'}</button>}
      </section>
    </div>
  </section>;
}
