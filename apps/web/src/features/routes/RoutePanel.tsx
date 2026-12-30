import { Bookmark, ChevronDown, ChevronUp, Copy, Route as RouteIcon, Search, Share2, X } from 'lucide-react';
import { affiliation } from '../../services/api';
import type { AtlasNode } from '../atlas/model';
import type { Library } from '../library/useLibrary';
import { detailLink, copyText, routeUrl, shareAppLink } from '../../services/navigation';
import { algorithmNames, savedRouteKey, type Algorithm, type RouteComparison } from './model';
import './routes.css';

export type Endpoint = 'origin' | 'destination';
interface Props {
  byId: Map<string, AtlasNode>;
  origin: string;
  destination: string;
  central: string;
  algorithm: Algorithm;
  comparison: RouteComparison | null;
  loading: boolean;
  error?: string;
  expanded: boolean;
  library: Library;
  notify: (text: string) => void;
  onPick: (endpoint: Endpoint) => void;
  onEndpoint: (endpoint: Endpoint, id: string) => void;
  onCalculate: () => void;
  onAlgorithm: (algorithm: Algorithm) => void;
  onExpand: () => void;
  onClose: () => void;
}

const number = (value: number) => value.toLocaleString('es-PE', { maximumFractionDigits: 4 });

export function RoutePanel({
  byId,
  origin,
  destination,
  central,
  algorithm,
  comparison,
  loading,
  error,
  expanded,
  library,
  notify,
  onPick,
  onEndpoint,
  onCalculate,
  onAlgorithm,
  onExpand,
  onClose,
}: Props) {
  const active = comparison?.[algorithm] ?? null;
  const key = savedRouteKey({ origin, destination, algorithm });
  const saved = library.routes.some((route) => savedRouteKey(route) === key);
  const title = (id: string) => byId.get(id)?.research.title ?? 'Investigación no disponible';
  const unavailable = (!!origin && !byId.has(origin)) || (!!destination && !byId.has(destination));
  function endpoint(label: string, type: Endpoint, id: string) {
    return (
      <div className="route-endpoint">
        <span className={'route-marker ' + type}>{type === 'origin' ? 'A' : 'B'}</span>
        <div>
          <strong>{label}{id && byId.has(id) && ' · ' + byId.get(id)!.research.university_label}</strong>
          <p>{id ? title(id) : 'Selecciona una investigación'}</p>
          <div className="route-endpoint-actions">
            <button onClick={() => onPick(type)}>
              <Search size={14} /> Buscar
            </button>
            <button disabled={id === central} onClick={() => onEndpoint(type, central)}>
              Usar central
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <aside
      className={'explorer-inspector knowledge-route-panel' + (expanded ? ' expanded' : '')}
      aria-label="Rutas del conocimiento"
    >
      <div className="explorer-inspector-top">
        <span className="explorer-kicker">
          <RouteIcon size={16} /> RUTAS DEL CONOCIMIENTO
        </span>
        <button
          className="inspector-expand"
          aria-label={expanded ? 'Reducir rutas' : 'Expandir rutas'}
          aria-expanded={expanded}
          onClick={onExpand}
        >
          {expanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
        </button>
        <button aria-label="Cerrar rutas" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="explorer-inspector-scroll route-panel-content">
        {endpoint('Origen', 'origin', origin)}
        {endpoint('Destino', 'destination', destination)}
        <button
          className="button primary route-calculate"
          disabled={!origin || !destination || unavailable || loading}
          onClick={onCalculate}
        >
          {loading ? 'Calculando…' : 'Calcular rutas'}
        </button>
        {unavailable&&<p role="alert" className="route-message">Un extremo ya no está disponible. Selecciona otra investigación para calcular.</p>}
        {error && (
          <p role="alert" className="route-message">
            {error}
          </p>
        )}
        {comparison && (
          <section className="route-comparison" aria-label="Comparación de algoritmos">
            <h3>Comparar rutas</h3>
            <div className="route-result-options">
              {(['bfs', 'dijkstra'] as const).map((method) => {
                const path = comparison[method];
                return (
                  <button
                    key={method}
                    className={'route-result-option ' + method}
                    aria-pressed={algorithm === method}
                    onClick={() => onAlgorithm(method)}
                  >
                    <strong>{algorithmNames[method]}</strong>
                    <small>{method === 'bfs' ? 'Menos saltos' : 'Menor costo'}</small>
                    {path ? (
                      <dl>
                        <div>
                          <dt>Saltos</dt>
                          <dd>{path.hops}</dd>
                        </div>
                        <div>
                          <dt>Costo</dt>
                          <dd>{number(path.cost)}</dd>
                        </div>
                        <div>
                          <dt>Similitud media</dt>
                          <dd>
                            {path.average_similarity === null ? '—' : number(path.average_similarity)}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p>Sin ruta</p>
                    )}
                  </button>
                );
              })}
            </div>
            {!active ? (
              <p className="route-message">
                No existe una ruta entre las investigaciones seleccionadas en el grafo actual.
              </p>
            ) : (
              <div className="route-path-description">
                <h3>Recorrido {algorithmNames[algorithm]}</h3>
                {active.hops === 0 && (
                  <p className="route-message">
                    Origen y destino son la misma investigación. No se necesitan conexiones.
                  </p>
                )}
                <ol className="route-path-list">
                  {active.nodes.map((id, index) => {
                    const step = active.steps[index];
                    return (
                      <li key={id}>
                        <div className="route-path-node">
                          <span>{index + 1}</span>
                          <div><a href={detailLink(id)}>{title(id)}</a><small>{byId.has(id) && affiliation(byId.get(id)!.research)}</small></div>
                        </div>
                        {step && (
                          <div className="route-path-step">
                            <small>
                              Similitud {number(step.weight)} · costo {number(step.cost)}
                            </small>
                            <p>
                              {step.terms.length
                                ? step.terms.join(' · ')
                                : 'Sin términos compartidos registrados'}
                            </p>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <div className="route-endpoint-actions">
                  <button onClick={()=>copyText(routeUrl(origin,destination,algorithm)).then(()=>notify('Enlace copiado')).catch(()=>notify('No se pudo copiar.'))}><Copy size={15}/> Copiar ruta</button>
                  <button onClick={()=>shareAppLink(routeUrl(origin,destination,algorithm),'NEXO CIENCIA · Ruta '+algorithmNames[algorithm]).then(action=>{if(action!=='cancelled')notify(action==='copied'?'Enlace copiado':'Enlace compartido');}).catch(()=>notify('No se pudo compartir.'))}><Share2 size={15}/> Compartir</button>
                </div>
                <button
                  className="button secondary route-save"
                  onClick={() => {
                    if (saved) {
                      library.removeRoute(key);
                      notify('Ruta retirada de la biblioteca');
                    } else {
                      library.saveRoute({
                        origin,
                        destination,
                        algorithm,
                        nodes: active.nodes,
                        hops: active.hops,
                        cost: active.cost,
                        average_similarity: active.average_similarity,
                      });
                      notify('Ruta guardada en biblioteca');
                    }
                  }}
                  aria-pressed={saved}
                >
                  <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
                  {saved ? 'Quitar ruta guardada' : 'Guardar ruta ' + algorithmNames[algorithm]}
                </button>
              </div>
            )}
          </section>
        )}
        <details className="route-algorithm-help">
          <summary>¿Cómo funcionan los algoritmos?</summary>
          <p>
            <strong>BFS:</strong> explora por niveles mediante cola FIFO y minimiza el número de saltos.
          </p>
          <p>
            <strong>Dijkstra:</strong> usa una cola de prioridad para minimizar la suma de costos (1 −
            similitud coseno). En empates de costo, elige menos saltos.
          </p>
          <p>
            Ambos reconstruyen el camino usando predecesores y exclusivamente las aristas temáticas
            existentes.
          </p>
        </details>
      </div>
    </aside>
  );
}

