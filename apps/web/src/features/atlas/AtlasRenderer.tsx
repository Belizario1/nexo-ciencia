import { useEffect, useRef, useState } from 'react';
import { Deck, OrthographicView, OrbitView, LinearInterpolator, COORDINATE_SYSTEM } from '@deck.gl/core';
import { ScatterplotLayer, LineLayer, TextLayer, PolygonLayer } from '@deck.gl/layers';
import type { AtlasData, AtlasNode, AtlasEdge, AtlasGroup } from './model';
import { colors, shortTitle } from './model';

interface Camera {
  target: [number, number, number];
  zoom: number;
  rotationX: number;
  rotationOrbit: number;
  transitionDuration?: number;
}
interface Props {
  data: AtlasData;
  selected?: AtlasNode;
  visibleIds: Set<string>;
  related: AtlasEdge[];
  mode: '2d' | '3d';
  cameraAction: { kind: 'fit' | 'in' | 'out' | 'focus' | 'rotate'; serial: number };
  onSelect: (id: string) => void;
  onUnavailable: () => void;
}

export function AtlasRenderer({
  data,
  selected,
  visibleIds,
  related,
  mode,
  cameraAction,
  onSelect,
  onUnavailable,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<Deck | null>(null);
  const [camera, setCamera] = useState<Camera>({
    target: [0, 0, 0],
    zoom: 0,
    rotationX: 35,
    rotationOrbit: 0,
  });
  const [dimensions, setDimensions] = useState({ width: 900, height: 540 });
  const fit = Math.log2(Math.min(dimensions.width / 1030, dimensions.height / 700));
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  useEffect(() => {
    if (!host.current) return;
    const element = host.current;
    const observer = new ResizeObserver(([r]) =>
      setDimensions({ width: r.contentRect.width, height: r.contentRect.height }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!host.current) return;
    try {
      const deck = new Deck({
        parent: host.current,
        width: '100%',
        height: '100%',
        controller: true,
        views: new OrthographicView({ flipY: false }),
        initialViewState: { target: [0, 0, 0], zoom: -0.3 },
        onViewStateChange: ({ viewState, interactionState }) => {
          // Deck renders the intermediate frames while React retains the requested endpoint.
          if (interactionState?.inTransition) return;
          setCamera((previous) => ({ ...previous, ...viewState, transitionDuration: 0 }) as Camera);
        },
        onError: () => onUnavailable(),
        getCursor: ({ isDragging, isHovering }) =>
          isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab',
        onClick: (info) => {
          if (info.object?.research?.id) selectRef.current(info.object.research.id);
        },
      });
      instance.current = deck;
      return () => {
        deck.finalize();
        instance.current = null;
      };
    } catch {
      onUnavailable();
    }
  }, []);
  useEffect(() => {
    setCamera((previous) => ({
      ...previous,
      target: selected
        ? [selected.position[0], selected.position[1], mode === '3d' ? selected.position[2] : 0]
        : [0, 0, 0],
      zoom: selected ? fit + 0.85 : fit,
      rotationX: 35,
      rotationOrbit: 0,
      transitionDuration: 0,
    }));
  }, [mode, fit]);
  useEffect(() => {
    setCamera((previous) => {
      if (cameraAction.kind === 'rotate')
        return { ...previous, rotationOrbit: previous.rotationOrbit + 30, transitionDuration: 0 };
      if (cameraAction.kind === 'in')
        return { ...previous, zoom: Math.min(3, previous.zoom + 0.5), transitionDuration: 0 };
      if (cameraAction.kind === 'out')
        return { ...previous, zoom: Math.max(-4, previous.zoom - 0.5), transitionDuration: 0 };
      if (cameraAction.kind === 'focus' && selected)
        return {
          ...previous,
          target: [selected.position[0], selected.position[1], mode === '3d' ? selected.position[2] : 0],
          zoom: Math.max(fit + 0.6, previous.zoom),
          transitionDuration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320,
        };
      return {
        ...previous,
        target: [0, 0, 0],
        zoom: fit,
        rotationX: 35,
        rotationOrbit: 0,
        transitionDuration: 0,
      };
    });
  }, [cameraAction.serial]);
  useEffect(() => {
    const deck = instance.current;
    if (!deck) return;
    const position = (n: AtlasNode): [number, number, number] => [
      n.position[0],
      n.position[1],
      mode === '3d' ? n.position[2] : 0,
    ];
    const nodes = new Map(data.nodes.map((n) => [n.research.id, n]));
    const active = new Set(
      selected
        ? [
            selected.research.id,
            ...related.map((e) => (e.source === selected.research.id ? e.target : e.source)),
          ]
        : [],
    );
    const records = data.nodes.filter((n) => visibleIds.has(n.research.id) || active.has(n.research.id));
    const close = camera.zoom > fit + 0.65;
    const groups = data.groups.filter((g) => records.some((n) => n.group === g.id));
    const labels: Record<string, string> = {
      software: 'Software',
      ia: 'IA',
      datos: 'Datos',
      seguridad: 'Seguridad',
      redes: 'Redes',
      iot: 'IoT',
      other: 'Sin clasificar',
    };
    const layers = [
      new PolygonLayer<AtlasGroup>({
        id: 'regions',
        data: groups,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        pickable: false,
        stroked: true,
        lineWidthUnits: 'pixels',
        getLineWidth: 1,
        getPolygon: (g) => {
          const [x, y, w, h] = g.region;
          const r = Math.min(w, h, 24) * 0.35;
          return [
            [x + r, y, 0],
            [x + w - r, y, 0],
            [x + w, y + r, 0],
            [x + w, y + h - r, 0],
            [x + w - r, y + h, 0],
            [x + r, y + h, 0],
            [x, y + h - r, 0],
            [x, y + r, 0],
          ];
        },
        getFillColor: (g) => [...colors[g.id], selected && g.id !== selected.group ? 8 : 18],
        getLineColor: (g) => [...colors[g.id], selected && g.id !== selected.group ? 28 : 75],
      }),
      new LineLayer<AtlasNode>({
        id: 'height-guides',
        data: mode === '3d' ? records : [],
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        getSourcePosition: (n) => [n.position[0], n.position[1], 0],
        getTargetPosition: position,
        getColor: [74, 88, 117, 65],
        getWidth: 1,
        widthUnits: 'pixels',
      }),
      new LineLayer<AtlasEdge>({
        id: 'connections',
        data: related,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        getSourcePosition: (e) => position(nodes.get(e.source)!),
        getTargetPosition: (e) => position(nodes.get(e.target)!),
        getColor: [85, 104, 153, 180],
        getWidth: (e) => 1 + e.weight * 4,
        widthUnits: 'pixels',
      }),
      new ScatterplotLayer<AtlasNode>({
        id: 'research',
        data: records,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        pickable: true,
        autoHighlight: true,
        billboard: mode === '3d',
        parameters: { depthTest: false },
        radiusUnits: 'pixels',
        getPosition: position,
        getRadius: (n) =>
          n.research.id === selected?.research.id
            ? 10
            : active.has(n.research.id)
              ? 7
              : close
                ? 5
                : 3.5 + Math.min(3, n.degree * 0.24),
        getFillColor: (n) => [...colors[n.group], selected && !active.has(n.research.id) ? 75 : 235],
        stroked: true,
        getLineColor: [255, 255, 255, 255],
        lineWidthUnits: 'pixels',
        getLineWidth: 1.4,
      }),
      new TextLayer<AtlasGroup>({
        id: 'areas',
        data: close || selected ? [] : groups.filter((g) => dimensions.width > 600 || g.count >= 10),
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        getPosition: (g) => [g.region[0] + 12, g.region[1] + g.region[3] - 12, mode === '3d' ? 3 : 0],
        getText: (g) => labels[g.id] + ' · ' + g.count,
        getSize: 12,
        getTextAnchor: 'start',
        getAlignmentBaseline: 'top',
        characterSet: 'auto',
        parameters: { depthTest: false },
        getColor: [28, 42, 72, 255],
        background: true,
        getBackgroundColor: [250, 249, 246, 235],
        backgroundPadding: [7, 4],
        fontFamily: 'Arial',
        fontWeight: 700,
      }),
      new TextLayer<AtlasNode>({
        id: 'titles',
        data:
          close || selected
            ? records
                .filter((n) =>
                  dimensions.width < 600 && selected
                    ? n.research.id === selected.research.id
                    : active.has(n.research.id) || (!selected && n.degree >= 5),
                )
                .slice(0, selected ? 6 : dimensions.width < 600 ? 8 : 28)
            : [],
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        getPosition: position,
        getText: (n) => shortTitle(n.research.title),
        getSize: 11,
        characterSet: 'auto',
        parameters: { depthTest: false },
        getColor: [27, 39, 64, 255],
        getPixelOffset: [0, -13],
        background: true,
        getBackgroundColor: [255, 255, 255, 220],
        backgroundPadding: [3, 2],
        fontFamily: 'Arial',
      }),
    ];
    deck.setProps({
      controller: { dragMode: mode === '3d' ? 'rotate' : 'pan' },
      views: mode === '3d' ? new OrbitView({ orbitAxis: 'Z' }) : new OrthographicView({ flipY: false }),
      viewState: {
        ...camera,
        minZoom: -4,
        maxZoom: 3,
        transitionDuration: camera.transitionDuration ?? 0,
        transitionInterpolator: new LinearInterpolator(['target', 'zoom']),
      },
      layers,
    });
  }, [data, selected, visibleIds, related, mode, camera, fit, cameraAction.kind]);
  return (
    <div
      className="atlas-renderer"
      ref={host}
      data-zoom={camera.zoom}
      data-rotation={camera.rotationOrbit}
      data-target={camera.target.join(',')}
      aria-label="Mapa interactivo de investigaciones. Utiliza la lista para navegar mediante teclado."
    />
  );
}
