import { useEffect, useState } from 'react';
import { HISTORICAL } from '../../data/countries';
import { useSettings } from '../../game/settings';
import { useStore } from '../../game/store';
import { tickLabel } from '../../game/selectors';
import { Flag } from '../../ui/emblems';
import { Button, Modal, Tag } from '../../ui/kit';
import { dailyScenario, startDaily, todayUtc } from './daily';
import { loadRuns } from './runs';
import { useShell, openPage } from './shell';
import './meta.css';

export function BrandMark({ large }: { large?: boolean }) {
  const h = large ? [18, 30, 42] : [6, 10, 14];
  return (
    <span className={`mt-brand ${large ? 'is-large' : ''}`}>
      <span className="mt-mark" aria-hidden>
        {h.map((x) => (
          <i key={x} style={{ height: x }} />
        ))}
      </span>
      <span className="mt-word">Mandate</span>
    </span>
  );
}

export function TitleScreen() {
  const game = useStore((s) => s.game);
  const { theme, setTheme } = useStore();
  const setView = useShell((s) => s.setView);
  const demo = useSettings((s) => s.demo);
  const [confirmNew, setConfirmNew] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const runs = loadRuns().length;
  const daily = dailyScenario();

  const resume = game && !game.ended;
  const label = game ? `${game.player.name}, ${game.country.name} ${tickLabel(game)}` : '';

  return (
    <div className="mt-title">
      <header className="mt-title-top">
        <span />
        <div className="row">
          <Button variant="ghost" size="sm" icon={theme === 'dark' ? 'sun' : 'moon'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" />
        </div>
      </header>

      <main id="main" className="mt-title-main">
        <section className="mt-title-hero">
          <BrandMark large />
          <h1 className="mt-pitch">Think you could run a country?</h1>
          <p className="muted mt-sub">
            Mandate is a political career and government simulator. Make the decisions, see what the numbers do, and find out which of your ideas would have worked.
          </p>
        </section>

        <nav className="mt-menu" aria-label="Start">
          {resume && (
            <MenuRow n="01" title="Continue" meta={label} onClick={() => setView('play')} primary autoFocus />
          )}
          <MenuRow
            n={resume ? '02' : '01'}
            title="New career"
            meta={game && !resume ? 'Your last career has ended.' : game ? 'Start a new run. This replaces your current save.' : 'Start as a nobody, or skip to the top, or face a real crisis.'}
            onClick={() => (resume && !confirmNew ? setConfirmNew(true) : setView('setup'))}
            primary={!resume}
            autoFocus={!resume}
          />
          {confirmNew && (
            <div className="mt-confirm" role="alert">
              <span>Starting a new career replaces your saved game. Export it first from the game menu if you want to keep it.</span>
              <Button variant="danger" size="sm" onClick={() => setView('setup')}>
                Replace my save
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmNew(false)}>
                Cancel
              </Button>
            </div>
          )}
          <MenuRow n={resume ? '03' : '02'} title="Daily challenge" meta={`${todayUtc()}: ${daily.country.name}${daily.mode === 'historical' ? ` ${daily.country.startYear}` : ''}. Same start for everyone today.`} onClick={() => setDailyOpen(true)} />
          <MenuRow n={resume ? '04' : '03'} title="Quick-start" meta="Jump to a crisis briefing, election night, a no-confidence vote or a TV debate." onClick={() => setView('quick')} />
        </nav>
      </main>

      <footer className="mt-title-foot">
        <div className="row wrap" style={{ gap: 4 }}>
          <Button variant="ghost" size="sm" icon="gear" onClick={() => openPage('settings')}>
            Settings
          </Button>
          <Button variant="ghost" size="sm" icon="trophy" onClick={() => openPage('runs')}>
            Past runs{runs ? ` (${runs})` : ''}
          </Button>
          <Button variant="ghost" size="sm" icon="scales" onClick={() => openPage('about')}>
            About and methodology
          </Button>
        </div>
        <div className="row wrap faint mt-foot-note">
          {demo && <Tag tone="accent">Demo mode: no AI calls</Tag>}
          <span>Predictions are ranges based on precedent, never certainties.</span>
        </div>
      </footer>

      <DailyModal open={dailyOpen} onClose={() => setDailyOpen(false)} />
    </div>
  );
}

function MenuRow({ n, title, meta, onClick, primary, autoFocus }: { n: string; title: string; meta: string; onClick: () => void; primary?: boolean; autoFocus?: boolean }) {
  return (
    <button type="button" className={`mt-row ${primary ? 'is-primary' : ''}`} onClick={onClick} autoFocus={autoFocus}>
      <span className="num faint mt-row-n">{n}</span>
      <span className="mt-row-body">
        <strong>{title}</strong>
        <span className="muted">{meta}</span>
      </span>
      <span className="mt-row-go" aria-hidden>
        {'→'}
      </span>
    </button>
  );
}

function DailyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const d = dailyScenario();
  const setView = useShell((s) => s.setView);
  useEffect(() => {
    if (open) setName('');
  }, [open]);
  const hist = HISTORICAL.some((h) => h.id === d.country.id);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Daily challenge, ${d.date}`}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              startDaily(name);
              setView('play');
              onClose();
            }}
          >
            Begin
          </Button>
        </>
      }
    >
      <div className="col" style={{ gap: 14 }}>
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <Flag spec={d.country.flag} width={52} />
          <div className="col" style={{ gap: 4 }}>
            <strong>
              {d.country.name}
              {hist ? ` ${d.country.startYear}` : ''}
            </strong>
            <p className="muted">{d.country.summary}</p>
          </div>
        </div>
        <p className="muted">
          Everyone who plays today starts from the same country, the same random seed and the same background ({d.background}). The economy plays out the same way for the same decisions, so you can compare notes. Written reactions are different each time.
        </p>
        <label className="field">
          <span>Your name (optional)</span>
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="A fictional name" />
        </label>
      </div>
    </Modal>
  );
}
