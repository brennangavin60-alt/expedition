import { api, withFallback } from '../../game/api';
import { indicatorRows, officesHeld, yearRange } from '../../game/legacy';
import { playerParty } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { getGame, update } from '../../game/store';
import { INDICATOR_META } from '../../../shared/types';

/** The facts the writer may use. Nothing outside this payload should appear in the chapter. */
export function memoirFacts(g: GameState) {
  const [from, to] = yearRange(g);
  const party = playerParty(g);
  const rows = indicatorRows(g);
  const decisions = [...g.decisions].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 8);
  return {
    country: g.country.name,
    custom_country: !!g.country.custom,
    start_year: from,
    end_year: to,
    end_reason: g.ended?.reason ?? 'The player chose to retire',
    player: { name: g.player.name, background: g.player.background, party: party.name, final_office: g.office },
    titles: { head_of_government: g.country.titles.headOfGov, legislature: g.country.titles.legislatureShort },
    offices: officesHeld(g).map((e) => `${e.label}: ${e.title}`),
    timeline: g.timeline.slice(-30).map((e) => `${e.label}: ${e.title}${e.won === undefined ? '' : e.won ? ' (won)' : ' (lost)'}${e.detail ? `. ${e.detail}` : ''}`),
    elections: g.elections.map((e) => `${e.label}: ${e.outcome}; player's party won ${e.seats[g.playerPartyId] ?? 0} of ${e.totalSeats} seats`),
    decisions: decisions.map((d) => `${d.year}: ${d.summary} (council score ${d.score.toFixed(2)}; ${d.review.slice(0, 160)})`),
    indicators: rows.map((r) => `${INDICATOR_META[r.key].label}: ${r.start.toFixed(1)} to ${r.end.toFixed(1)}`),
    approval_by_year: g.history.filter((h) => h.inPower).map((h) => `${h.year}: ${Math.round(h.approval)}%`),
    scandals: g.scandals.map((s) => `${s.year}: ${s.title}`),
    achievements: g.achievements.map((a) => a.label),
    headlines: g.news.slice(0, 8).map((n) => n.text),
    difficulty: g.difficulty,
  };
}

const num = (x: number, d = 1) => x.toFixed(d);

/** A plainer chapter assembled from the saved record, used when the writer is unavailable. */
export function fallbackMemoir(g: GameState): string {
  const f = memoirFacts(g);
  const party = playerParty(g);
  const rows = indicatorRows(g);
  const get = (k: string) => rows.find((r) => r.key === k)!;
  const jobs = get('unemployment');
  const debt = get('debt_to_gdp');
  const gdp = get('gdp_growth');
  const def = get('deficit');
  const governed = g.history.some((h) => h.inPower);
  const best = [...g.decisions].sort((a, b) => b.score - a.score)[0];
  const worst = [...g.decisions].sort((a, b) => a.score - b.score)[0];
  const first = (s: string) => (s.match(/^.*?[.!?](\s|$)/)?.[0] ?? s).trim();
  const elections = g.elections.filter((e) => e.kind === 'general');
  const title = governed ? `${g.player.name}: the years in office` : `${g.player.name}: a political life`;
  const paras: string[] = [];

  paras.push(
    `${g.player.name} entered politics as a ${g.player.background.replace('_', ' ')} and joined ${party.name} in ${f.start_year}. ${f.offices.length ? `The record shows ${f.offices.length} office${f.offices.length === 1 ? '' : 's'} held: ${f.offices.slice(0, 4).join('; ')}.` : 'The record shows no office held beyond party membership.'}`,
  );
  if (g.timeline.length) {
    paras.push(
      `The early career was made of small steps. ${g.timeline
        .slice(0, 5)
        .map((e) => `${e.label}: ${e.title.toLowerCase()}${e.detail ? ` (${e.detail.replace(/\.$/, '').toLowerCase()})` : ''}`)
        .join('. ')}.`,
    );
  }
  if (governed) {
    paras.push(
      `${g.player.name} took charge of ${g.country.name} with unemployment at ${num(jobs.start)}%, growth at ${num(gdp.start)}%, a deficit of ${num(def.start)}% of GDP and debt at ${num(debt.start, 0)}%. By ${f.end_year} those figures were ${num(jobs.end)}%, ${num(gdp.end)}%, ${num(def.end)}% and ${num(debt.end, 0)}%. ${g.decisions.length} decisions went through the independent fiscal council over the period.`,
    );
    if (best) paras.push(`The council rated the decision on "${best.summary.toLowerCase()}" (${best.year}) as the best fit for the country’s problems. Its reasoning: ${first(best.review)}`);
    if (worst && worst !== best) paras.push(`The weakest was "${worst.summary.toLowerCase()}" (${worst.year}). ${first(worst.review)}`);
  }
  if (elections.length) {
    paras.push(
      `${elections.length === 1 ? 'There was one general election.' : `There were ${elections.length} general elections.`} ${elections.map((e) => `${e.label}: ${e.outcome.toLowerCase()}, with ${party.short} on ${e.seats[g.playerPartyId] ?? 0} of ${e.totalSeats} seats`).join('. ')}.`,
    );
  }
  if (g.scandals.length) paras.push(`Not everything went to plan. ${g.scandals.map((s) => `${s.year}: ${s.title.toLowerCase()}`).join('; ')}. Each cost something in the polls, and each was remembered by the people who write about politics.`);
  paras.push(`The career ended in ${f.end_year}. ${f.end_reason.replace(/\.$/, '')}. Approval at the close stood at ${Math.round(g.approval)}%. ${f.achievements.length ? `Along the way: ${f.achievements.join(', ').toLowerCase()}.` : ''} History will judge the decisions by what the numbers did, which this account has tried to set down as it happened, without adding to it.`);
  return `${title}\n\n${paras.join('\n\n')}`;
}

let inflight: Promise<void> | null = null;

/** Writes the memoir chapter into the save. Concurrent calls share one request. */
export function generateMemoir(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    const g = getGame();
    if (!g) return;
    const { data } = await withFallback(
      async () => {
        const res = await api<{ title?: string; chapter?: string }>('/ext/meta/memoir', memoirFacts(g), { timeout: 75_000 });
        const chapter = res.chapter?.trim();
        if (!chapter || chapter.split(/\s+/).length < 150) throw new Error('memoir too short');
        return `${res.title?.trim() || `${g.player.name}: a political life`}\n\n${chapter}`;
      },
      () => fallbackMemoir(g),
    );
    update((s) => {
      s.memoir = data;
    });
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
