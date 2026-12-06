// The country as a flat data map. deck.gl over bundled boundaries: no tile server, works offline and in demo mode.
import { FlyToInterpolator, MapView, WebMercatorViewport, type PickingInfo } from '@deck.gl/core';
import { PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { DeckGL } from '@deck.gl/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Country } from '../../../shared/types';
import type { GameState } from '../../game/state';
import { constituencyCells, loadMap, type MapCell, type MapCity, type MapData } from './data';
import { bbox, hash, rng, type Multi } from './geo';
import { currentLocalPolling } from '../elections/campaign';
import { hex, landGrey, lensById, rampAt, type Marker, type RGB, type RegionReading } from './lenses';
import { useStore } from '../../game/store';
import { useMapUi } from './store';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Part {
  id: string;
  polygon: [number, number][][];
}
const parts = (id: string, m: Multi): Part[] => m.map((p) => ({ id, polygon: p }));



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
  const lens = useMapUi((s) => s.lens);
  const hover = useMapUi((s) => s.hover);
  const selected = useMapUi((s) => s.selected);
  const reframe = useMapUi((s) => s.reframe);
  const declared = useMapUi((s) => s.declared);
  const scene = useMapUi((s) => s.scene);
  const setHover = useMapUi((s) => s.setHover);
  const theme = useStore((s) => s.theme);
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
    return { longitude: f.longitude, latitude: f.latitude - (b[3] - b[1]) * 0.08, zoom: f.zoom + extraZoom - 0.05, pitch: ambient ? 28 : 18, bearing: 0, transitionDuration: reduced() ? 0 : duration, transitionInterpolator: new FlyToInterpolator({ speed: 1.4 }) };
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
    if (v) setView({ ...v, pitch: 24, bearing: 0 });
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
      setView({ ...base, longitude: cap.lon, latitude: cap.lat, zoom: base.zoom + 3.2, pitch: 40, bearing: 0, transitionDuration: reduced() ? 0 : 1100, transitionInterpolator: new FlyToInterpolator({ speed: 2 }) });
    } else if (hadScene.current) {
      hadScene.current = false;
      const v = fit(map.box, 0, 1100);
      if (v) setView(v);
    }
  }, [scene, map]);

  // markers for the lens, if it has any
  const lensDef = lensById(lens);
  const markers: Marker[] = useMemo(() => (g && lensDef.markers ? lensDef.markers(g) : []), [g, lens]);

  useEffect(() => {
    if (!ambient || !view || reduced()) return;
    const id = setInterval(() => setView((v) => (v ? { ...v, bearing: (v.bearing + 0.02) % 360, transitionDuration: 0 } : v)), 40);
    return () => clearInterval(id);
  }, [ambient, !!view]);

  const readings: Record<string, RegionReading> = useMemo(() => {
    if (!g) {
      if (!map) return {};
      // backdrop: population lights the regions up
      const max = Math.max(...country.regions.map((r) => r.pop));
      return Object.fromEntries(country.regions.map((r) => [r.id, { value: r.pop, norm: 0.15 + 0.85 * (r.pop / max), text: '', color: rampAt([landGrey(), hex(theme === 'light' ? '#9a9890' : '#6a6e78')], Math.sqrt(r.pop / max)) }]));
    }
    try {
      return lensDef.regions(g);
    } catch {
      return {};
    }
  }, [g, lens, map, country, theme]);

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

  // flat by default; only the protests lens (a count) and declared seats on election night are raised, and gently
  const dark = theme !== 'light';
  const raised = !ambient && (lens === 'protests' || !!declared);
  const maxH = raised ? map.size * 0.018 : 0;
  const hoverId = hover?.regionId;
  const showCells = !!cells && (lens === 'vote' || !!declared);
  const land = landGrey();
  const elevOf = (id: string) => (raised && !declared ? (readings[id]?.norm ?? 0) * maxH : 0);
  const colorOf = (id: string): [number, number, number, number] => {
    const c = readings[id]?.color ?? land;
    return [c[0], c[1], c[2], showCells ? 50 : 255];
  };

  const regionParts = map.regions.flatMap((r) => parts(r.id, r.multi));
  const outlinePaths = map.outline.flatMap((p) => p.map((ring) => ({ path: ring })));
  const regionEdges = map.regions.flatMap((r) => r.multi.flatMap((p) => p.map((ring) => ({ id: r.id, path: ring }))));
  const edge: [number, number, number, number] = dark ? [16, 17, 20, 220] : [250, 250, 247, 230];
  const ink: [number, number, number, number] = dark ? [236, 236, 238, 255] : [23, 24, 26, 255];

  // seat colours: declared winners on election night, otherwise who leads the local polls
  const cellColor = (c: MapCell): [number, number, number, number] => {
    if (declared) {
      const w = declared[c.id];
      if (!w) return [...land, 255] as [number, number, number, number];
      const p = g?.parties.find((x) => x.id === w);
      return [...hex(p?.color ?? '#888888'), 255] as [number, number, number, number];
    }
    const shares = seatPolls?.[c.id];
    if (!shares) return [...land, 255] as [number, number, number, number];
    const [pid, v] = Object.entries(shares).sort((a, b) => b[1] - a[1])[0];
    const col = hex(g?.parties.find((x) => x.id === pid)?.color ?? '#888888');
    // closer races fade towards the land grey
    const t = Math.max(0.35, Math.min(1, 0.35 + (v - 20) / 30));
    return [land[0] + (col[0] - land[0]) * t, land[1] + (col[1] - land[1]) * t, land[2] + (col[2] - land[2]) * t, 255];
  };
  const cellElev = (c: MapCell) => (declared && declared[c.id] ? maxH * 0.6 : 0);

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

  const bigCities = map.cities.filter((c) => c.capital || c.pop > 0).slice(0, 6);
  const top = maxH * 1.05;

  const layers = [
    new PolygonLayer<Part>({
      id: 'regions',
      data: regionParts,
      getPolygon: (d) => d.polygon,
      extruded: raised && !declared,
      getElevation: (d) => elevOf(d.id),
      getFillColor: (d) => colorOf(d.id),
      material: false,
      pickable: !ambient,
      updateTriggers: { getElevation: [readings, maxH], getFillColor: [readings, showCells, theme] },
      transitions: reduced() ? undefined : { getElevation: { duration: 700, easing: (t: number) => 1 - (1 - t) ** 3 }, getFillColor: 500 },
    }),
    showCells &&
      new PolygonLayer<MapCell>({
        id: 'cells',
        data: cells!,
        getPolygon: (d) => d.multi[0],
        extruded: !!declared && raised,
        getElevation: (d) => cellElev(d),
        getFillColor: (d) => cellColor(d),
        getLineColor: edge,
        stroked: true,
        lineWidthMinPixels: 0.5,
        material: false,
        pickable: true,
        updateTriggers: { getElevation: [declared, seatPolls], getFillColor: [declared, seatPolls, theme], getLineColor: theme },
        transitions: reduced() ? undefined : { getElevation: { duration: 600, easing: (t: number) => 1 - (1 - t) ** 3 }, getFillColor: 400 },
      }),
    new PathLayer({
      id: 'region-edges',
      data: regionEdges,
      getPath: (d: any) => d.path.map(([x, y]: [number, number]) => [x, y, elevOf(d.id) + 5]),
      getColor: (d: any) => (d.id === hoverId || d.id === selected ? ink : edge),
      getWidth: (d: any) => (d.id === hoverId || d.id === selected ? 2 : 1),
      widthUnits: 'pixels',
      updateTriggers: { getPath: [readings, maxH], getColor: [hoverId, selected, theme], getWidth: [hoverId, selected] },
      visible: !showCells || !!hoverId || !!selected,
    }),
    new PathLayer({ id: 'coast', data: outlinePaths, getPath: (d: any) => d.path, getColor: dark ? [120, 124, 132, 200] : [150, 148, 140, 220], getWidth: 1, widthUnits: 'pixels', updateTriggers: { getColor: theme } }),
    new ScatterplotLayer<MapCity>({
      id: 'cities',
      data: bigCities,
      getPosition: (d) => [d.lon, d.lat, top],
      getRadius: (d) => (d.capital ? 3.5 : 2.5),
      radiusUnits: 'pixels',
      getFillColor: ink,
      getLineColor: edge,
      stroked: true,
      lineWidthMinPixels: 1,
      updateTriggers: { getFillColor: theme, getLineColor: theme },
    }),
    !ambient &&
      new TextLayer<MapCity>({
        id: 'city-names',
        data: bigCities,
        getPosition: (d) => [d.lon, d.lat, top],
        getText: (d) => d.name,
        getSize: (d) => (d.capital ? 14 : 13),
        getColor: ink,
        getPixelOffset: [8, -2],
        getTextAnchor: 'start',
        getAlignmentBaseline: 'center',
        fontFamily: 'Public Sans, system-ui, sans-serif',
        fontWeight: 600,
        characterSet: 'auto',
        fontSettings: { sdf: true, fontSize: 48, buffer: 6 },
        outlineWidth: 5,
        outlineColor: dark ? [16, 17, 20, 255] : [250, 250, 247, 255],
        updateTriggers: { getColor: theme },
      }),
    markers.length > 0 &&
      new ScatterplotLayer<Marker>({
        id: 'markers',
        data: markers,
        getPosition: (d) => [...markerPos(d), top + 10] as [number, number, number],
        getRadius: (d) => 5 + d.size * 5,
        radiusUnits: 'pixels',
        getFillColor: (d) => [...d.color, d.status === 'ended' ? 140 : 255] as [number, number, number, number],
        getLineColor: edge,
        lineWidthMinPixels: 1.5,
        stroked: true,
        pickable: true,
        updateTriggers: { getLineColor: theme },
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
