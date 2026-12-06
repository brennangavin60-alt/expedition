import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useStore } from './game/store';
import type { GameState } from './game/state';
import { playerParty, tickLabel } from './game/selectors';
import { Icon, type IconName } from './ui/Icon';
import { Button, Modal, Toasts } from './ui/kit';
import { Flag } from './ui/emblems';
import { SetupFlow } from './screens/setup/SetupFlow';
import { CareerScreen } from './screens/career/CareerScreen';
import { PartyScreen } from './screens/career/PartyScreen';
import { ConversationScreen } from './screens/conversation/ConversationScreen';
import { LegacyScreen } from './screens/legacy/LegacyScreen';
import { BriefingScreen } from './screens/gov/BriefingScreen';
import { DecisionsScreen } from './screens/gov/DecisionsScreen';
import { ResultsScreen } from './screens/gov/ResultsScreen';
import { PopularityScreen } from './screens/popularity/PopularityScreen';
import { ParliamentScreen } from './screens/gov/ParliamentScreen';
import { ElectionNightScreen } from './screens/election/ElectionNightScreen';
import { OppositionScreen } from './screens/gov/OppositionScreen';
import { TimelineScreen } from './screens/gov/TimelineScreen';
import { Slot, getScreen, navItems } from './ui/slots';
import { BrandMark, TitleScreen } from './features/meta/TitleScreen';
import { ShortcutsHost } from './features/meta/Shortcuts';
import { Tutorial } from './features/meta/Tutorial';
import { useShell, wasPlaying } from './features/meta/shell';

const SCREENS: Record<string, ComponentType> = {
  career: CareerScreen,
  party: PartyScreen,
  conversation: ConversationScreen,
  legacy: LegacyScreen,
  briefing: BriefingScreen,
  decisions: DecisionsScreen,
  results: ResultsScreen,
  popularity: PopularityScreen,
  parliament: ParliamentScreen,
  election: ElectionNightScreen,
  opposition: OppositionScreen,
  timeline: TimelineScreen,
};

/** Screens that take over the whole viewport. */
const FULLSCREEN = new Set(['election', 'legacy']);

interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: string;
}

/** Core items plus anything features registered; registered items slot in by order (core items are 10, 20, 30…). */
function navFor(g: GameState): NavItem[] {
  const core = coreNav(g).map((n, i) => ({ ...n, order: (i + 1) * 10 }));
  const extra = navItems(g).map((n) => ({ id: n.id, label: typeof n.label === 'function' ? n.label(g) : n.label, icon: n.icon, badge: n.badge?.(g), order: n.order }));
  return [...core, ...extra].sort((a, b) => a.order - b.order);
}

function coreNav(g: GameState): NavItem[] {
  const common: NavItem[] = [
    { id: 'popularity', label: 'Popularity', icon: 'popularity' },
    { id: 'parliament', label: g.country.titles.legislatureShort.replace(/^the /, '').replace(/^\w/, (c) => c.toUpperCase()), icon: 'parliament' },
    { id: 'timeline', label: 'Timeline', icon: 'timeline' },
  ];
  if (g.phase === 'government') {
    return [
      { id: 'briefing', label: 'Briefing', icon: 'briefing', badge: g.gov.step === 'briefing' ? String(g.events.filter((e) => e.year === g.year).length || '') || undefined : undefined },
      { id: 'decisions', label: 'Decisions', icon: 'decisions' },
      { id: 'results', label: 'Results', icon: 'results' },
      ...common,
    ];
  }
  if (g.phase === 'opposition') return [{ id: 'opposition', label: 'Opposition', icon: 'flag' }, { id: 'party', label: 'Party', icon: 'party' }, ...common];
  return [{ id: 'career', label: 'Career', icon: 'career' }, { id: 'party', label: 'Party', icon: 'party' }, ...common];
}

export function App() {
  const game = useStore((s) => s.game);
  const theme = useStore((s) => s.theme);
  const view = useShell((s) => s.view);
  const setView = useShell((s) => s.setView);
  const lastId = useRef<string | null | 'init'>('init');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const color = game ? playerParty(game).color : '#8a8f98';
    document.documentElement.style.setProperty('--party', color);
  }, [game?.playerPartyId, game?.parties]);

  // a refresh inside the same tab goes back into the game; a new tab starts at the title screen
  useEffect(() => {
    if (useStore.getState().game && wasPlaying()) setView('play');
  }, []);

  useEffect(() => {
    // a game that appears while setting up or on the quick-start page takes over the screen
    if (game && game.id !== lastId.current && lastId.current !== 'init' && (view === 'setup' || view === 'quick')) setView('play');
    if (!game && view === 'play') setView('title');
    lastId.current = game?.id ?? null;
  }, [game?.id, view]);

  if (!game || view !== 'play') return <NoGame view={view} />;

  // an ended game always belongs on the legacy screen
  const screenId = game.ended && !game.screen ? 'legacy' : game.screen;
  const ext = getScreen(screenId);
  const Screen = SCREENS[screenId] ?? ext?.component ?? SCREENS[game.phase === 'government' ? 'briefing' : game.phase === 'opposition' ? 'opposition' : 'career'];
  if (FULLSCREEN.has(screenId) || ext?.fullscreen) {
    return (
      <>
        <SkipLink />
        <main id="main">
          <Screen />
        </main>
        <Toasts />
        <ShortcutsHost />
      </>
    );
  }
  return (
    <div className="shell">
      <SkipLink />
      <TopBar g={game} />
      <Sidebar g={game} />
      <MobileNav g={game} />
      <main className="main" id="main" key={screenId} tabIndex={-1}>
        <Screen />
      </main>
      <Toasts />
      <ShortcutsHost />
      <Tutorial />
    </div>
  );
}

function SkipLink() {
  return (
    <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); const m = document.getElementById('main'); m?.focus(); m?.scrollIntoView(); }}>
      Skip to main content
    </a>
  );
}

/** Everything shown without the game shell: title, set-up, quick-start and pages opened from the title. */
function NoGame({ view }: { view: string }) {
  const setView = useShell((s) => s.setView);
  const page = getScreen(view);
  if (view === 'title' || view === 'play') {
    return (
      <>
        <SkipLink />
        <TitleScreen />
        <Toasts />
        <ShortcutsHost />
      </>
    );
  }
  if (view === 'setup') {
    return (
      <>
        <SetupFlow onBackToTitle={() => setView('title')} />
        <Toasts />
      </>
    );
  }
  const Page = page?.component;
  return (
    <div className="mt-frame">
      <SkipLink />
      <header className="mt-frame-top">
        <button type="button" className="mt-frame-brand" onClick={() => setView('title')} aria-label="Mandate, back to the title screen">
          <BrandMark />
        </button>
      </header>
      <main id="main" className="mt-frame-main" tabIndex={-1}>
        {Page ? <Page /> : null}
      </main>
      <Toasts />
      <ShortcutsHost />
    </div>
  );
}

function TopBar({ g }: { g: GameState }) {
  const { theme, setTheme } = useStore();
  const party = playerParty(g);
  const [menu, setMenu] = useState(false);
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden>
          <i style={{ height: 6 }} />
          <i style={{ height: 10 }} />
          <i style={{ height: 14 }} />
        </span>
        <span>Mandate</span>
      </div>
      <div className="topbar-ctx">
        <Flag spec={g.country.flag} width={26} />
        <span className="hide-sm faint">{g.country.name}</span>
        <span className="faint hide-sm">/</span>
        <span className="num">{tickLabel(g)}</span>
        <span className="faint">/</span>
        <span className="office">{g.office}</span>
      </div>
      <div className="topbar-right">
        {(g.phase === 'career' || g.phase === 'opposition') && (
          <div className="topbar-stat">
            <span className="eyebrow">Actions</span>
            <span className="ap-pips">
              {Array.from({ length: g.career.maxAp }, (_, i) => (
                <i key={i} className={i < g.career.ap ? 'on' : ''} />
              ))}
            </span>
          </div>
        )}
        <div className="topbar-stat hide-sm">
          <span className="eyebrow">{g.phase === 'government' ? 'Approval' : 'Favourability'}</span>
          <span className="num">{g.approval.toFixed(0)}%</span>
        </div>
        <div className="topbar-stat hide-sm">
          <span className="eyebrow">{party.short} poll</span>
          <span className="num">{(g.polls[g.polls.length - 1]?.shares[party.id] ?? 0).toFixed(1)}%</span>
        </div>
        <Button variant="ghost" size="sm" icon={theme === 'dark' ? 'sun' : 'moon'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" />
        <Button variant="ghost" size="sm" icon="menu" onClick={() => setMenu(true)} aria-label="Menu" />
      </div>
      <GameMenu open={menu} onClose={() => setMenu(false)} />
    </header>
  );
}

function GameMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { reset, go, game } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Game" width={420}>
      <div className="col" style={{ gap: 10 }}>
        <p className="muted">Your game saves automatically in this browser after every action.</p>
        <Button
          icon="trophy"
          onClick={() => {
            onClose();
            go('legacy');
          }}
        >
          Retire and write my legacy
        </Button>
        {game && (
          <div className="col" style={{ gap: 10 }} onClick={onClose}>
            <Slot name="menu" g={game} />
          </div>
        )}
        {!confirm ? (
          <Button variant="danger" icon="x" onClick={() => setConfirm(true)}>
            Abandon this game
          </Button>
        ) : (
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              reset();
            }}
          >
            Confirm: delete save and start over
          </Button>
        )}
      </div>
    </Modal>
  );
}

function Sidebar({ g }: { g: GameState }) {
  const go = useStore((s) => s.go);
  const party = playerParty(g);
  const items = navFor(g);
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="party-strip">
        <span className="bar" />
        <div className="col" style={{ gap: 0, minWidth: 0 }}>
          <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.player.name}</strong>
          <span className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {party.name}
          </span>
        </div>
      </div>
      {items.map((it) => (
        <button key={it.id} data-tour={`nav-${it.id}`} aria-current={g.screen === it.id ? "page" : undefined} className={`nav-item ${g.screen === it.id ? "is-active" : ""}`} onClick={() => go(it.id)}>
          <Icon name={it.icon} />
          {it.label}
          {it.badge && <span className="badge">{it.badge}</span>}
        </button>
      ))}
      <div className="nav-foot">
        <div className="faint" style={{ fontSize: 11, padding: '0 10px' }}>
          {g.country.titles.legislature} · {g.country.seats} seats
        </div>
      </div>
    </nav>
  );
}

function MobileNav({ g }: { g: GameState }) {
  const go = useStore((s) => s.go);
  const ref = useRef<HTMLElement>(null);
  // keep the current screen's tab in view when navigation happens elsewhere (buttons, tutorial)
  useEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>('.is-active');
    if (nav && active) nav.scrollTo({ left: active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2, behavior: 'auto' });
  }, [g.screen]);
  return (
    <nav ref={ref} className="mobile-nav" aria-label="Main">
      {navFor(g).map((it) => (
        <button key={it.id} data-tour={`nav-${it.id}`} aria-current={g.screen === it.id ? "page" : undefined} className={`nav-item ${g.screen === it.id ? "is-active" : ""}`} onClick={() => go(it.id)}>
          <Icon name={it.icon} size={16} />
          {it.label}
        </button>
      ))}
    </nav>
  );
}
