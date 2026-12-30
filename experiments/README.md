# Laboratorio local PROMPT 002-B

Se conserva separado del proyecto definitivo. `upstream/` contiene clones externos aislados, `runtime/` librerías, fixtures de ejecución y datos regenerables, ambos ignorados por Git. `evidence/` contiene capturas reales y resultados de ejecución. `licenses/` conserva los avisos de los candidatos efectivamente ejecutados y las librerías del visor. El importador y corpus de PROMPT 001 no se utilizan ni se modifican.

## Reproducción

Entorno observado: Windows, Node v26.13.0, npm 11.20.0, Python 3.14.5, Git 2.54.0.windows.1, Edge 159.0.4402.72 instalado localmente. Código fuente externo fijado:

| Repositorio | Commit |
|---|---|
| Headstart | 167c9fa287d82da14a46aec0562faa51850e2396 |
| Leiden Paper Map | 326dc331ce5ff82bd1653507eda68ca432fc7703 |
| Paperscape mapclient | d176798758e73344b27fb43feff724ba60c111e2 |
| Gephi Lite | 5bb44e7365e8ca21008aada1fb744e5c90efb89b |
| DataMapPlot | 768bf2ebb7e9e9961e67a05d23d3f9cc1d38f0c3 |

Los repositorios ya están clonados en este equipo. En otra instalación crear `experiments/upstream`, clonar los repositorios en los nombres indicados y hacer checkout del commit correspondiente. Para reproducir los seleccionados en una carpeta vacía:

```powershell
git clone https://github.com/OpenKnowledgeMaps/Headstart.git experiments/upstream/headstart
git -C experiments/upstream/headstart checkout 167c9fa287d82da14a46aec0562faa51850e2396
git clone https://github.com/jpbascur/leiden-paper-map.git experiments/upstream/leiden-paper-map
git -C experiments/upstream/leiden-paper-map checkout 326dc331ce5ff82bd1653507eda68ca432fc7703
python experiments/fetch_vendor.py
python experiments/build_fixture.py
Push-Location experiments/upstream/headstart
Copy-Item config.example.js config.js
npm ci --ignore-scripts --no-audit --no-fund
node node_modules/webpack-cli/bin/cli.js serve --progress --mode development --env example=base --host 127.0.0.1 --no-open
```

Mantener el servidor Headstart en la primera consola. En otra consola, desde la raíz del proyecto:

```powershell
node experiments/evaluate.mjs
node experiments/evaluate.mjs --workspace-only
```

La prueba usa un servidor HTTP de solo rutas permitidas en 127.0.0.1, un perfil temporal de Edge, un puerto DevTools aleatorio y recursos locales de versiones exactas. No envía metadatos a servicios externos. Intercepta URL del CDN del visor Leiden y bootstrap/jquery de Headstart, sirviendo sus copias exactas instaladas. Bloquea el resto de peticiones externas. La prueba adaptada de Headstart sustituye el archivo JSON de la petición mediante CDP en memoria, sin modificar su plantilla o código upstream. Leiden recibe CSV a través de su propio campo Data URL. Las capturas están en `evidence/`. Detener el servidor Headstart con Ctrl+C al finalizar.

Para el prototipo propio no hace falta iniciar Headstart: con el vendor preparado, abrir [workspace/index.html](../docs/design/prototypes/workspace/index.html) directamente en Edge/Chrome, o ejecutar `node experiments/evaluate.mjs --workspace-only`. La apertura directa fue verificada.

## Avisos y versiones

- Headstart, [LICENSE MIT upstream](licenses/Headstart-MIT.txt), manifiesto 6.0.0 con campo ISC discrepante, lockfile v3 preservado en el clon. Dependencias observadas: React 18.3.1, D3 3.5.17, jQuery 3.7.1, Bootstrap 3.4.1, Leaflet 1.9.4, Webpack 5.113.0, webpack-dev-server 5.2.7. No se copia ni redistribuye su aplicación completa. Los activos y datos incluidos permanecen en su clon.
- Leiden Paper Map, [MIT de Juan Pablo Bascur](licenses/Leiden-Paper-Map-MIT.txt). El visor original y los datos de demostración se mantienen en el clon. Se reutiliza el patrón de cámara/lienzo y la API real de sus librerías, no sus datos institucionales.
- Deck.gl 8.9.36 (core y layers), [MIT de colaboradores vis.gl](licenses/deck-gl-MIT.txt).
- d3-dsv 3.0.1, [ISC](licenses/d3-dsv-ISC.txt). Las URLs y SHA-256 de estos archivos se fijan en `fetch_vendor.py`. La distribución completa de dependencias y activos upstream requiere inventario de licencias transitivas si se adopta el prototipo como base de producción.

Los otros tres candidatos solo se inspeccionaron, no se ejecutaron. Sus archivos fuente y licencias se conservan en los clones excluidos. No se incorporan a NEXO.

## PROMPT 002-C — Experiencia inmersiva

El [prototipo inmersivo](../docs/design/prototypes/immersive/index.html) reutiliza los archivos de deck.gl fijados y la fixture de workspace. No requiere una nueva ingesta o instalar dependencias. Reproducir la demostración de ruta y capturas con:

```powershell
node --test experiments/test-route.mjs
node experiments/evaluate.mjs --immersive-only
```

La auditoría de CHASKI-3D se conserva como clon aislado de inspección en upstream/chaski-3d, commit 48e9d4bf0eef07a45eb69a36389a6c2d86436a9f. No se copiaron sus archivos ni activos al prototipo. [Informe y capturas](../docs/research/PROMPT-002-C-INMERSIVO.md).

## Validación de Atlas 004

Con API y Vite iniciados según README raíz, ejecutar:

```powershell
node experiments/evaluate.mjs --leiden-only
node experiments/evaluate.mjs --atlas-only
node experiments/evaluate.mjs --product-only --product-004
```

Los resultados se guardan en runtime/leiden-004-evidence, runtime/atlas-evidence y runtime/product-evidence-004. Las dos últimas carpetas contienen metadatos reales autorizados para consulta local y se mantienen ignoradas. El modo de prueba sin WebGL utiliza un contexto de navegador aislado y devuelve la lista accesible.

## Explorador 004-B

```powershell
node --test experiments/test-explorer.mjs
.\.venv\Scripts\python.exe -m experiments.audit_classification
node experiments/evaluate.mjs --explorer-only
node experiments/evaluate.mjs --product-only --product-004b
node experiments/evaluate.mjs --atlas-only --legacy-004b
```

Se guarda evidencia del modo --explorer-only en runtime/explorer-004b-evidence. El modo --offline-api ejecuta las consultas originales de FastAPI con TestClient por stdio y sirve el build de producción a través de CDP. No requiere abrir puertos adicionales. La ejecución de navegador de esta sesión quedó bloqueada, según el informe 004-B.
