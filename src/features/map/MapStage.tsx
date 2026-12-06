// The country, lit up in data. deck.gl over bundled boundaries: no tile server, works offline and in demo mode.
import { AmbientLight, DirectionalLight, FlyToInterpolator, LightingEffect, MapView, WebMercatorViewport, type PickingInfo } from '@deck.gl/core';
import { PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { DeckGL } from '@deck.gl/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Country } from '../../../shared/types';
import type { GameState } from '../../game/state';
import { constituencyCells, loadMap, type MapCell, type MapCity, type MapData } from './data';
import { bbox, hash, rng, type Multi } from './geo';
import { currentLocalPolling } from '../elections/campaign';
import { hex, lensById, rampAt, type Marker, type RGB, type RegionReading } from './lenses';
import { useMapUi } from './store';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Part {
  id: string;
  polygon: [number, number][][];
}
const parts = (id: string, m: Multi): Part[] => m.map((p) => ({ id, polygon: p }));

const lighting = new LightingEffect({
  ambient: new AmbientLight({ color: [200, 210, 255], intensity: 0.85 }),
  key: new DirectionalLight({ color: [255, 236, 200], intensity: 1.6, direction: [-2, -4, -6] }),
  rim: new DirectionalLight({ color: [80, 120, 255], intensity: 0.6, direction: [3, 2, -2] }),
});

const ADDITIVE = { depthWriteEnabled: false, depthCompare: 'always', blend: true, blendColorOperation: 'add', blendColorSrcFactor: 'src-alpha', blendColorDstFactor: 'one', blendAlphaOperation: 'add', blendAlphaSrcFactor: 'one', blendAlphaDstFactor: 'one' } as const;

type View = { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number; transitionDuration?: number; transitionInterpolator?: FlyToInterpolator };

export interface MapStageProps {
  country: Country;
  seed: number;
  g?: GameState | null;
  /** ambient: a slowly turning backdrop with no interaction (title screen) */
  ambient?: boolean;
  /** pixels covered by panels on each side, so the country is framed in the visible part */
  inset?: { left: number; right: number; top: number; bottom: number };
}

export default function MapStage({ country, seed, g, ambient, inset = { left: 0, right: 0, top: 0, bottom: 0 } }: MapStageProps) {
  const [map, setMap] = useState<MapData | null>(null);
  const [cells, setCells] = useState<MapCell[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View | null>(null);
  const [time, setTime] = useState(0);
  const lens = useMapUi((s) => s.lens);
  const hover = useMapUi((s) => s.hover);
  const selected = useMapUi((s) => s.selected);
  const reframe = useMapUi((s) => s.reframe);
  const declared = useMapUi((s) => s.declared);
  const scene = useMapUi((s) => s.scene);
  const setHover = useMapUi((s) => s.setHover);
  const select = useMapUi((s) => s.select);

  useEffect(() => {
    let live = true;
    setMap(null);
    setCells(null);
    loadMap(country, seed).then((m) => {
      if (!live) return;
      setMap(m);
      // constituencies are cut after the first frame is up
      const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 60));
      idle(() => live && !ambient && setCells(constituencyCells(m, country, seed)));
    });
    return () => {
      live = false;
    };
  }, [country.id, country.name, seed, ambient]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 600 }));
    ro.observe(el);
    setSize({ w: el.clientWidth || 800, h: el.clientHeight || 600 });
    return () => ro.disconnect();
  }, []);

  const fit = (b: [number, number, number, number], extraZoom = 0, duration = 1400): View | null => {
    if (size.w < 50 || size.h < 50) return null;
    const pad = ambient ? { left: 30, right: 30, top: 40, bottom: 30 } : { left: inset.left + 50, right: inset.right + 90, top: inset.top + 100, bottom: inset.bottom + 70 };
    if (pad.left + pad.right > size.w - 80) pad.left = pad.right = 20;
    if (pad.top + pad.bottom > size.h - 80) pad.top = pad.bottom = 20;
    const vp = new WebMercatorViewport({ width: size.w, height: size.h });
    const f = vp.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad });
    return { longitude: f.longitude, latitude: f.latitude - (b[3] - b[1]) * 0.08, zoom: f.zoom + extraZoom - 0.05, pitch: ambient ? 52 : 44, bearing: ambient ? 0 : -8, transitionDuration: reduced() ? 0 : duration, transitionInterpolator: new FlyToInterpolator({ speed: 1.4 }) };
  };

  // frame the country on load, resize, panel changes and on request
  useEffect(() => {
    if (!map || (scene && view)) return;
    const v = fit(map.box, 0, view ? 1200 : 0);
    if (v) setView(v);
  }, [map, size.w, size.h, inset.left, inset.right, inset.top, inset.bottom, reframe]);

  // fly to a selected region
  useEffect(() => {
    if (!map || !selected) return;
    const r = map.regions.find((x) => x.id === selected);
    if (!r) return;
    const v = fit(bbox(r.multi), 0.2, 1600);
    if (v) setView({ ...v, pitch: 50, bearing: -14 });
  }, [selected]);

  // a scene opening: the camera dives into the capital while the scene fades in; closing pulls back out
  const hadScene = useRef(false);
  useEffect(() => {
    if (!map || ambient) return;
    if (scene) {
      hadScene.current = true;
      const cap = map.cities.find((c) => c.capital) ?? map.cities[0];
      const base = fit(map.box, 0, 0);
      if (!cap || !base) return;
      setView({ ...base, longitude: cap.lon, latitude: cap.lat, zoom: base.zoom + 3.2, pitch: 64, bearing: -20, transitionDuration: reduced() ? 0 : 1100, transitionInterpolator: new FlyToInterpolator({ speed: 2 }) });
    } else if (hadScene.current) {
      hadScene.current = false;
      const v = fit(map.box, 0, 1100);
      if (v) setView(v);
    }
  }, [scene, map]);

  // a clock for pulsing markers and the ambient turn; off with reduced motion
  const lensDef = lensById(lens);
  const markers: Marker[] = useMemo(() => (g && lensDef.markers ? lensDef.markers(g) : []), [g, lens]);
  const animate = !reduced() && (ambient || markers.length > 0 || !!declared);
  useEffect(() => {
    if (!animate) return;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      if (t - last > 40) {
        last = t;
        setTime(t / 1000);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate]);

  useEffect(() => {
    if (!ambient || !view || reduced()) return;
    const id = setInterval(() => setView((v) => (v ? { ...v, bearing: (v.bearing + 0.06) % 360, transitionDuration: 0 } : v)), 40);
    return () => clearInterval(id);
  }, [ambient, !!view]);

  const readings: Record<string, RegionReading> = useMemo(() => {
    if (!g) {
      if (!map) return {};
      // backdrop: population lights the regions up
      const max = Math.max(...country.regions.map((r) => r.pop));
      return Object.fromEntries(country.regions.map((r) => [r.id, { value: r.pop, norm: 0.15 + 0.85 * (r.pop / max), text: '', color: rampAt([hex('#16243e'), hex('#4a3a1c'), hex('#a8780a'), hex('#f5b700')], Math.sqrt(r.pop / max)) }]));
    }
    try {
      return lensDef.regions(g);
    } catch {
      return {};
    }
  }, [g, lens, map, country]);

  // local polls per seat for the vote lens
  const seatPolls = useMemo(() => {
    if (!g || lens !== 'vote' || !cells) return null;
    try {
      return currentLocalPolling(g);
    } catch {
      return null;
    }
  }, [g, lens, cells]);

  if (!map) return <div ref={box} className="mp-stage is-loading" aria-hidden />;

  const maxH = map.size * (ambient ? 0.05 : 0.06);
  const baseH = maxH * 0.035;
  const hoverId = hover?.regionId;
  const showCells = !!cells && (lens === 'vote' || !!declared);
  const elevOf = (id: string) => baseH + (readings[id]?.norm ?? 0.1) * maxH;
  const colorOf = (id: string): [number, number, number, number] => {
    const c = readings[id]?.color ?? [40, 60, 90];
    const lift = id === hoverId || id === selected ? 1.25 : 1;
    return [Math.min(255, c[0] * lift), Math.min(255, c[1] * lift), Math.min(255, c[2] * lift), showCells ? 60 : 235];
  };

  const regionParts = map.regions.flatMap((r) => parts(r.id, r.multi));
  const outlinePaths = map.outline.flatMap((p) => p.map((ring) => ({ path: ring })));
  const regionEdges = map.regions.flatMap((r) => r.multi.flatMap((p) => p.map((ring) => ({ id: r.id, path: ring }))));
  const pulse = (k: number) => 0.5 + 0.5 * Math.sin(time * 2.4 + k);

  // seat colours: declared winners on election night, otherwise who leads the local polls
  const cellColor = (c: MapCell): [number, number, number, number] => {
    if (declared) {
      const w = declared[c.id];
      if (!w) return [22, 30, 48, 200];
      const p = g?.parties.find((x) => x.id === w);
      return [...hex(p?.color ?? '#888888'), 245] as [number, number, number, number];
    }
    const shares = seatPolls?.[c.id];
    if (!shares) return [40, 50, 70, 200];
    const [pid, v] = Object.entries(shares).sort((a, b) => b[1] - a[1])[0];
    const col = hex(g?.parties.find((x) => x.id === pid)?.color ?? '#888888');
    const strength = Math.min(1, 0.45 + (v - 20) / 40);
    return [col[0] * strength, col[1] * strength, col[2] * strength, 240];
  };
  const cellElev = (c: MapCell) => {
    if (declared) return declared[c.id] ? baseH + maxH * 0.22 : baseH * 0.5;
    const shares = seatPolls?.[c.id];
    const top = shares ? Math.max(...Object.values(shares)) : 20;
    return baseH + maxH * Math.max(0.05, (top - 15) / 45) * 0.6;
  };

  const markerPos = (m: Marker): [number, number] => {
    const r = map.regions.find((x) => x.id === m.regionId);
    const town = m.place?.split(',')[0].trim().toLowerCase();
    const city = town ? map.cities.find((c) => c.name.toLowerCase() === town) : undefined;
    if (city) return [city.lon, city.lat];
    const base = r?.centre ?? [(map.box[0] + map.box[2]) / 2, (map.box[1] + map.box[3]) / 2];
    const j = rng(hash(m.id));
    const w = r ? Math.sqrt(r.area) * 0.35 : 0.3;
    return [base[0] + (j() - 0.5) * w, base[1] + (j() - 0.5) * w * 0.7];
  };

  const bigCities = map.cities.filter((c) => c.capital || c.pop > 0).slice(0, ambient ? 10 : 16);

  const layers = [
    // the country's glow on the sea
    new PathLayer({ id: 'glow-wide', data: outlinePaths, getPath: (d: any) => d.path, getColor: [245, 183, 0, 26], getWidth: 22, widthUnits: 'pixels', parameters: ADDITIVE as any }),
    new PathLayer({ id: 'glow-mid', data: outlinePaths, getPath: (d: any) => d.path, getColor: [245, 183, 0, 60], getWidth: 7, widthUnits: 'pixels', parameters: ADDITIVE as any }),
    new PolygonLayer<Part>({
      id: 'regions',
      data: regionParts,
      getPolygon: (d) => d.polygon,
      extruded: true,
      wireframe: false,
      getElevation: (d) => elevOf(d.id),
      getFillColor: (d) => colorOf(d.id),
      material: { ambient: 0.42, diffuse: 0.5, shininess: 24, specularColor: [70, 56, 34] },
      pickable: !ambient,
      updateTriggers: { getElevation: [readings, maxH], getFillColor: [readings, hoverId, selected, showCells] },
      transitions: reduced() ? undefined : { getElevation: { duration: 900, easing: (t: number) => 1 - (1 - t) ** 3 }, getFillColor: 600 },
    }),
    showCells &&
      new PolygonLayer<MapCell>({
        id: 'cells',
        data: cells!,
        getPolygon: (d) => d.multi[0],
        extruded: true,
        getElevation: (d) => cellElev(d),
        getFillColor: (d) => cellColor(d),
        getLineColor: [7, 11, 20, 255],
        lineWidthMinPixels: 1,
        wireframe: true,
        material: { ambient: 0.45, diffuse: 0.5, shininess: 20, specularColor: [50, 50, 60] },
        pickable: true,
        updateTriggers: { getElevation: [declared, seatPolls], getFillColor: [declared, seatPolls] },
        transitions: reduced() ? undefined : { getElevation: { duration: 700, easing: (t: number) => 1 - (1 - t) ** 3 }, getFillColor: 400 },
      }),
    new PathLayer({
      id: 'region-edges',
      data: regionEdges,
      getPath: (d: any) => d.path.map(([x, y]: [number, number]) => [x, y, elevOf(d.id) + 10]),
      getColor: (d: any) => (d.id === hoverId || d.id === selected ? [255, 214, 102, 255] : [255, 220, 150, showCells ? 40 : 90]),
      getWidth: (d: any) => (d.id === hoverId || d.id === selected ? 2.5 : 1),
      widthUnits: 'pixels',
      updateTriggers: { getPath: [readings, maxH], getColor: [hoverId, selected, showCells], getWidth: [hoverId, selected] },
      visible: !showCells,
    }),
    new PathLayer({ id: 'coast', data: outlinePaths, getPath: (d: any) => d.path, getColor: [255, 214, 120, 200], getWidth: 1.2, widthUnits: 'pixels' }),
    new PathLayer({ id: 'rivers', data: map.rivers, getPath: (d: any) => d, getColor: [70, 160, 230, ambient ? 60 : 110], getWidth: 1, widthUnits: 'pixels', visible: !showCells }),
    new ScatterplotLayer<MapCity>({
      id: 'city-halo',
      data: bigCities,
      getPosition: (d) => [d.lon, d.lat, maxH * 1.05],
      getRadius: (d) => (d.capital ? 14 : 9),
      radiusUnits: 'pixels',
      getFillColor: (d) => (d.capital ? [245, 183, 0, 70] : [180, 210, 255, 40]),
      parameters: ADDITIVE as any,
    }),
    new ScatterplotLayer<MapCity>({
      id: 'cities',
      data: bigCities,
      getPosition: (d) => [d.lon, d.lat, maxH * 1.05],
      getRadius: (d) => (d.capital ? 3.5 : 2.2),
      radiusUnits: 'pixels',
      getFillColor: (d) => (d.capital ? [255, 214, 102, 255] : [225, 235, 255, 230]),
    }),
    !ambient &&
      new TextLayer<MapCity>({
        id: 'city-names',
        data: bigCities.slice(0, 10),
        getPosition: (d) => [d.lon, d.lat, maxH * 1.05],
        getText: (d) => d.name.toUpperCase(),
        getSize: (d) => (d.capital ? 12 : 10),
        getColor: (d) => (d.capital ? [255, 224, 150, 255] : [200, 210, 230, 210]),
        getPixelOffset: [8, -8],
        getTextAnchor: 'start',
        fontFamily: 'IBM Plex Mono, monospace',
        fontWeight: 600,
        characterSet: 'auto',
        fontSettings: { sdf: true, fontSize: 48, buffer: 6 },
        outlineWidth: 4,
        outlineColor: [5, 9, 18, 255],
      }),
    markers.length > 0 &&
      new ScatterplotLayer<Marker>({
        id: 'marker-pulse',
        data: markers,
        getPosition: (d) => [...markerPos(d), maxH * 1.1] as [number, number, number],
        getRadius: (d) => (8 + d.size * 20) * (d.status === 'active' || d.kind === 'citizen' ? 0.7 + pulse(hash(d.id) % 7) * 0.8 : 1),
        radiusUnits: 'pixels',
        getFillColor: (d) => [...d.color, d.status === 'ended' ? 30 : 70] as [number, number, number, number],
        parameters: ADDITIVE as any,
        updateTriggers: { getRadius: time },
      }),
    markers.length > 0 &&
      new ScatterplotLayer<Marker>({
        id: 'markers',
        data: markers,
        getPosition: (d) => [...markerPos(d), maxH * 1.1] as [number, number, number],
        getRadius: (d) => 4 + d.size * 4,
        radiusUnits: 'pixels',
        getFillColor: (d) => [...d.color, 255] as [number, number, number, number],
        getLineColor: [5, 9, 18, 255],
        lineWidthMinPixels: 1.5,
        stroked: true,
        pickable: true,
      }),
  ].filter(Boolean);

  const onHover = (info: PickingInfo) => {
    const o = info.object as any;
    if (!o) {
      if (hover) setHover(null);
      return;
    }
    if (info.layer?.id === 'markers') setHover({ markerId: o.id, regionId: o.regionId, x: info.x, y: info.y });
    else if (info.layer?.id === 'cells') setHover({ cellId: o.id, cellName: o.name, regionId: o.regionId, x: info.x, y: info.y });
    else setHover({ regionId: o.id, x: info.x, y: info.y });
  };

  return (
    <div ref={box} className={`mp-stage ${ambient ? 'is-ambient' : ''}`} onMouseLeave={() => setHover(null)}>
      {view && (
        <DeckGL
          views={new MapView({ repeat: false })}
          viewState={view as any}
          onViewStateChange={({ viewState }) => setView(viewState as View)}
          controller={ambient ? false : { dragRotate: true, touchRotate: true, scrollZoom: { smooth: true, speed: 0.02 }, doubleClickZoom: false, keyboard: false, inertia: 300 }}
          layers={layers as any}
          effects={[lighting]}
          useDevicePixels={Math.min(2, window.devicePixelRatio || 1)}
          onHover={ambient ? undefined : onHover}
          onClick={ambient ? undefined : (info) => {
            const o = info.object as any;
            if (!o) return select(null);
            const id = info.layer?.id === 'regions' ? o.id : o.regionId;
            select(selected === id ? null : id);
          }}
          getCursor={({ isHovering, isDragging }) => (isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab')}
        />
      )}
    </div>
  );
}

export type { RGB };
