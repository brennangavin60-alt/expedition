import { useEffect, useState, type ComponentType } from 'react';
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

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const color = game ? playerParty(game).color : '#8a8f98';
    document.documentElement.style.setProperty('--party', color);
  }, [game?.playerPartyId, game?.parties]);

  if (!game) {
    return (
      <>
        <SetupFlow />
        <Toasts />
      </>
    );
  }
  const ext = getScreen(game.screen);
  const Screen = SCREENS[game.screen] ?? ext?.component ?? SCREENS[game.phase === 'government' ? 'briefing' : game.phase === 'opposition' ? 'opposition' : 'career'];
  if (FULLSCREEN.has(game.screen) || ext?.fullscreen) {
    return (
      <>
        <Screen />
        <Toasts />
      </>
    );
  }
  return (
    <div className="shell">
      <TopBar g={game} />
      <Sidebar g={game} />
      <MobileNav g={game} />
      <main className="main" key={game.screen}>
        <Screen />
      </main>
      <Toasts />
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
        <button key={it.id} className={`nav-item ${g.screen === it.id ? 'is-active' : ''}`} onClick={() => go(it.id)}>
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
  return (
    <nav className="mobile-nav" aria-label="Main">
      {navFor(g).map((it) => (
        <button key={it.id} className={`nav-item ${g.screen === it.id ? 'is-active' : ''}`} onClick={() => go(it.id)}>
          <Icon name={it.icon} size={16} />
          {it.label}
        </button>
      ))}
    </nav>
  );
}
