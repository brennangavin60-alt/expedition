import { create } from 'zustand';
import { api, withFallback } from '../../game/api';
import type { YearResults } from '../../game/state';
import { getGame, update } from '../../game/store';
import { cashFormatter, moodLabel } from './citizens';
import { fallbackText } from './text';
import type { Archetype, Citizen, CitizenLog, CitizensState } from './types';

/** Years whose citizen updates are still being written; drives the skeletons. */
export const usePending = create<{ years: number[]; add: (y: number) => void; drop: (y: number) => void }>((set) => ({
  years: [],
  add: (y) => set((s) => ({ years: [...s.years, y] })),
  drop: (y) => set((s) => ({ years: s.years.filter((x) => x !== y) })),
}));

const RELEVANT: Record<Archetype, RegExp> = {
  nurse: /health|hospital|nurse|pay|wage|public sector|strike|staff/i,
  student: /educat|student|school|universit|grant|fee|hous|rent|young/i,
  farmer: /farm|agri|fuel|energy|tariff|flood|rural|climate|carbon|rural|fertili/i,
  retired: /pension|welfare|health|hospital|cost of living|energy|bills|older/i,
  business: /tax|business|corporate|vat|wage|energy|tariff|employer|regulation|red tape|trade/i,
};

export function citizenPayload(c: Citizen, log: CitizenLog, g: ReturnType<typeof getGame>, r: YearResults) {
  const fmt = cashFormatter(g.country);
  const names = [...r.reviews.map((d) => d.summary), ...g.events.filter((e) => e.year === r.year).map((e) => `${e.title} (${e.resolved?.text ?? 'no response'})`)];
  const relevant = names.filter((n) => RELEVANT[c.archetype].test(n)).slice(0, 3);
  const was = log.prev;
  const now = log.snap;
  return {
    id: c.id,
    name: c.name,
    refer_to_as: c.short,
    plural: c.plural,
    work: c.occupation,
    place: c.place,
    age: c.age,
    before: { income: fmt(was.income), housing_per_month: fmt(was.housing), tenure: was.tenure, job: was.job, hospital_wait_weeks: was.wait },
    now: { income: fmt(now.income), housing_per_month: fmt(now.housing), tenure: now.tenure, job: now.job, hospital_wait_weeks: now.wait, savings: fmt(now.savings), mood_toward_government: moodLabel(now.mood) },
    life_events: log.life.map((l) => `${l.kind}: ${l.label}`),
    drivers: log.drivers,
    possibly_relevant: relevant,
    avoid_repeating: c.log.filter((l) => l.year < log.year && l.text).slice(-3).map((l) => l.text),
  };
}

/** One fast call for all five; runs in parallel with the front pages. Falls back to templates. */
export async function writeCitizenUpdates(r: YearResults): Promise<void> {
  const g = getGame();
  const st = g.sys.citizens as CitizensState | undefined;
  if (!st) return;
  const rows = st.list.map((c) => ({ c, log: c.log.find((l) => l.year === r.year) })).filter((x): x is { c: Citizen; log: CitizenLog } => !!x.log && !x.log.text);
  if (!rows.length) return;
  usePending.getState().add(r.year);
  try {
    const { data } = await withFallback(
      () =>
        api<{ updates: { id: string; text: string }[] }>('/ext/people/citizens', {
          country: g.country.name,
          year: r.year,
          currency: g.country.currency,
          decisions_this_year: r.reviews.map((d) => d.summary),
          events_this_year: g.events.filter((e) => e.year === r.year).map((e) => `${e.title} (response: ${e.resolved?.text ?? 'none'})`),
          economy: { growth: r.after.gdp_growth, unemployment: r.after.unemployment, inflation: r.after.inflation, house_prices: r.after.house_prices },
          citizens: rows.map((x) => citizenPayload(x.c, x.log, g, r)),
        }),
      () => ({ updates: [] }),
    );
    const fmt = cashFormatter(g.country);
    update((s) => {
      const cs = s.sys.citizens as CitizensState | undefined;
      if (!cs) return;
      for (const c of cs.list) {
        const log = c.log.find((l) => l.year === r.year);
        if (!log || log.text) continue;
        const ai = data.updates.find((u) => u.id === c.id)?.text?.trim();
        log.text = ai || fallbackText(c, log, fmt);
        log.ai = !!ai;
      }
    });
  } finally {
    usePending.getState().drop(r.year);
  }
}
