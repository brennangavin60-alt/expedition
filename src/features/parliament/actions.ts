// Player actions in the review step. Each runs through update() and recounts the house.
import { api, withFallback } from '../../game/api';
import { signIntoLaw } from '../../game/gov';
import { aiContext, playerParty } from '../../game/selectors';
import { getGame, update } from '../../game/store';
import { toast } from '../../ui/kit';
import { callFavour, forceThrough, keepDeal, overrulePartner, persuade, reshuffle, restoreWhip, setReaction, factionName, type PortfolioKey } from './engine';
import { parliament, type DealKind, type RebelAction } from './state';
import { divideOnPackage } from '../scenes/chamber/division';

export function persuadeRebel(charId: string, action: RebelAction, deal?: DealKind) {
  let outcome: ReturnType<typeof persuade> = { ok: false };
  update((s) => {
    outcome = persuade(s, charId, action, deal);
  });
  if (!outcome.ok) {
    if (outcome.reason) toast(outcome.reason);
    return;
  }
  void fetchReaction(charId, action, outcome.result!.outcome);
}

async function fetchReaction(charId: string, action: RebelAction, outcome: string) {
  const g = getGame();
  const c = g.characters.find((x) => x.id === charId);
  if (!c) return;
  const recent = Object.values(parliament(g).round.handled)
    .flat()
    .map((h) => h.text)
    .slice(-6);
  const { data, offline } = await withFallback(
    () =>
      api<{ line: string }>('/ext/parliament/reaction', {
        context: { country: g.country.name, titles: g.country.titles, party: playerParty(g).name, year: g.year, approval: Math.round(g.approval) },
        rebel: { name: c.name, faction: factionName(g, c.factionId), personality: c.personality, voice: c.voice, ambition: c.ambition },
        action,
        outcome,
        package: (g.gov.preflight?.decisions ?? []).slice(0, 4).map((d) => d.summary),
        avoid_repeating: recent,
      }),
    () => ({ line: '' }),
  );
  if (offline || !data.line?.trim()) return;
  update((s) => setReaction(s, charId, action, data.line.trim()));
}

const run = (fn: (s: ReturnType<typeof getGame>) => { ok: boolean; reason?: string }) => {
  let r: { ok: boolean; reason?: string } = { ok: false };
  update((s) => {
    r = fn(s);
  });
  if (!r.ok && r.reason) toast(r.reason);
  return r.ok;
};

export const forceVote = () => run((s) => forceThrough(s));
export const overrule = (partyId: string) => run((s) => overrulePartner(s, partyId));
export const favour = (target: string) => run((s) => callFavour(s, target));
export const honour = (dealId: string) => run((s) => keepDeal(s, dealId));
export const restore = (charId: string) => update((s) => restoreWhip(s, charId));
export const reshuffleTo = (key: PortfolioKey, charId: string | null) => run((s) => reshuffle(s, key, charId));

/** Sign the package under review. Returns false when no package is waiting. Safe to bind to a key. */
export async function signCurrentPackage(): Promise<boolean> {
  const g = getGame();
  if (g.gov.step !== 'review' || !g.gov.preflight) return false;
  divideOnPackage(g);
  await signIntoLaw();
  return true;
}
