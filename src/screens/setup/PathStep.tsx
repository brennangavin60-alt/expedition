import { useMemo } from 'react';
import type { Country, LogoSpec } from '../../../shared/types';
import { Icon } from '../../ui/Icon';
import { PartyChip, PartyLogo } from '../../ui/emblems';
import { Panel, Tag } from '../../ui/kit';
import { LOGO_FG, PARTY_PALETTE, Swatches, StepFoot, freeColours, isJoinable, rankParties, type Draft, type NewPartyDraft } from './parts';

const SHAPES: LogoSpec['shape'][] = ['circle', 'square', 'rose', 'tree', 'star', 'bars', 'wave', 'arrow', 'leaf', 'torch'];

export const MANIFESTO_MAX = 400;

export function newPartyValid(np: NewPartyDraft, country: Country): string | null {
  if (np.name.trim().length < 3) return 'Name the party';
  if (country.parties.some((p) => p.name.toLowerCase() === np.name.trim().toLowerCase())) return 'That name is already taken';
  if (np.short.length < 2) return 'Choose a 2 to 4 letter short code';
  if (np.manifesto.trim().length < 20) return 'Write a short manifesto';
  return null;
}

function JoinCard({ country, party, fit, best, selected, onPick }: { country: Country; party: Country['parties'][number]; fit: number; best: boolean; selected: boolean; onPick: () => void }) {
  const gov = party.id === country.governingPartyId;
  return (
    <button type="button" className={`sx-card sx-party ${selected ? 'is-on' : ''}`} aria-pressed={selected} onClick={onPick} style={{ ['--pc' as string]: party.color }}>
      <span className="sx-party-bar" />
      <div className="spread">
        <PartyChip color={party.color} short={party.short} />
        <span className="row" style={{ gap: 4 }}>
          {best && <Tag tone="accent">Closest match</Tag>}
          {gov && <Tag>In government</Tag>}
        </span>
      </div>
      <div className="sx-cname">{party.name}</div>
      <p className="muted sx-csum">{party.blurb}</p>
      <dl className="sx-stats sx-stats-2">
        <div>
          <dt className="eyebrow">Polling</dt>
          <dd className="num">{party.share.toFixed(1)}%</dd>
        </div>
        <div>
          <dt className="eyebrow">Fit with you</dt>
          <dd className="num">{fit}%</dd>
        </div>
      </dl>
      <div className="sx-fitbar">
        <i style={{ width: `${fit}%`, background: party.color }} />
      </div>
    </button>
  );
}

export function PathStep({ draft, country, onChange, onBack, onNext }: { draft: Draft; country: Country; onChange: (d: Partial<Draft>) => void; onBack: () => void; onNext: () => void }) {
  const ranked = useMemo(() => rankParties(draft.player.beliefs, country.parties), [draft.player.beliefs, country.parties]);
  const best = ranked[0]?.party.id;
  const partyId = draft.partyId && country.parties.some((p) => p.id === draft.partyId && isJoinable(p)) ? draft.partyId : best;
  const np = draft.newParty;
  const setNp = (patch: Partial<NewPartyDraft>) => onChange({ newParty: { ...np, ...patch } });
  const setLogo = (patch: Partial<LogoSpec>) => setNp({ logo: { ...np.logo, ...patch } });
  const colours = useMemo(() => freeColours(country.parties), [country.parties]);
  const err = draft.path === 'found' ? newPartyValid(np, country) : null;
  const pickColour = (c: string) => setNp({ color: c, logo: { ...np.logo, bg: c } });

  return (
    <div className="sx-stage sx-wide">
      <header className="sx-head">
        <div className="eyebrow">Your route to power</div>
        <h2>Join a party or found your own</h2>
        <p className="muted">Joining is the steady climb: member, candidate, front bench, leader. Founding your own party is faster and far riskier.</p>
      </header>

      <div className="sx-paths" role="radiogroup" aria-label="Path">
        <button type="button" role="radio" aria-checked={draft.path === 'join'} className={`sx-card sx-path ${draft.path === 'join' ? 'is-on' : ''}`} onClick={() => onChange({ path: 'join', partyId })}>
          <Icon name="handshake" size={22} />
          <strong>Join an existing party</strong>
          <span className="muted">Start as a local member. Earn the leadership's favour, pick a faction, get selected, climb.</span>
        </button>
        <button type="button" role="radio" aria-checked={draft.path === 'found'} className={`sx-card sx-path ${draft.path === 'found' ? 'is-on' : ''}`} onClick={() => onChange({ path: 'found' })}>
          <Icon name="flag" size={22} />
          <strong>Found your own party</strong>
          <span className="muted">Harder. You lead from day one, with no candidates, no seats and almost no money.</span>
        </button>
      </div>

      {draft.path === 'join' ? (
        <div className="sx-grid">
          {ranked.map((r) => (
            <JoinCard key={r.party.id} country={country} party={r.party} fit={r.fit} best={r.party.id === best} selected={partyId === r.party.id} onPick={() => onChange({ partyId: r.party.id })} />
          ))}
        </div>
      ) : (
        <div className="sx-found">
          <Panel eyebrow="Your party" title="Name, colour and logo">
            <div className="col" style={{ gap: 16 }}>
              <div className="sx-two sx-two-wide">
                <label className="field">
                  <span>Party name</span>
                  <input className="input" value={np.name} maxLength={40} placeholder="e.g. New Horizon" onChange={(e) => setNp({ name: e.target.value })} />
                </label>
                <label className="field">
                  <span>Short code (2 to 4 letters)</span>
                  <input
                    className="input num"
                    value={np.short}
                    maxLength={4}
                    placeholder="NH"
                    onChange={(e) => {
                      const short = e.target.value.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 4);
                      setNp({ short, logo: { ...np.logo, initials: short.slice(0, 3) } });
                    }}
                  />
                </label>
              </div>
              <div className="col" style={{ gap: 6 }}>
                <span className="eyebrow">Party colour</span>
                <Swatches value={np.color} palette={colours} onChange={pickColour} label="Party colour" custom={false} />
              </div>
              <div className="sx-logo">
                <div className="sx-logo-prev">
                  <PartyLogo spec={np.logo} size={88} />
                  <PartyChip color={np.color} short={np.short || '??'} />
                </div>
                <div className="col" style={{ gap: 12, minWidth: 0 }}>
                  <div className="sx-shapes" role="radiogroup" aria-label="Logo shape">
                    {SHAPES.map((sh) => (
                      <button key={sh} type="button" role="radio" aria-checked={np.logo.shape === sh} aria-label={sh} className={`sx-shape ${np.logo.shape === sh ? 'is-on' : ''}`} onClick={() => setLogo({ shape: sh })}>
                        <PartyLogo spec={{ ...np.logo, shape: sh }} size={38} />
                      </button>
                    ))}
                  </div>
                  <div className="sx-two">
                    <div className="col" style={{ gap: 4 }}>
                      <span className="eyebrow">Mark</span>
                      <Swatches value={np.logo.fg} palette={LOGO_FG} onChange={(fg) => setLogo({ fg })} label="Logo mark colour" custom={false} />
                    </div>
                    <div className="col" style={{ gap: 4 }}>
                      <span className="eyebrow">Background</span>
                      <Swatches value={np.logo.bg} palette={[np.color, ...PARTY_PALETTE.filter((c) => c !== np.color).slice(0, 5), '#111111']} onChange={(bg) => setLogo({ bg })} label="Logo background" custom={false} />
                    </div>
                  </div>
                </div>
              </div>
              <label className="field">
                <span>Manifesto</span>
                <textarea className="textarea" rows={4} maxLength={MANIFESTO_MAX} value={np.manifesto} placeholder="What does the party stand for? Two or three promises voters could hold you to." onChange={(e) => setNp({ manifesto: e.target.value })} />
                <span className="num faint sx-count-r">
                  {np.manifesto.length}/{MANIFESTO_MAX}
                </span>
              </label>
            </div>
          </Panel>
          <aside className="sx-warn">
            <div className="row" style={{ gap: 8 }}>
              <Icon name="alert" size={18} className="accent" />
              <strong>This is the hard route</strong>
            </div>
            <p className="muted">A new party starts with about 1% in the polls. Before you are taken seriously you will need:</p>
            <ul>
              <li>Money, to fund a campaign and a team</li>
              <li>Candidates willing to stand under your name</li>
              <li>Media attention, which is not given to newcomers</li>
              <li>
                <span className="num">5%</span> in the polls, the threshold for being treated as a contender
              </li>
            </ul>
            <p className="faint sx-note">Your beliefs will shape the party's position: you will sit where you placed yourself on the economy and social issues.</p>
          </aside>
        </div>
      )}

      <StepFoot
        onBack={onBack}
        onNext={() => {
          if (draft.path === 'join') onChange({ partyId });
          onNext();
        }}
        canNext={draft.path === 'join' ? !!partyId : !err}
        hint={draft.path === 'found' && err ? <span className="faint">{err}</span> : draft.path === 'join' && partyId ? <span className="muted">{country.parties.find((p) => p.id === partyId)?.name}</span> : undefined}
      />
    </div>
  );
}
