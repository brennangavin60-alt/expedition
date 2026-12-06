import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useStore } from './game/store';
import type { GameState } from './game/state';
import { playerParty } from './game/selectors';
import { Icon, type IconName } from './ui/Icon';
import { Button, Modal, Toasts } from './ui/kit';
import { CommandShell, Backdrop } from './shell/Shell';
import { COUNTRIES } from './data/countries';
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
  // every screen, election night and the legacy included, sits over the live map
  const full = FULLSCREEN.has(screenId) || !!ext?.fullscreen;
  return (
    <>
      <SkipLink />
      <CommandShell g={game} nav={navFor(game)} screenId={screenId} menu={<MenuButton />}>
        <div className={full ? 'cc-full' : undefined}>
          <Screen />
        </div>
      </CommandShell>
      <Toasts />
      <ShortcutsHost />
      {!full && <Tutorial />}
    </>
  );
}

function MenuButton() {
  const [menu, setMenu] = useState(false);
  return (
    <>
      <button type="button" className="hd-btn" onClick={() => setMenu(true)} aria-label="Menu" title="Menu">
        <Icon name="menu" size={16} />
      </button>
      <GameMenu open={menu} onClose={() => setMenu(false)} />
    </>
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
        <Backdrop countries={COUNTRIES} />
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

function GameMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { reset, go, game, theme, setTheme } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Game" width={420}>
      <div className="col" style={{ gap: 10 }}>
        <p className="muted">Your game saves automatically in this browser after every action.</p>
        <Button icon={theme === 'dark' ? 'sun' : 'moon'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? 'Daylight theme' : 'Night theme'}
        </Button>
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

