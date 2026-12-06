import { useEffect, useState } from 'react';
import { HISTORICAL } from '../../data/countries';
import { useSettings } from '../../game/settings';
import { useStore } from '../../game/store';
import { tickLabel } from '../../game/selectors';
import { Flag } from '../../ui/emblems';
import { Button, Modal } from '../../ui/kit';
import { dailyScenario, startDaily } from './daily';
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

  const resume = game && !game.ended;
  const label = game ? `${game.player.name}, ${game.country.name} ${tickLabel(game)}` : '';

  return (
    <div className="mt-title">
      <main id="main" className="mt-title-main">
        <BrandMark large />
        <h1 className="mt-pitch">Think you could run a country?</h1>

        <nav className="mt-menu" aria-label="Start">
          {resume && (
            <Button variant="primary" size="lg" onClick={() => setView('play')}>
              Continue
            </Button>
          )}
          <Button variant={resume ? 'secondary' : 'primary'} size="lg" onClick={() => (resume && !confirmNew ? setConfirmNew(true) : setView('setup'))}>
            New career
          </Button>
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
          <Button variant="secondary" size="lg" onClick={() => setDailyOpen(true)}>
            Daily challenge
          </Button>
          <Button variant="secondary" size="lg" onClick={() => setView('quick')}>
            Quick-start
          </Button>
        </nav>
        {resume && <p className="faint mt-resume">{label}</p>}

        <div className="mt-links">
          <button type="button" className="mt-link" onClick={() => openPage('settings')}>
            Settings
          </button>
          <button type="button" className="mt-link" onClick={() => openPage('runs')}>
            Past runs{runs ? ` (${runs})` : ''}
          </button>
          <button type="button" className="mt-link" onClick={() => openPage('about')}>
            About
          </button>
          <button type="button" className="mt-link" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
        </div>
        {demo && <p className="faint">Demo mode: no AI calls</p>}
      </main>

      <DailyModal open={dailyOpen} onClose={() => setDailyOpen(false)} />
    </div>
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
