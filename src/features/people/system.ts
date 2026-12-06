import { INDICATOR_META } from '../../../shared/types';
import { clamp, round } from '../../engine/rng';
import { addEffect, addGroupDeltas, addScandal, registerSystem } from '../../game/systems';
import type { GameState } from '../../game/state';
import { getGame, update, useStore } from '../../game/store';
import { writeCitizenUpdates } from './ai';
import { advanceCitizens, cashFormatter, fallbackText, initialCitizens, moodLabel } from './citizens';
import { activeProgrammes, failuresForContext, initDelivery, registerProgrammes, syncOverruns } from './delivery';
import { activeStories, directorOf, initDirector, prepareYear } from './director';
import type { CitizensState } from './types';

export const citizensOf = (s: GameState) => s.sys.citizens as CitizensState | undefined;

/**
 * Citizens' mood is deliberately not fed back into approval: it is computed from the same
 * indicators and group approval the model already uses, so adding it would count them twice.
 */
registerSystem({
  id: 'people',

  init(s) {
    if (!s.country) return;
    s.sys.citizens ??= initialCitizens(s);
    initDelivery(s);
    initDirector(s);
  },

  preStep(s, ctx) {
    if (ctx.kind !== 'player') return;
    prepareYear(s);
    registerProgrammes(s, ctx.reviews, ctx.year);

    // labelled one-off losses from programmes that failed last year
    for (const p of initDelivery(s).programmes) {
      for (const e of p.pending) addEffect(ctx, e.indicator, e.value, e.label, 'event');
      p.pending = [];
    }
    syncOverruns(s);

    // storyline beats that became events this year
    const d = directorOf(s);
    for (const b of d.beats) {
      if (b.year !== ctx.year || !b.shown || b.response !== undefined) continue;
      const ev = s.events.find((e) => e.year === ctx.year && e.kind === b.eventKind);
      b.response = ev?.resolved?.choice ?? 'none';
      const silent = b.response === 'none';
      if (b.scandal) addScandal(ctx, round(b.scandal * (silent ? 1.25 : 1), 2), b.hint.title);
      if (b.groups && Object.keys(b.groups).length) addGroupDeltas(ctx, b.hint.title, b.groups);
      ctx.notes.push(`${b.label}: ${b.hint.title}`);
    }
    // delivery problems cost approval with a long tail of "not delivered" stories
    for (const p of initDelivery(s).programmes) if (p.statusYear === ctx.year && (p.status === 'over_budget' || p.status === 'failed')) ctx.notes.push(`${p.summary}: ${p.history[p.history.length - 1].note}.`);
  },

  postStep(s, ctx) {
    if (ctx.kind !== 'player' || !ctx.after) return;
    advanceCitizens(s, ctx.year, ctx.after, ctx.before, false);
    const d = directorOf(s);
    for (const b of d.beats) {
      if (b.year !== ctx.year || b.response === undefined) continue;
      const engaged = b.response !== 'none';
      if (b.unity) s.gov.partyUnity = clamp(s.gov.partyUnity + b.unity * (engaged ? 0.6 : 1), 5, 95);
      if (b.coalition) s.gov.coalitionStability = clamp(s.gov.coalitionStability + (engaged ? -b.coalition * 0.5 : b.coalition), 0, 100);
      if (b.trust) s.player.ratings.trust = clamp(s.player.ratings.trust + b.trust, 5, 95);
    }
    // anything that happened to the citizens is recorded in the timeline once
    const cs = citizensOf(s);
    for (const c of cs?.list ?? []) {
      const log = c.log.find((l) => l.year === ctx.year);
      for (const l of log?.life ?? []) if (l.kind === 'emigrated' || l.kind === 'lost_business' || l.kind === 'turned_on_you') s.timeline.push({ t: s.t, label: String(ctx.year), title: `${c.short}: ${l.label.toLowerCase()}`, detail: `${c.name}, ${c.occupation}, ${c.place}.`, kind: 'event' });
    }
  },

  onNewYear(s) {
    prepareYear(s);
  },

  async afterSign(results) {
    await writeCitizenUpdates(results);
  },

  context(s) {
    const cs = citizensOf(s);
    const fails = failuresForContext(s);
    const stories = activeStories(s).map((x) => `${x.title}: ${x.summary}`);
    const out: Record<string, unknown> = {};
    if (fails.length) out.delivery_failures = fails;
    if (stories.length) out.developing_stories = stories.slice(0, 4);
    const angry = cs?.list.filter((c) => c.now.mood < -30 || c.now.job === 'abroad').map((c) => `${c.short} (${c.occupation}, ${c.place}): ${c.now.job === 'abroad' ? 'has emigrated' : moodLabel(c.now.mood).toLowerCase()}`);
    if (angry?.length) out.citizens_struggling = angry.slice(0, 3);
    return out;
  },
});

// Career and opposition years have no signed budget, so citizens get a short update when the year turns.
let busy = false;
export function watchYears() {
  useStore.subscribe((st) => {
    const g = st.game;
    if (busy || !g || g.phase === 'government' || g.phase === 'setup' || g.phase === 'ended') return;
    const cs = citizensOf(g);
    if (!cs || g.year - 1 <= cs.processed) return;
    busy = true;
    queueMicrotask(() => {
      try {
        update((s) => {
          const c2 = citizensOf(s);
          if (!c2 || s.year - 1 <= c2.processed) return;
          const year = s.year - 1;
          const prevRec = s.history.find((h) => h.year === year - 1);
          advanceCitizens(s, year, s.indicators, prevRec?.indicators ?? s.indicators, true);
          const fmt = cashFormatter(s.country);
          for (const c of c2.list) {
            const log = c.log.find((l) => l.year === year);
            if (log && !log.text) log.text = fallbackText(c, log, fmt);
          }
        });
      } finally {
        busy = false;
      }
    });
  });
}

export { INDICATOR_META, activeProgrammes, getGame };
