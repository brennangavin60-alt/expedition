import { startPressConference } from '../../game/conv';
import { electionDue } from '../../game/flow';
import { go, update, useGame, useStore } from '../../game/store';
import { Button, Empty, Panel, Tag } from '../../ui/kit';
import { KIND_LABEL, relationshipWord } from './outlets';
import { canGive, startSpeech } from './speech';
import { mediaOf } from './state';
import './media.css';

/** Where the press stands, in one compact list. */
function OutletSummary() {
  const g = useGame();
  return (
    <ul className="md-log" aria-label="Standing with each outlet">
      {g.newspapers.map((n) => {
        const r = n.relationship ?? 0;
        return (
          <li key={n.id}>
            <span>{n.name}</span>
            <span className={`num ${r >= 15 ? 'pos' : r <= -15 ? 'neg' : 'faint'}`}>{relationshipWord(r)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Briefing side panel and opposition panel: press conference, conference speech, election launch. */
export function PressRoom() {
  const g = useGame();
  const busy = useStore((s) => s.busy);
  const m = mediaOf(g);
  const heldPress = m.pressConferenceYear === g.year;
  const noAp = g.career.ap < 1;

  const hold = () => {
    update((s) => {
      s.career.ap = Math.max(0, s.career.ap - 1);
      mediaOf(s).pressConferenceYear = s.year;
    });
    startPressConference({ returnTo: g.phase === 'government' ? 'briefing' : 'opposition' });
  };
  const back = g.phase === 'government' ? 'briefing' : 'opposition';

  return (
    <Panel eyebrow="Press and speeches" title="Press room">
      <div className="md-offer">
        <Button icon="megaphone" disabled={heldPress || noAp || busy !== null} onClick={hold}>
          {heldPress ? 'Press conference held this year' : <>Hold a press conference <span className="faint">(1 action)</span></>}
        </Button>
        <Button icon="mic" disabled={!canGive(g, 'conference') || busy !== null} onClick={() => startSpeech('conference', { returnTo: back })}>
          {canGive(g, 'conference') ? 'Give the conference speech' : 'Conference speech given this year'}
        </Button>
        {electionDue(g) && canGive(g, 'election_launch') && (
          <Button icon="vote" variant="primary" disabled={busy !== null} onClick={() => startSpeech('election_launch', { returnTo: back })}>
            Launch your election campaign
          </Button>
        )}
        <p className="faint md-note">Four outlets cover you: a broadsheet, a tabloid, a broadcaster and an online outlet. Standing with each shows on the Popularity page.</p>
        <OutletSummary />
      </div>
    </Panel>
  );
}

/** Decisions review step: offer the budget speech before signing. */
export function BudgetSpeechOffer() {
  const g = useGame();
  const busy = useStore((s) => s.busy);
  const given = !canGive(g, 'budget');
  const last = mediaOf(g).speeches.find((s) => s.occasion === 'budget' && s.year === g.year);
  return (
    <Panel eyebrow="Budget day" title="Present the package">
      <div className="md-offer">
        <p className="muted">A clear budget speech moves the press and the groups most affected. A vague one gives the opposition its line.</p>
        <Button icon="mic" disabled={given || busy !== null} onClick={() => startSpeech('budget', { returnTo: 'decisions' })}>
          {given ? `Budget speech delivered${last ? `, ${last.overall}/100` : ''}` : 'Deliver the budget speech'}
        </Button>
      </div>
    </Panel>
  );
}

/** Popularity page: each outlet, its slant and how it treats you. */
export function OutletsPanel() {
  const g = useGame();
  const m = mediaOf(g);
  const heads = new Map((g.frontPages ?? []).map((f) => [f.paperId, f.headline]));
  const nameOf = (id: string) => g.newspapers.find((n) => n.id === id)?.name ?? id;
  return (
    <Panel eyebrow="The press" title="Outlets and how they treat you" actions={<Button size="sm" icon="megaphone" onClick={() => go(g.phase === 'government' ? 'briefing' : 'opposition')}>Press room</Button>}>
      {g.newspapers.length === 0 ? (
        <Empty>No outlets yet.</Empty>
      ) : (
        <ul className="md-outlets">
          {g.newspapers.map((n) => {
            const r = n.relationship ?? 0;
            const tone = r >= 15 ? 'pos' : r <= -15 ? 'neg' : 'faint';
            return (
              <li key={n.id} className="md-outlet">
                <div className="md-outlet-top">
                  <strong>{n.name}</strong>
                  <span className={`num ${tone}`}>{r > 0 ? `+${r}` : r}</span>
                </div>
                <div className="md-outlet-meta">
                  <Tag>{KIND_LABEL[n.kind ?? 'broadsheet']}</Tag>
                  <span className="faint">{n.slant === 'tabloid' ? 'populist' : n.slant}</span>
                  <span className={tone}>{relationshipWord(r)}</span>
                </div>
                <div className="md-rel">
                  <div className="md-rel-track" role="meter" aria-label={`Standing with ${n.name}`} aria-valuemin={-100} aria-valuemax={100} aria-valuenow={r}>
                    <span className={`md-rel-fill ${r > 2 ? 'pos' : r < -2 ? 'neg' : ''}`} style={{ left: `${r >= 0 ? 50 : 50 + r / 2}%`, width: `${Math.abs(r) / 2}%` }} />
                    <span className="md-rel-mid" />
                  </div>
                  <div className="md-rel-top faint">
                    <span>Hostile</span>
                    <span>Friendly</span>
                  </div>
                </div>
                {heads.get(n.id) && <p className="md-head-line">“{heads.get(n.id)}”</p>}
              </li>
            );
          })}
        </ul>
      )}
      {m.log.length > 0 && (
        <>
          <div className="eyebrow" style={{ marginTop: 16 }}>Recent changes</div>
          <ul className="md-log">
            {m.log.slice(0, 6).map((l, i) => (
              <li key={i}>
                <span>
                  <strong>{nameOf(l.outletId)}</strong> <span className="faint">{l.reason}</span>
                </span>
                <span className={`num ${l.delta > 0 ? 'pos' : 'neg'}`}>{l.delta > 0 ? `+${l.delta}` : l.delta}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="faint md-note" style={{ marginTop: 12 }}>
        Interviews, press conferences, speeches and how each outlet reads your decisions move these numbers. Goodwill and grudges both fade by about a tenth each year.
      </p>
    </Panel>
  );
}
