import React, { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Bookmark, Compass, Download, Layers, RefreshCw } from 'lucide-react';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-ext-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-ext-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-ext-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-ext-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import '@fontsource/plus-jakarta-sans/latin-ext-800.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-ext-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-ext-500.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-ext-400.css';
import './styles.css';
import { api } from './services/api';
import { readRoute } from './services/navigation';
import { useAsync } from './services/useAsync';
import { useLibrary } from './features/library/useLibrary';
import { usePwa } from './features/pwa/usePwa';
import { Discover } from './pages/Discover';
import { ErrorState, Loading } from './shared/States';

const Atlas = lazy(() => import('./pages/Atlas').then(module => ({ default: module.Atlas })));
const LibraryPage = lazy(() => import('./pages/LibraryPage').then(module => ({ default: module.LibraryPage })));
const ResearchDetail = lazy(() => import('./pages/ResearchDetail').then(module => ({ default: module.ResearchDetail })));

class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <main className="page"><ErrorState error="No se pudo cargar esta sección. Recarga la aplicación para obtener la versión actual." retry={() => location.reload()}/></main>
      : this.props.children;
  }
}
function Brand() {
  return <a href="#atlas" className="brand" aria-label="NEXO CIENCIA inicio">
    <img className="brand-symbol" src="/brand.svg" alt="" width="55" height="36"/>
    <span><strong>NEXO <b>ciencia</b></strong><small>Universidad Nacional del Altiplano</small></span>
  </a>;
}
function InstitutionMarks() {
  return <div className="institution-marks" aria-label="Instituciones de referencia">
    <a href="https://portal.unap.edu.pe/" target="_blank" rel="noreferrer" title="Universidad Nacional del Altiplano"><img src="/institution/escudo-una.png" alt="Escudo de la UNA Puno" width="40" height="40"/></a>
    <a href="https://sistemas.unap.edu.pe/" target="_blank" rel="noreferrer" title="Escuela Profesional de Ingeniería de Sistemas"><img src="/institution/ingenieria-sistemas.svg" alt="Escudo de Ingeniería de Sistemas" width="40" height="40"/></a>
  </div>;
}
function App() {
  const [route, setRoute] = useState(readRoute);
  const routeRef = useRef(route);
  const [toast, setToast] = useState('');
  const [discoveryEnabled, setDiscoveryEnabled] = useState(route.page === 'descubrir');
  const discovery = useAsync(signal => api.discover(signal), 'discover', discoveryEnabled);
  const library = useLibrary();
  const pwa = usePwa();
  useEffect(() => {
    const handle = () => {
      const next = readRoute();
      if (next.page !== routeRef.current.page || next.page !== 'atlas') window.scrollTo(0,0);
      routeRef.current = next;
      setRoute(next);
    };
    window.addEventListener('hashchange',handle);
    return () => window.removeEventListener('hashchange',handle);
  },[]);
  useEffect(() => {
    if(route.page==='descubrir'){
      setDiscoveryEnabled(true);
      try{sessionStorage.setItem('nexo-last-discovery',location.hash||'#descubrir');}catch{/* Session storage may be unavailable. */}
    }
  },[route]);
  useEffect(() => {
    const names = {descubrir:'Descubrir',atlas:'Atlas del conocimiento',biblioteca:'Biblioteca',investigacion:'Investigación'};
    document.title = 'NEXO CIENCIA · ' + names[route.page];
  }, [route.page]);
  useEffect(() => {
    if(!toast)return;
    const timer=setTimeout(()=>setToast(''),2400);
    return()=>clearTimeout(timer);
  },[toast]);
  const selected=route.page==='investigacion'?'descubrir':route.page;
  const links=[{id:'atlas',label:'Atlas',Icon:Layers},{id:'descubrir',label:'Buscar',Icon:Compass},{id:'biblioteca',label:'Biblioteca',Icon:Bookmark}];
  function nav(mobile=false){
    return <nav className={mobile?'mobile-nav':'main-nav'} aria-label={mobile?'Navegación móvil':'Navegación principal'}>
      {links.map(({id,label,Icon})=><a key={id} href={'#'+id} aria-current={selected===id?'page':undefined} className={selected===id?'active':''}><Icon size={22}/><span>{label}</span>{id==='biblioteca'&&(library.saved.length>0||library.routes.length>0)&&<i className="saved-dot"/>}</a>)}
    </nav>;
  }
  return <>
    <a className="skip-link" href="#main-content" onClick={event=>{event.preventDefault();document.getElementById('main-content')?.focus();}}>Saltar al contenido</a>
    <header className="site-header"><div className="header-inner"><Brand/>{nav()}<InstitutionMarks/></div></header>
    {pwa.hasUpdate && <div className="pwa-update" role="status"><span>Una nueva versión está disponible.</span><button className="button secondary compact" disabled={pwa.updating} onClick={pwa.update}><RefreshCw size={15}/>{pwa.updating?'Actualizando…':'Actualizar'}</button></div>}
    <div id="main-content" tabIndex={-1}>
      <PageBoundary key={route.page}>
        <Suspense fallback={<main className="page"><Loading/></main>}>
          {route.page==='descubrir'?<Discover route={route} discovery={discovery.data} discoveryLoading={discovery.loading||!discoveryEnabled} discoveryError={discovery.error} retryDiscovery={discovery.retry} library={library} notify={setToast}/>
          :route.page==='atlas'?<Atlas route={route} library={library} notify={setToast}/>
          :route.page==='biblioteca'?<LibraryPage library={library} notify={setToast}/>
          :<ResearchDetail id={route.params.get('id')??''} library={library} notify={setToast}/>}
        </Suspense>
      </PageBoundary>
    </div>
    <footer className="site-footer"><span>Proyecto académico independiente · Ingeniería de Sistemas, UNA Puno.</span><a href="/institution/credits.html" target="_blank" rel="noreferrer">Créditos visuales</a><a href="https://repositorio.unap.edu.pe/" target="_blank" rel="noreferrer">Repositorio UNA Puno ↗</a>{pwa.canInstall&&<button className="text-button pwa-install" onClick={()=>pwa.install()}><Download size={15}/> Instalar aplicación</button>}</footer>
    {nav(true)}<div className="toast" role="status" aria-live="polite">{toast}</div>
  </>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);

