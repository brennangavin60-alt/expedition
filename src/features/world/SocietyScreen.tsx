import type { Donation, PressureGroup } from '../../../shared/types';
import { fmtMoney } from '../../game/selectors';
import { update, useGame } from '../../game/store';
import { Bar } from '../../ui/charts';
import { Icon } from '../../ui/Icon';
import { Button, Delta, Empty, Meter, Panel, Tag } from '../../ui/kit';
import { Chips, signed, useWorldReady } from './common';
import { answerDonation, meetGroup, moodLabel } from './groups';
import { ProtestMap } from './ProtestMap';
import { world } from './types';

const KIND: Record<PressureGroup['kind'], string> = { union: 'Union', business: 'Business', farmers: 'Farmers', ngo: 'Campaign group', church: 'Churches', community: 'Community' };

export function GroupCard({ grp }: { grp: PressureGroup }) {
  const g = useGame();
  const prev = world(g).prevMoods[grp.id];
  const met = grp.metYear === g.year;
  const reasons = (grp.reasons ?? []).slice(0, 4);
  return (
    <Panel className="wd-group-panel" pad>
      <div className="wd-group">
        <div className="wd-group-top">
          <div className="col" style={{ gap: 2 }}>
            <h4>{grp.name}</h4>
            <span className="faint" style={{ fontSize: 12 }}>
              {KIND[grp.kind]}, speaks for {(grp.speaksFor ?? []).length} voter group{(grp.speaksFor ?? []).length === 1 ? '' : 's'}
            </span>
          </div>
          <Tag tone={grp.mood >= 15 ? 'pos' : grp.mood <= -40 ? 'neg' : 'neutral'}>{moodLabel(grp.mood)}</Tag>
        </div>
        <Meter value={grp.mood} leftLabel="Furious" rightLabel="Supportive" />
        <div className="wd-influence">
          <span>Influence</span>
          <Bar value={grp.influence} color="var(--text-2)" />
          <span className="num">{grp.influence}</span>
          {prev !== undefined && Math.abs(grp.mood - prev) >= 1 && <Delta value={grp.mood - prev} decimals={0} good={1} suffix=" mood" />}
        </div>
        {grp.voice && <p className="wd-quote">{grp.voice}</p>}
        <div className="col" style={{ gap: 6 }}>
          <span className="eyebrow">Wants from this year's budget</span>
          <ul className="wd-demands">
            {(grp.asks ?? []).map((a) => (
              <li key={a.key + a.dir} className={a.met ? 'is-met' : ''}>
                <span className="wd-mark" aria-label={a.met ? 'Met' : 'Not met'}>
                  {a.met ? <Icon name="check" size={11} /> : <Icon name="minus" size={11} />}
                </span>
                <span>{a.text}</span>
              </li>
            ))}
            {!(grp.asks ?? []).length && <li className="faint">Nothing yet.</li>}
          </ul>
        </div>
        {reasons.length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <span className="eyebrow">What moved them last year</span>
            <ul className="wd-reasons">
              {reasons.map((r) => (
                <li key={r.label}>
                  <span>{r.label}</span>
                  <span className={`num ${r.value > 0 ? 'pos' : 'neg'}`}>{signed(r.value)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="row">
          <Button variant="secondary" size="sm" disabled={met || g.capital < 2} onClick={() => update((s) => void meetGroup(s, grp.id))}>
            {met ? 'Met this year' : 'Meet them (2 capital)'}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

export function DonationRow({ d, compact }: { d: Donation; compact?: boolean }) {
  const g = useGame();
  const amt = fmtMoney(g, d.amount / 1000);
  return (
    <div className="wd-don">
      <div className="spread">
        <strong style={{ fontSize: 14 }}>{d.donor}</strong>
        <span className="num">{amt}</span>
      </div>
      <p className="muted" style={{ fontSize: 13, lineHeight: 1.45 }}>
        {d.status === 'offered' ? `Offered ${d.year}. They want: ${d.interest}` : `They wanted: ${d.interest}`}
      </p>
      {d.status === 'offered' ? (
        <>
          {!compact && (
            <p className="wd-note">If you take it, the party's next campaign has more money. If a later decision looks like it pays the donor back, the press may find out, and that is a scandal with your name on it.</p>
          )}
          <div className="wd-don-actions">
            <Button variant="primary" size="sm" onClick={() => update((s) => answerDonation(s, d.id, true))}>
              Accept
            </Button>
            <Button variant="secondary" size="sm" onClick={() => update((s) => answerDonation(s, d.id, false))}>
              Decline
            </Button>
          </div>
        </>
      ) : (
        <div className="row wrap" style={{ gap: 6 }}>
          <Tag tone={d.exposed ? 'neg' : d.status === 'accepted' ? 'accent' : 'neutral'}>{d.exposed ? `Exposed ${d.exposedYear}` : d.status === 'accepted' ? 'Accepted, quiet so far' : 'Declined'}</Tag>
        </div>
      )}
    </div>
  );
}

export function SocietyScreen() {
  const g = useGame();
  useWorldReady();
  const w = world(g);
  const active = g.protests.filter((p) => p.year === g.year || p.active);
  const recent = [...g.protests].reverse().slice(0, 6);
  const offers = g.donations.filter((d) => d.status === 'offered');
  const past = g.donations.filter((d) => d.status !== 'offered').slice(-5).reverse();
  const bonus = w.campaignBonus;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Beyond parliament</div>
          <h1>Society</h1>
          <p className="sub">Unions, business, farmers, campaigners and churches judge every decision. Ignore them for long and they stop asking nicely.</p>
        </div>
      </div>

      {g.pressure.length === 0 ? (
        <Empty>No organisations yet.</Empty>
      ) : (
        <div className="wd-groups">
          {g.pressure.map((p) => (
            <GroupCard key={p.id} grp={p} />
          ))}
        </div>
      )}

      <Panel eyebrow="Strikes and protests" title="Where it is happening">
        <div className="wd-mapwrap">
          <div>
            <ProtestMap regions={g.country.regions} approval={g.regions} protests={g.protests} year={g.year} />
            <div className="wd-legend" aria-hidden>
              <span>
                <svg width="12" height="12" viewBox="0 0 12 12">
                  <circle cx="6" cy="6" r="4.5" fill="var(--accent)" />
                </svg>
                Protest
              </span>
              <span>
                <svg width="12" height="12" viewBox="0 0 12 12">
                  <rect x="2.5" y="2.5" width="7" height="7" fill="var(--neg)" transform="rotate(45 6 6)" />
                </svg>
                Strike
              </span>
              <span>Marker size is turnout. Faded: last year. Tile size is population.</span>
            </div>
          </div>
          {recent.length === 0 ? (
            <Empty>No strikes or protests yet. Unpopular decisions and unmet demands start them.</Empty>
          ) : (
            <ul className="wd-plist" aria-label="Recent strikes and protests">
              {recent.map((p) => (
                <li key={p.id}>
                  <div className="spread">
                    <strong>{p.title}</strong>
                    <Tag tone={p.kind === 'strike' ? 'neg' : 'accent'}>{p.kind === 'strike' ? 'Strike' : 'Protest'}</Tag>
                  </div>
                  <span className="faint num" style={{ fontSize: 12 }}>
                    {p.year} · {g.country.regions.find((r) => r.id === p.regionId)?.name}
                    {p.size ? ` · about ${p.size}k people` : ''}
                    {p.active ? ' · this year' : ''}
                  </span>
                  {p.detail && <span className="wd-detail">{p.detail}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        {active.length === 0 && <p className="wd-note" style={{ marginTop: 10 }}>Quiet this year.</p>}
      </Panel>

      <Panel eyebrow="Lobbyists" title="Donations" actions={bonus.funds > 0 ? <Tag tone="accent">Campaign fund {fmtMoney(g, bonus.funds / 1000)}</Tag> : undefined}>
        {offers.length === 0 && past.length === 0 && <Empty>No offers yet. Donors approach governments that look likely to win again.</Empty>}
        {offers.map((d) => (
          <DonationRow key={d.id} d={d} />
        ))}
        {past.map((d) => (
          <DonationRow key={d.id} d={d} />
        ))}
        {bonus.funds > 0 && (
          <div className="col" style={{ marginTop: 10, gap: 6 }}>
            <Chips chips={[{ label: 'Next election', value: bonus.boost, good: true, text: `About +${bonus.boost.toFixed(1)} pts of vote share at the next election` }]} />
            <span className="wd-note">Donor money is spent when the next election is held. A donor scandal hands it back.</span>
          </div>
        )}
      </Panel>
    </div>
  );
}
