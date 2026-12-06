// The globe scene for the World and Diplomacy tabs: a code-drawn orthographic globe lit at night, with the home
// country in the player's party colour, trade partners joined by arcs, and the league-table countries as pins.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { clamp } from '../../../engine/rng';
import { LEAGUE_KEYS, LEAGUE_RULES, isHistorical, leagueRows, ordinal, sortedFor, type LeagueKey } from '../../economy/compare';
import { go } from '../../../game/store';
import { playerParty } from '../../../game/selectors';
import { openIssues } from '../../world/diplomacy';
import type { DiplomacyIssue } from '../../world/types';
import { Button } from '../../../ui/kit';
import { SceneDefs, SceneTitle, useCalm } from '../kit';
import type { SceneProps } from '../registry';
import { useSceneUi } from '../store';
import { PARTNER_AT, arcVectors, baseId, HOME, homeAt, project, relColor, rotate, shortAngle, toVec, type LatLon, type View } from './geo';
import './globe.css';

type LandData = [string, number[][]][];
interface Ring {
  iso: string;
  vecs: Float32Array;
}

interface Pin {
  id: string;
  kind: 'home' | 'partner' | 'league';
  lat: number;
  lon: number;
  label: string;
  color: string;
  size: number;
  rel?: number;
  share?: number;
  member?: boolean;
  leader?: string;
  note?: string;
  issues: DiplomacyIssue[];
  lines: string[];
  iso?: string;
  rank?: number;
  of?: number;
  value?: string;
}

interface Arc {
  id: string;
  vecs: [number, number, number][];
  width: number;
  rel: number;
}

const relWord = (r: number) => (r >= 50 ? 'Close' : r >= 20 ? 'Warm' : r > -20 ? 'Neutral' : r > -50 ? 'Cool' : 'Hostile');
const signed = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n)}`;

const STARS = (() => {
  let a = 12345;
  const r = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: 170 }, () => ({ x: r(), y: r(), s: 0.4 + r() * 1.2, p: r() * 6.28 }));
})();

function safeIssues(g: SceneProps['g']): DiplomacyIssue[] {
  try {
    return openIssues(g);
  } catch {
    return [];
  }
}

function buildPins(g: SceneProps['g'], mode: 'trade' | 'league', measure: LeagueKey, partyColor: string) {
  const home = homeAt(g.country, g.seed);
  const issues = safeIssues(g);
  const pins: Pin[] = [];
  const arcs: Arc[] = [];
  const hist = isHistorical(g.country);
  const rows = leagueRows(g, hist ? 'then' : 'now');
  const order = sortedFor(rows, measure);
  const rule = LEAGUE_RULES[measure];
  const fmt = (v: number) => `${v.toFixed(rule.decimals)}${rule.unit === '%' ? '%' : ''}`;
  const you = order.findIndex((r) => r.you) + 1;

  pins.push({
    id: 'home',
    kind: 'home',
    lat: home.lat,
    lon: home.lon,
    label: home.fictional ? `${g.country.name} (fictional)` : g.country.name,
    color: partyColor,
    size: 15,
    issues: [],
    lines: [home.fictional ? 'An invented country, placed at sea' : 'Your country', `${LEAGUE_RULES[measure].label}: ${ordinal(you)} of ${order.length}`],
    iso: home.iso,
    rank: you,
    of: order.length,
    value: fmt(rows.find((r) => r.you)?.value[measure] ?? 0),
  });

  if (mode === 'trade') {
    for (const p of g.partners) {
      const at = PARTNER_AT[p.id];
      if (!at) continue;
      const mine = issues.filter((i) => i.partnerId === p.id);
      const leader = p.leaderId ? g.characters.find((c) => c.id === p.leaderId)?.name : undefined;
      pins.push({
        id: p.id,
        kind: 'partner',
        lat: at.lat,
        lon: at.lon,
        label: p.name,
        color: relColor(p.relationship),
        size: 8 + Math.min(10, p.tradeShare * 0.28),
        rel: p.relationship,
        share: p.tradeShare,
        member: p.member,
        leader,
        note: p.issue,
        issues: mine,
        lines: [`${relWord(p.relationship)} (${signed(p.relationship)})`, `${p.tradeShare}% of trade`, ...(leader ? [`Leader: ${leader}`] : []), ...mine.map((i) => `Open: ${i.title}`)],
        iso: at.iso,
      });
      arcs.push({ id: p.id, vecs: arcVectors(home, at, 48, 0.22), width: 1 + Math.min(5, p.tradeShare * 0.1), rel: p.relationship });
    }
  } else {
    order.forEach((r, i) => {
      if (r.you) return;
      const at = HOME[baseId(r.id)];
      if (!at) return;
      const good = 1 - i / Math.max(1, order.length - 1);
      pins.push({
        id: `lg-${r.id}`,
        kind: 'league',
        lat: at.lat,
        lon: at.lon,
        label: `${r.name} #${i + 1}`,
        color: relColor(good * 160 - 80),
        size: 8,
        issues: [],
        lines: [`${rule.label}: ${fmt(r.value[measure])}`, `${ordinal(i + 1)} of ${order.length}${r.year ? ` · data ${r.year}` : ''}`],
        iso: at.iso,
        rank: i + 1,
        of: order.length,
        value: fmt(r.value[measure]),
      });
    });
  }
  return { pins, arcs, home };
}

export function GlobeScene({ g, screenId, narrow }: SceneProps) {
  const calm = useCalm();
  const [mode, setMode] = useState<'trade' | 'league'>(screenId === 'world' ? 'league' : 'trade');
  const [measure, setMeasure] = useState<LeagueKey>('gdp_growth');
  const [selId, setSelId] = useState<string | null>(null);
  const partyColor = playerParty(g).color;
  useEffect(() => {
    setMode(screenId === 'world' ? 'league' : 'trade');
    setSelId(null);
  }, [screenId]);

  const { pins, arcs, home } = buildPins(g, mode, measure, partyColor);
  const sel = pins.find((p) => p.id === selId && p.kind !== 'home') ?? null;

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mk = useRef<Record<string, HTMLButtonElement | null>>({});
  const live = useRef({ pins, arcs, home, sel: sel?.id ?? null, hover: null as string | null, calm, narrow, color: partyColor });
  live.current = { ...live.current, pins, arcs, home, sel: sel?.id ?? null, calm, narrow, color: partyColor };
  const land = useRef<Ring[]>([]);
  const view = useRef<View & { tLon: number; tLat: number; idle: number; drag: boolean }>({ lon: home.lon + 75, lat: 10, tLon: home.lon, tLat: clamp(home.lat * 0.55, -35, 55), idle: 0, drag: false });
  const kick = useRef<() => void>(() => {});

  // Land outlines load on demand; the file is small but only the globe needs it.
  useEffect(() => {
    let dead = false;
    void import('./land.json').then((m) => {
      if (dead) return;
      const data = (m.default ?? m) as unknown as LandData;
      land.current = data.flatMap(([iso, rings]) =>
        rings.map((flat) => {
          const vecs = new Float32Array((flat.length / 2) * 3);
          for (let i = 0; i < flat.length / 2; i++) {
            const v = toVec(flat[i * 2 + 1] / 10, flat[i * 2] / 10);
            vecs.set(v, i * 3);
          }
          return { iso, vecs };
        }),
      );
      kick.current();
    });
    return () => {
      dead = true;
    };
  }, []);

  // Recentre when the home country changes or a pin is picked.
  useEffect(() => {
    const v = view.current;
    const target: LatLon = sel ?? home;
    v.tLon = target.lon;
    v.tLat = clamp(target.lat * 0.55, -40, 60);
    v.idle = performance.now();
    if (calm) {
      v.lon = v.tLon;
      v.lat = v.tLat;
    }
    kick.current();
  }, [sel?.id, home.lon, home.lat, calm]);

  useEffect(() => {
    const cv = canvas.current;
    const box = stage.current;
    if (!cv || !box) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    const t0 = last;

    const resize = () => {
      const r = box.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      kick.current();
    };

    const draw = (now: number) => {
      const L = live.current;
      const v = view.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000;

      if (!L.calm && !v.drag) {
        const k = 1 - Math.exp(-dt * 2.2);
        v.lon += shortAngle(v.lon, v.tLon) * k;
        v.lat += (v.tLat - v.lat) * k;
      }
      const idle = !L.calm && !v.drag && now - v.idle > 3500 && !L.hover && !L.sel;
      const sway = idle ? Math.sin(t * 0.18) * 14 : 0;
      const vw: View = { lon: v.lon + sway, lat: v.lat };

      const R = Math.min(w, h) * (L.narrow ? 0.42 : 0.4);
      const cx = w / 2;
      const cy = h / 2 + (L.narrow ? 0 : h * 0.02);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      for (const s of STARS) {
        const a = L.calm ? 0.55 : 0.35 + 0.35 * Math.sin(t * 1.3 + s.p);
        ctx.fillStyle = `rgba(210,225,255,${a})`;
        ctx.fillRect(((s.x * w - v.lon * 0.4) % w + w) % w, s.y * h, s.s, s.s);
      }

      // atmosphere
      const atm = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.28);
      atm.addColorStop(0, 'rgba(110,160,255,0.38)');
      atm.addColorStop(0.35, 'rgba(70,110,220,0.14)');
      atm.addColorStop(1, 'rgba(40,70,160,0)');
      ctx.fillStyle = atm;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.28, 0, Math.PI * 2);
      ctx.fill();

      // ocean
      const sea = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
      sea.addColorStop(0, '#16294f');
      sea.addColorStop(1, '#070e22');
      ctx.fillStyle = sea;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();

      // graticule
      ctx.strokeStyle = 'rgba(120,160,230,0.09)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let lon = -180; lon < 180; lon += 30) {
        let pen = false;
        for (let lat = -90; lat <= 90; lat += 6) {
          const p = project(lat, lon, vw);
          if (p[2] < 0) {
            pen = false;
            continue;
          }
          const x = cx + p[0] * R;
          const y = cy - p[1] * R;
          if (pen) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          pen = true;
        }
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        let pen = false;
        for (let lon = -180; lon <= 180; lon += 6) {
          const p = project(lat, lon, vw);
          if (p[2] < 0) {
            pen = false;
            continue;
          }
          const x = cx + p[0] * R;
          const y = cy - p[1] * R;
          if (pen) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          pen = true;
        }
      }
      ctx.stroke();

      // land, with back-facing points pushed out to the limb so shapes stay closed
      const tint: Record<string, string> = {};
      for (const p of L.pins) if (p.iso) tint[p.iso] = p.kind === 'home' ? L.color : p.kind === 'partner' ? relColor(p.rel ?? 0, 0.42) : relColor(((p.rank ?? 1) - 1 < 0 ? 1 : 1 - ((p.rank ?? 1) - 1) / Math.max(1, (p.of ?? 2) - 1)) * 160 - 80, 0.3);
      const a = -vw.lon * (Math.PI / 180);
      const b = vw.lat * (Math.PI / 180);
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      ctx.lineJoin = 'round';
      for (const ring of land.current) {
        const vc = ring.vecs;
        const n = vc.length / 3;
        let any = false;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const X = vc[i * 3], Y = vc[i * 3 + 1], Z = vc[i * 3 + 2];
          const x1 = X * ca + Z * sa;
          const z1 = -X * sa + Z * ca;
          const y2 = Y * cb - z1 * sb;
          const z2 = Y * sb + z1 * cb;
          let px = x1;
          let py = y2;
          if (z2 >= 0) any = true;
          else {
            const m = Math.hypot(px, py) || 1;
            px /= m;
            py /= m;
          }
          if (i === 0) ctx.moveTo(cx + px * R, cy - py * R);
          else ctx.lineTo(cx + px * R, cy - py * R);
        }
        if (!any) continue;
        ctx.closePath();
        const tc = tint[ring.iso];
        ctx.fillStyle = tc ?? '#1c3052';
        ctx.fill();
        ctx.strokeStyle = tc ? 'rgba(255,255,255,0.35)' : 'rgba(110,150,220,0.28)';
        ctx.lineWidth = tc ? 1 : 0.6;
        ctx.stroke();
      }

      // night side
      const night = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.4, R * 0.15, cx, cy, R * 1.05);
      night.addColorStop(0, 'rgba(140,180,255,0.1)');
      night.addColorStop(0.55, 'rgba(2,6,16,0.22)');
      night.addColorStop(1, 'rgba(2,5,14,0.72)');
      ctx.fillStyle = night;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.restore();

      ctx.strokeStyle = 'rgba(140,180,255,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // arcs from home
      ctx.lineCap = 'round';
      for (const arc of L.arcs) {
        const hot = arc.id === L.sel || arc.id === L.hover;
        const col = relColor(arc.rel);
        const pts: [number, number][][] = [];
        let cur: [number, number][] = [];
        for (const vec of arc.vecs) {
          const r = rotate(vec, vw);
          if (r[2] > 0 || r[0] * r[0] + r[1] * r[1] > 1) cur.push([cx + r[0] * R, cy - r[1] * R]);
          else if (cur.length) {
            pts.push(cur);
            cur = [];
          }
        }
        if (cur.length) pts.push(cur);
        for (const seg of pts) {
          ctx.beginPath();
          seg.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.setLineDash([]);
          ctx.strokeStyle = relColor(arc.rel, hot ? 0.8 : 0.4);
          ctx.lineWidth = arc.width * (hot ? 1.4 : 1);
          ctx.stroke();
          if (!L.calm) {
            ctx.setLineDash([10, 70]);
            ctx.lineDashOffset = -t * (18 + arc.width * 6);
            ctx.strokeStyle = col;
            ctx.shadowColor = col;
            ctx.shadowBlur = 8;
            ctx.lineWidth = arc.width * 1.2;
            ctx.stroke();
            ctx.shadowBlur = 0;
          }
        }
      }
      ctx.setLineDash([]);

      // markers follow the globe
      for (const p of L.pins) {
        const el = mk.current[p.id];
        if (!el) continue;
        const r = project(p.lat, p.lon, vw);
        const vis = r[2] > 0.06;
        el.style.transform = `translate(${cx + r[0] * R}px, ${cy - r[1] * R}px) translate(-50%, -50%)`;
        el.style.opacity = vis ? String(Math.min(1, 0.25 + r[2] * 1.6)) : '0';
        el.style.pointerEvents = vis ? 'auto' : 'none';
      }
    };

    const frame = (now: number) => {
      raf = 0;
      draw(now);
      if (!live.current.calm) raf = requestAnimationFrame(frame);
    };
    kick.current = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    resize();
    kick.current();
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      kick.current = () => {};
    };
  }, [calm]);

  useEffect(() => () => useSceneUi.getState().setTip(null), []);

  // drag to rotate
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !(e.buttons & 1)) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      view.current.drag = true;
      useSceneUi.getState().setTip(null);
    }
    const R = Math.min(e.currentTarget.clientWidth, e.currentTarget.clientHeight) * 0.4;
    const k = 57.3 / R;
    view.current.lon -= dx * k;
    view.current.lat = clamp(view.current.lat + dy * k, -75, 75);
    view.current.tLon = view.current.lon;
    view.current.tLat = view.current.lat;
    d.x = e.clientX;
    d.y = e.clientY;
    kick.current();
  };
  const onUp = () => {
    if (drag.current?.moved) {
      view.current.drag = false;
      view.current.idle = performance.now();
      kick.current();
      // swallow the click that follows a drag
      const d = drag.current;
      setTimeout(() => {
        if (drag.current === d) drag.current = null;
      }, 0);
      return;
    }
    drag.current = null;
  };

  const pick = (p: Pin) => {
    if (drag.current?.moved) return;
    if (p.kind === 'home') {
      setSelId(null);
      return;
    }
    setSelId(p.id === selId ? null : p.id);
  };
  const tipFor = (p: Pin, x: number, y: number) => {
    live.current.hover = p.id;
    useSceneUi.getState().setTip({ x, y, title: p.label, lines: p.lines, color: p.color });
    kick.current();
  };
  const clearTip = () => {
    live.current.hover = null;
    useSceneUi.getState().setTip(null);
  };

  const issueCount = pins.reduce((n, p) => n + p.issues.length, 0);
  const rows = leagueRows(g, isHistorical(g.country) ? 'then' : 'now');
  const place = sortedFor(rows, measure).findIndex((r) => r.you) + 1;

  const chips = (
    <div className="gl-chips" role="group" aria-label="Globe view">
      <button type="button" className={mode === 'trade' ? 'on' : ''} aria-pressed={mode === 'trade'} onClick={() => setMode('trade')}>
        Trade partners
      </button>
      <button type="button" className={mode === 'league' ? 'on' : ''} aria-pressed={mode === 'league'} onClick={() => setMode('league')}>
        League table
      </button>
      {mode === 'league' && !narrow && (
        <select aria-label="Measure" value={measure} onChange={(e) => setMeasure(e.target.value as LeagueKey)}>
          {LEAGUE_KEYS.map((k) => (
            <option key={k} value={k}>
              {LEAGUE_RULES[k].label}
            </option>
          ))}
        </select>
      )}
    </div>
  );

  const title = (
    <SceneTitle
      kicker={screenId === 'world' ? 'The world' : 'Diplomacy'}
      title={mode === 'trade' ? 'Trade partners' : 'League table'}
      sub={
        mode === 'trade' ? (
          <>
            {g.partners.length} partners{issueCount ? `, ${issueCount} open ${issueCount === 1 ? 'issue' : 'issues'}` : ', nothing pressing'}
          </>
        ) : (
          <>
            {LEAGUE_RULES[measure].label}: <span className="num">{ordinal(place)} of {rows.length}</span>
          </>
        )
      }
    >
      {chips}
    </SceneTitle>
  );

  const list = (
    <ul className="sc-list gl-list">
      {pins
        .filter((p) => p.kind !== 'home')
        .map((p) => (
          <li key={p.id}>
            <i style={{ background: p.color }} />
            <button type="button" className="gl-li" onClick={() => (p.kind === 'partner' ? go('diplomacy') : undefined)}>
              <strong>{p.label}</strong>
              <span className="num">
                {p.kind === 'partner' ? `${signed(p.rel ?? 0)} · ${p.share}%` : p.value}
                {p.issues.length ? ' · !' : ''}
              </span>
            </button>
          </li>
        ))}
    </ul>
  );

  return (
    <div className={`gl ${narrow ? 'gl-narrow' : ''}`}>
      {title}
      <div className="gl-view" ref={stage} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <svg width="0" height="0" aria-hidden style={{ position: 'absolute' }}>
          <SceneDefs id="gl" />
        </svg>
        <canvas ref={canvas} className="gl-canvas" style={{ width: '100%', height: '100%' }} aria-hidden />
        {!narrow &&
          pins.map((p) => (
            <button
              key={p.id}
              type="button"
              ref={(el) => {
                mk.current[p.id] = el;
              }}
              className={`gl-mk is-${p.kind} ${p.id === sel?.id ? 'is-sel' : ''} ${p.issues.length ? 'has-issue' : ''}`}
              style={{ ['--c' as string]: p.color, ['--s' as string]: `${p.size}px`, opacity: 0 }}
              aria-label={`${p.label}. ${p.lines.join('. ')}`}
              onPointerEnter={(e) => tipFor(p, e.clientX, e.clientY)}
              onPointerMove={(e) => tipFor(p, e.clientX, e.clientY)}
              onPointerLeave={clearTip}
              onFocus={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                tipFor(p, r.right, r.top);
              }}
              onBlur={clearTip}
              onClick={() => pick(p)}
            >
              <i className="gl-dot" />
              {p.issues.length > 0 && <b className="gl-flag">!</b>}
              <span className="gl-lab">{p.label}</span>
            </button>
          ))}
        {!narrow && (
          <Button
            variant="ghost"
            size="sm"
            className="gl-recentre"
            onClick={() => {
              setSelId(null);
              view.current.tLon = home.lon;
              view.current.tLat = clamp(home.lat * 0.55, -35, 55);
              if (calm) {
                view.current.lon = home.lon;
                view.current.lat = view.current.tLat;
              }
              view.current.idle = performance.now();
              kick.current();
            }}
          >
            Centre on home
          </Button>
        )}
      </div>
      {narrow && list}
      {!narrow && sel && (
        <aside className="gl-panel" style={{ ['--c' as string]: sel.color }} aria-label={sel.label}>
          <button type="button" className="gl-x" aria-label="Close" onClick={() => setSelId(null)}>
            ×
          </button>
          <span className="eyebrow">{sel.kind === 'partner' ? (g.partners.find((p) => p.id === sel.id)?.kind === 'bloc' ? 'Trade bloc' : 'Country') : 'Comparison'}</span>
          <h3>{sel.label}</h3>
          {sel.kind === 'partner' ? (
            <>
              <div className="gl-rel">
                <span>
                  {relWord(sel.rel ?? 0)} <b className="num">{signed(sel.rel ?? 0)}</b>
                </span>
                <div className="gl-bar">
                  <i style={{ left: `${((sel.rel ?? 0) + 100) / 2}%`, background: sel.color }} />
                </div>
              </div>
              <dl className="num">
                <dt>Trade share</dt>
                <dd>{sel.share}%</dd>
                {sel.member && (
                  <>
                    <dt>Membership</dt>
                    <dd>You are a member</dd>
                  </>
                )}
                {sel.leader && (
                  <>
                    <dt>Leader</dt>
                    <dd>{sel.leader}</dd>
                  </>
                )}
              </dl>
              {sel.issues.length > 0 ? (
                <ul className="gl-issues">
                  {sel.issues.map((i) => (
                    <li key={i.id}>
                      <b>!</b> {i.title}
                    </li>
                  ))}
                </ul>
              ) : (
                sel.note && <p className="gl-note">{sel.note}</p>
              )}
              <Button variant="secondary" size="sm" onClick={() => go('diplomacy')}>
                Open diplomacy
              </Button>
            </>
          ) : (
            <dl className="num">
              <dt>{LEAGUE_RULES[measure].label}</dt>
              <dd>{sel.value}</dd>
              <dt>Rank</dt>
              <dd>
                {ordinal(sel.rank ?? 0)} of {sel.of}
              </dd>
            </dl>
          )}
        </aside>
      )}
    </div>
  );
}

