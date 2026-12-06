// The command centre: the country's map fills the screen on every phase; the HUD, nav rail, lens bar,
// news wire and the docked page sit over it. Screens render unchanged inside the dock.
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Country } from '../../shared/types';
import type { GameState } from '../game/state';
import { playerParty, tickLabel } from '../game/selectors';
import { useStore } from '../game/store';
import { Icon, type IconName } from '../ui/Icon';
import { Ticker } from '../ui/kit';
import { Flag } from '../ui/emblems';
import { LensBar, Legend, MapControls, RegionCard } from '../features/map/MapOverlay';
import { SCREEN_LENS } from '../features/map/lenses';
import { useMapUi, type DockMode } from '../features/map/store';
import { MuteSlot } from './MuteSlot';
import { SceneHost } from '../features/scenes/SceneHost';
import { sceneFor } from '../features/scenes/registry';
import { useSceneUi } from '../features/scenes/store';
import './shell.css';

const MapStage = lazy(() => import('../features/map/MapStage'));

export interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: string;
}

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function useViewport() {
  const [s, set] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => set({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return s;
}

export const MOBILE = 900;

export function dockWidth(mode: DockMode, w: number) {
  if (w < MOBILE) return 0;
  if (mode === 'closed') return 0;
  if (mode === 'wide') return Math.min(1240, Math.round(w * 0.74));
  return Math.min(760, Math.max(520, Math.round(w * 0.48)));
}

/** Screens that need the room: they open the dock wide. */
const WIDE = new Set(['election', 'legacy', 'decisions', 'budget', 'campaign']);

export function CommandShell({ g, nav, screenId, children, menu }: { g: GameState; nav: NavItem[]; screenId: string; children: ReactNode; menu: ReactNode }) {
  const vp = useViewport();
  const dock = useMapUi((s) => s.dock);
  const setDock = useMapUi((s) => s.setDock);
  const setLens = useMapUi((s) => s.setLens);
  const select = useMapUi((s) => s.select);
  const mobile = vp.w < MOBILE;
  const [autoWide, setAutoWide] = useState(false);

  // each screen brings its own lens, and the big screens widen the dock
  useEffect(() => {
    const l = SCREEN_LENS[screenId];
    if (l) setLens(l);
    select(null);
    const wide = WIDE.has(screenId);
    setAutoWide(wide);
    if (wide && dock === 'closed') setDock('open');
    // declared seats belong to election night only
    if (screenId !== 'election') useMapUi.getState().setDeclared(null);
  }, [screenId]);

  const mode: DockMode = dock === 'closed' ? 'closed' : autoWide || dock === 'wide' ? 'wide' : 'open';
  const dw = dockWidth(mode, vp.w);
  const inset = mobile ? { left: 0, right: 0, top: 0, bottom: 0 } : { left: 96, right: dw, top: 120, bottom: 150 };
  useSceneUi((s) => s.rev);
  const hasScene = !!sceneFor(g, screenId);

  return (
    <div className={`cc ${mobile ? 'is-mobile' : ''} dock-${mode} ${hasScene ? 'has-scene' : ''}`} style={{ ['--dock-w' as string]: `${dw}px` }}>
      <div className="cc-map" aria-label={`Map of ${g.country.name}`}>
        <Suspense fallback={<div className="mp-stage is-loading" />}>
          <MapStage country={g.country} seed={g.seed} g={g} inset={inset} />
        </Suspense>
        <div className="cc-atmo" aria-hidden />
        <div className="cc-grain" aria-hidden />
        <Hud g={g} menu={menu} />
        <div className="cc-mapui">
          <LensBar g={g} />
          <RegionCard g={g} />
          <div className="cc-mapfoot">
            <Legend g={g} />
            <MapControls />
          </div>
        </div>
        <Coords g={g} />
        <SceneHost g={g} screenId={screenId} narrow={mobile} />
      </div>
      <Rail g={g} nav={nav} screenId={screenId} />
      <section className="cc-dock" aria-label="Page">
        {!mobile && (
          <div className="cc-dock-tools">
            <button className="cc-dock-btn" onClick={() => setDock(dock === 'closed' ? 'open' : 'closed')} aria-label={dock === 'closed' ? 'Open the page' : 'Hide the page and show the map'} title={dock === 'closed' ? 'Open the page' : 'Map only'}>
              <Icon name={dock === 'closed' ? 'chevron' : 'x'} size={14} />
              <span>{dock === 'closed' ? 'Open' : 'Map'}</span>
            </button>
            {dock !== 'closed' && !autoWide && (
              <button className="cc-dock-btn" onClick={() => setDock(dock === 'wide' ? 'open' : 'wide')} title={dock === 'wide' ? 'Narrow the page' : 'Widen the page'}>
                <span>{dock === 'wide' ? 'Narrow' : 'Widen'}</span>
              </button>
            )}
          </div>
        )}
        <main className="main cc-main" id="main" key={screenId} tabIndex={-1}>
          {children}
        </main>
      </section>
      <Wire g={g} />
      <TurnCard g={g} screenId={screenId} />
    </div>
  );
}

// ------------------------------------------------------------------ HUD

function LiveStat({ label, value, decimals = 1, suffix = '', good = 1 }: { label: string; value: number; decimals?: number; suffix?: string; good?: 1 | -1 | 0 }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState('');
  useEffect(() => {
    if (Math.abs(value - prev.current) < 10 ** -decimals / 2) return;
    const up = value > prev.current;
    prev.current = value;
    setFlash(good === 0 ? 'flat' : up === (good === 1) ? 'good' : 'bad');
    const t = setTimeout(() => setFlash(''), 1400);
    return () => clearTimeout(t);
  }, [value]);
  return (
    <div className={`hd-stat ${flash ? `is-${flash}` : ''}`}>
      <span className="hd-label">{label}</span>
      <span className="hd-val num">
        <Ticker value={value} decimals={decimals} suffix={suffix} duration={900} />
      </span>
    </div>
  );
}

function Hud({ g, menu }: { g: GameState; menu: ReactNode }) {
  const party = playerParty(g);
  const poll = g.polls[g.polls.length - 1]?.shares[party.id] ?? 0;
  const gov = g.phase === 'government';
  return (
    <header className="cc-hud">
      <div className="hd-id">
        <span className="hd-mark" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <span className="hd-brand">Mandate</span>
        <span className="hd-sep" />
        <Flag spec={g.country.flag} width={24} />
        <span className="hd-country">{g.country.name}</span>
        <span className="hd-year display">{tickLabel(g)}</span>
        <span className="hd-office">{g.office}</span>
      </div>
      <div className="hd-stats">
        <LiveStat label={gov ? 'Approval' : 'Favourable'} value={g.approval} decimals={0} suffix="%" />
        <LiveStat label={`${party.short} poll`} value={poll} suffix="%" />
        {gov && <LiveStat label="GDP" value={g.indicators.gdp_growth} suffix="%" />}
        <LiveStat label="Jobless" value={g.indicators.unemployment} suffix="%" good={-1} />
        {gov && <LiveStat label="Deficit" value={g.indicators.deficit} suffix="%" good={-1} />}
        {gov && typeof g.capital === 'number' && <LiveStat label="Capital" value={g.capital} decimals={0} />}
        {(g.phase === 'career' || g.phase === 'opposition') && (
          <div className="hd-stat">
            <span className="hd-label">Actions</span>
            <span className="ap-pips">
              {Array.from({ length: g.career.maxAp }, (_, i) => (
                <i key={i} className={i < g.career.ap ? 'on' : ''} />
              ))}
            </span>
          </div>
        )}
      </div>
      <div className="hd-tools">
        <MuteSlot />
        {menu}
      </div>
    </header>
  );
}

function Coords({ g }: { g: GameState }) {
  const lens = useMapUi((s) => s.lens);
  return (
    <div className="cc-coords num" aria-hidden>
      <span>{g.country.custom ? 'GENERATED TERRITORY' : 'NATURAL EARTH 1:10M'}</span>
      <span>LENS / {lens.toUpperCase()}</span>
      <span>
        T+{String(g.t).padStart(3, '0')} · SEED {String(g.seed).slice(-6)}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ nav rail

function Rail({ g, nav, screenId }: { g: GameState; nav: NavItem[]; screenId: string }) {
  const go = useStore((s) => s.go);
  const party = playerParty(g);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.is-active');
    const nav = ref.current;
    if (nav && el && nav.scrollWidth > nav.clientWidth + 4) nav.scrollTo({ left: el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2 });
  }, [screenId]);
  const initials = g.player.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('');
  return (
    <nav ref={ref} className="cc-rail" aria-label="Main">
      <div className="rl-me" title={`${g.player.name}, ${party.name}`}>
        <span className="rl-mono display" style={{ ['--pc' as string]: party.color }}>
          {initials}
        </span>
        <span className="rl-party num">{party.short}</span>
      </div>
      {nav.map((it) => (
        <button key={it.id} data-tour={`nav-${it.id}`} aria-current={screenId === it.id ? 'page' : undefined} className={`nav-item rl-item ${screenId === it.id ? 'is-active' : ''}`} onClick={() => go(it.id)} title={it.label}>
          <Icon name={it.icon} size={18} />
          <span className="rl-label">{it.label}</span>
          {it.badge && <span className="badge">{it.badge}</span>}
        </button>
      ))}
    </nav>
  );
}

// ------------------------------------------------------------------ news wire

function Wire({ g }: { g: GameState }) {
  const items = [...g.news].slice(-14).reverse();
  const newest = items[0]?.id;
  const [fresh, setFresh] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setFresh(true);
    const t = setTimeout(() => setFresh(false), 4000);
    return () => clearTimeout(t);
  }, [newest]);
  if (!items.length)
    return (
      <div className="cc-wire" aria-label="News wire">
        <span className="wr-tag">Wire</span>
        <div className="wr-track">
          <span className="wr-static muted">Quiet on the wire. Stories land here as the year unfolds.</span>
        </div>
      </div>
    );
  const run = items.map((n) => (
    <span key={n.id} className={`wr-item tone-${n.tone}`}>
      <b>{n.source}</b> {n.text}
    </span>
  ));
  const len = items.reduce((s, n) => s + n.text.length + n.source.length, 0);
  return (
    <div className={`cc-wire ${fresh ? 'is-fresh' : ''}`} aria-label="News wire">
      <span className="wr-tag">{fresh ? 'Breaking' : 'Wire'}</span>
      <div className="wr-track" aria-live="polite">
        {reducedMotion() ? (
          <span className="wr-static">{run[0]}</span>
        ) : (
          <div className="wr-run" style={{ animationDuration: `${Math.max(40, len / 7)}s` }}>
            {run}
            <span aria-hidden className="wr-dup">
              {run}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the year turns

function TurnCard({ g, screenId }: { g: GameState; screenId: string }) {
  const [card, setCard] = useState<{ big: string; sub: string; kicker: string } | null>(null);
  const last = useRef({ year: g.year, phase: g.phase, election: screenId === 'election', id: g.id });
  useEffect(() => {
    const was = last.current;
    last.current = { year: g.year, phase: g.phase, election: screenId === 'election', id: g.id };
    if (was.id !== g.id) return;
    let next: typeof card = null;
    if (screenId === 'election' && !was.election) next = { kicker: 'Polls have closed', big: 'Election night', sub: `${g.country.titles.legislature} · ${g.country.seats} seats` };
    else if (g.phase !== was.phase) next = { kicker: g.phase === 'government' ? 'You are in government' : g.phase === 'opposition' ? 'Into opposition' : 'A new chapter', big: g.phase === 'government' ? g.office : g.phase === 'opposition' ? 'Opposition' : 'Career', sub: `${g.country.name} · ${g.year}` };
    else if (g.year !== was.year) next = { kicker: g.phase === 'government' ? `Year ${g.gov.yearsInPower + 1} in office` : g.office, big: String(g.year), sub: g.country.name };
    if (!next) return;
    setCard(next);
    const t = setTimeout(() => setCard(null), reducedMotion() ? 1200 : 2300);
    return () => clearTimeout(t);
  }, [g.year, g.phase, screenId, g.id]);
  if (!card) return null;
  return (
    <div className="cc-turn" role="status" onClick={() => setCard(null)}>
      <div className="tc-inner">
        <span className="tc-kicker">{card.kicker}</span>
        <span className="tc-big display">{card.big}</span>
        <span className="tc-rule" />
        <span className="tc-sub num">{card.sub}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ title backdrop

const BACKDROP = ['ireland', 'uk', 'japan', 'usa', 'greece', 'italy'];

/** A slowly turning country behind the title and set-up screens. */
export function Backdrop({ countries }: { countries: Country[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reducedMotion()) return;
    const id = setInterval(() => setI((x) => x + 1), 16000);
    return () => clearInterval(id);
  }, []);
  const list = BACKDROP.map((id) => countries.find((c) => c.id === id)).filter((c): c is Country => !!c);
  const c = list[i % list.length];
  if (!c) return null;
  return (
    <div className="cc-backdrop" aria-hidden key={c.id}>
      <Suspense fallback={null}>
        <MapStage country={c} seed={1} ambient />
      </Suspense>
      <div className="cc-atmo" />
      <div className="cc-grain" />
      <span className="bd-tag num">{c.name.toUpperCase()} · LIVE</span>
    </div>
  );
}


