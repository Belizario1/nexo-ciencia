const photos = import.meta.glob<string>('../../assets/photographs/*.webp', {
  eager: true, query: '?url', import: 'default',
});
export const pictures: Record<string, string> = {};
export const thumbnails: Record<string, string> = {};
for (const [path, url] of Object.entries(photos)) {
  const filename = path.split('/').at(-1)!.replace('.webp', '');
  if (filename.endsWith('-480')) thumbnails[filename.slice(0, -4)] = url;
  else pictures[filename] = url;
}
export const labels: Record<string, string> = {
  ia: 'Inteligencia artificial',
  software: 'Software',
  datos: 'Ciencia de datos',
  redes: 'Redes',
  seguridad: 'Ciberseguridad',
  iot: 'IoT',
  salud: 'Salud y bienestar',
  agro: 'Agricultura y biodiversidad',
  ambiente: 'Ambiente y territorio',
  educacion: 'Educación y aprendizaje',
  sociedad: 'Sociedad y cultura',
  economia: 'Economía y gestión',
  derecho: 'Derecho y justicia',
  infraestructura: 'Infraestructura y energía',
  other: 'Sin clasificar',
};

