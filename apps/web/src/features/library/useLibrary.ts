import { useEffect, useState } from 'react';
import { isSavedRoute, savedRouteKey, type SavedRoute } from '../routes/model';
export interface Collection {
  id: string;
  name: string;
  researchIds: string[];
}
interface LibraryData {
  saved: string[];
  collections: Collection[];
  routes: SavedRoute[];
}
const KEY = 'nexo-ciencia-library-v1';
const empty: LibraryData = { saved: [], collections: [], routes: [] };
function read(): LibraryData {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!value || !Array.isArray(value.saved) || !Array.isArray(value.collections)) return empty;
    const saved = [...new Set<string>(value.saved.filter((id: unknown) => typeof id === 'string'))];
    const collections = value.collections
      .filter(
        (c: Collection) =>
          typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.researchIds),
      )
      .map((c: Collection) => ({
        ...c,
        researchIds: [...new Set(c.researchIds.filter((id) => saved.includes(id)))],
      }));
    const stored: SavedRoute[] = Array.isArray(value.routes) ? value.routes.filter(isSavedRoute) : [];
    const routes = [...new Map(stored.map((route) => [savedRouteKey(route), route])).values()];
    return { saved, collections, routes };
  } catch {
    return empty;
  }
}
export function useLibrary() {
  const [data, setData] = useState<LibraryData>(read);
  const [error, setError] = useState('');
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      setError('');
    } catch {
      setError('El navegador no permitió guardar los cambios localmente.');
    }
  }, [data]);
  return {
    ...data,
    error,
    isSaved: (id: string) => data.saved.includes(id),
    toggle: (id: string) =>
      setData((value) =>
        value.saved.includes(id)
          ? {
              ...value,
              saved: value.saved.filter((item) => item !== id),
              collections: value.collections.map((c) => ({
                ...c,
                researchIds: c.researchIds.filter((item) => item !== id),
              })),
            }
          : { ...value, saved: [...value.saved, id] },
      ),
    saveRoute: (route: SavedRoute) =>
      setData((value) => ({
        ...value,
        routes: [...value.routes.filter((item) => savedRouteKey(item) !== savedRouteKey(route)), route],
      })),
    removeRoute: (key: string) =>
      setData((value) => ({
        ...value,
        routes: value.routes.filter((route) => savedRouteKey(route) !== key),
      })),
    create: (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setData((value) => ({
        ...value,
        collections: [...value.collections, { id: crypto.randomUUID(), name: trimmed, researchIds: [] }],
      }));
    },
    rename: (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setData((value) => ({
        ...value,
        collections: value.collections.map((c) => (c.id === id ? { ...c, name: trimmed } : c)),
      }));
    },
    removeCollection: (id: string) =>
      setData((value) => ({ ...value, collections: value.collections.filter((c) => c.id !== id) })),
    assign: (collectionId: string, researchId: string) =>
      setData((value) => ({
        ...value,
        saved: value.saved.includes(researchId) ? value.saved : [...value.saved, researchId],
        collections: value.collections.map((c) =>
          c.id === collectionId
            ? {
                ...c,
                researchIds: c.researchIds.includes(researchId)
                  ? c.researchIds.filter((id) => id !== researchId)
                  : [...c.researchIds, researchId],
              }
            : c,
        ),
      })),
  };
}
export type Library = ReturnType<typeof useLibrary>;
