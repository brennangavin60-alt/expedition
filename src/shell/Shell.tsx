// The game shell: a five-place sidebar, a slim top bar, the map (or a scene) and the page docked beside it.
// Screens render unchanged inside the dock.
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Country } from '../../shared/types';
import type { GameState } from '../game/state';
import { playerParty, tickLabel } from '../game/selectors';
import { useStore } from '../game/store';
import { Icon } from '../ui/Icon';
import { Ticker } from '../ui/kit';
import { LensBar, Legend, MapControls, RegionCard } from '../features/map/MapOverlay';
import { SCREEN_LENS } from '../features/map/lenses';
import { useMapUi, type DockMode } from '../features/map/store';
import { MuteSlot } from './MuteSlot';
import { SceneHost } from '../features/scenes/SceneHost';
import { sceneFor } from '../features/scenes/registry';
import { useSceneUi } from '../features/scenes/store';
import { sections, sectionOf, type Section } from './sections';
import './shell.css';

const MapStage = lazy(() => import('../features/map/MapStage'));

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

/** Country gives the map two-thirds of the screen; the big flow screens take most of it. */
export function dockWidth(mode: DockMode, w: number, country = false) {
  if (w < MOBILE) return 0;
  if (mode === 'closed') return 0;
  if (country) return Math.min(560, Math.max(380, Math.round((w - 88) * 0.34)));
  if (mode === 'wide') return Math.min(1240, Math.round(w * 0.74));
  return Math.min(760, Math.max(520, Math.round(w * 0.48)));
}

/** Screens that need the room: they open the dock wide. */
const WIDE = new Set(['election', 'legacy', 'decisions', 'budget', 'campaign']);

export function CommandShell({ g, screenId, children, menu }: { g: GameState; screenId: string; children: ReactNode; menu: ReactNode }) {
  const vp = useViewport();
  const dock = useMapUi((s) => s.dock);
  const setDock = useMapUi((s) => s.setDock);
  const setLens = useMapUi((s) => s.setLens);
  const select = useMapUi((s) => s.select);
  const mobile = vp.w < MOBILE;
  const list = sections(g);
  const here = sectionOf(g, screenId, list);
  const section = list.find((s) => s.id === here)!;
  const country = here === 'country';

  // each screen brings its own lens, and the big screens open the dock
  useEffect(() => {
    const l = SCREEN_LENS[screenId];
    if (l) setLens(l);
    select(null);
    if (WIDE.has(screenId) && dock === 'closed') setDock('open');
    // declared seats belong to election night only
    if (screenId !== 'election') useMapUi.getState().setDeclared(null);
  }, [screenId]);

  const mode: DockMode = dock === 'closed' ? 'closed' : WIDE.has(screenId) ? 'wide' : 'open';
  const dw = dockWidth(mode, vp.w, country);
  const inset = mobile ? { left: 0, right: 0, top: 0, bottom: 0 } : { left: 88, right: dw, top: 120, bottom: 120 };
  useSceneUi((s) => s.rev);
  const hasScene = !!sceneFor(g, screenId);

  return (
    <div className={`cc ${mobile ? 'is-mobile' : ''} dock-${mode} ${hasScene ? 'has-scene' : ''}`} style={{ ['--dock-w' as string]: `${dw}px` }}>
      <div className="cc-map" aria-label={`Map of ${g.country.name}`}>
        <Suspense fallback={<div className="mp-stage is-loading" />}>
          <MapStage country={g.country} seed={g.seed} g={g} inset={inset} />
        </Suspense>
        <Hud g={g} menu={menu} />
        <div className="cc-mapui">
          <LensBar g={g} />
          <RegionCard g={g} />
          <div className="cc-mapfoot">
            <Legend g={g} />
            <MapControls />
          </div>
        </div>
        <SceneHost g={g} screenId={screenId} narrow={mobile} />
      </div>
      <Rail list={list} here={here} />
      <section className="cc-dock" aria-label="Page">
        {!mobile && (
          <button className="cc-dock-btn" onClick={() => setDock(dock === 'closed' ? 'open' : 'closed')} aria-label={dock === 'closed' ? 'Show the page' : 'Hide the page'} title={dock === 'closed' ? 'Show the page' : 'Hide the page'}>
            <Icon name="chevron" size={14} />
          </button>
        )}
        <main className="main cc-main" id="main" key={screenId} tabIndex={-1}>
          <SubTabs section={section} screenId={screenId} />
          {children}
        </main>
      </section>
      <NewsBar g={g} />
      <TurnCard g={g} screenId={screenId} />
    </div>
  );
}

// ------------------------------------------------------------------ top bar

function LiveStat({ label, value, decimals = 1, suffix = '', good = 1 }: { label: string; value: number; decimals?: number; suffix?: string; good?: 1 | -1 | 0 }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState('');
  useEffect(() => {
    if (Math.abs(value - prev.current) < 10 ** -decimals / 2) return;
    const up = value > prev.current;
    prev.current = value;
    if (good === 0) return;
    setFlash(up === (good === 1) ? 'good' : 'bad');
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
        <span className="hd-brand">Mandate</span>
        <span className="hd-year num">{tickLabel(g)}</span>
      </div>
      <div className="hd-stats">
        <LiveStat label={gov ? 'Approval' : 'Favourable'} value={g.approval} decimals={0} suffix="%" />
        {gov ? <LiveStat label="Growth" value={g.indicators.gdp_growth} suffix="%" /> : <LiveStat label={`${party.short} poll`} value={poll} suffix="%" />}
        <LiveStat label="Unemployment" value={g.indicators.unemployment} suffix="%" good={-1} />
        {gov && <LiveStat label="Deficit" value={g.indicators.deficit} suffix="%" good={-1} />}
        {(g.phase === 'career' || g.phase === 'opposition') && (
          <div className="hd-stat">
            <span className="hd-label">Actions left</span>
            <span className="ap-pips" aria-label={`${g.career.ap} of ${g.career.maxAp}`}>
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

// ------------------------------------------------------------------ sidebar and sub-tabs

function Rail({ list, here }: { list: Section[]; here: string }) {
  const go = useStore((s) => s.go);
  return (
    <nav className="cc-rail" aria-label="Main">
      {list.map((s) => (
        <button key={s.id} data-tour={`nav-${s.id}`} aria-current={here === s.id ? 'page' : undefined} className={`nav-item rl-item ${here === s.id ? 'is-active' : ''}`} onClick={() => go(s.home)}>
          <Icon name={s.icon} size={20} />
          <span className="rl-label">{s.label}</span>
          {s.badge && <span className="badge" aria-label={`${s.badge} need${s.badge === '1' ? 's' : ''} action`}>{s.badge}</span>}
        </button>
      ))}
    </nav>
  );
}

function SubTabs({ section, screenId }: { section: Section; screenId: string }) {
  const go = useStore((s) => s.go);
  if (section.tabs.length < 2 || !section.tabs.some((t) => t.id === screenId)) return null;
  return (
    <div className="cc-subtabs tabs" role="tablist" aria-label={section.label}>
      {section.tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === screenId} className={`tab ${t.id === screenId ? 'is-active' : ''}`} onClick={() => go(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ news: only when there is something new, each item once

function NewsBar({ g }: { g: GameState }) {
  const seen = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<GameState['news']>([]);
  useEffect(() => {
    if (!seen.current) {
      seen.current = new Set(g.news.map((n) => n.id));
      return;
    }
    const fresh = g.news.filter((n) => !seen.current!.has(n.id));
    if (!fresh.length) return;
    fresh.forEach((n) => seen.current!.add(n.id));
    setQueue((q) => [...q, ...fresh.slice(0, 4)]);
  }, [g.news]);
  useEffect(() => {
    if (!queue.length) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), reducedMotion() ? 7000 : 5500);
    return () => clearTimeout(t);
  }, [queue]);
  const n = queue[0];
  if (!n) return null;
  return (
    <div className={`cc-news tone-${n.tone}`} role="status" aria-live="polite" key={n.id} onClick={() => setQueue((q) => q.slice(1))}>
      <strong>{n.source}</strong>
      <span className="cc-news-text">{n.text}</span>
      {queue.length > 1 && <span className="faint num">+{queue.length - 1}</span>}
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
    if (screenId === 'election' && !was.election) next = { kicker: 'Polls have closed', big: 'Election night', sub: `${g.country.titles.legislature}, ${g.country.seats} seats` };
    else if (g.phase !== was.phase) next = { kicker: g.phase === 'government' ? 'You are in government' : g.phase === 'opposition' ? 'Into opposition' : 'A new chapter', big: g.phase === 'government' ? g.office : g.phase === 'opposition' ? 'Opposition' : 'Career', sub: `${g.country.name}, ${g.year}` };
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
        <span className="tc-sub">{card.sub}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ title backdrop

const BACKDROP = ['ireland', 'uk', 'japan', 'usa', 'greece', 'italy'];

/** A calm, slowly turning country beside the title screen. */
export function Backdrop({ countries }: { countries: Country[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reducedMotion()) return;
    const id = setInterval(() => setI((x) => x + 1), 20000);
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
    </div>
  );
}
