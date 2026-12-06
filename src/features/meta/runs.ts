import type { FlagSpec } from '../../../shared/types';
import { getLegacy, gradeFor, legacyScore } from '../../game/legacy';
import { playerParty } from '../../game/selectors';
import type { GameState } from '../../game/state';

const KEY = 'mandate.runs.v1';

/** A completed career, kept apart from the save so it survives starting over. */
export interface RunRecord {
  id: string;
  finishedAt: number;
  player: string;
  country: string;
  flag: FlagSpec;
  startYear: number;
  endYear: number;
  mode: string;
  party: string;
  partyColor: string;
  office: string;
  grade: string;
  title: string;
  verdict: string;
  epitaph: string;
  best: string[];
  worst: string[];
  score: number;
  approval: number;
  yearsInPower: number;
  elections: number;
  difficulty: string;
  daily?: string;
  achievements: string[];
  endReason?: string;
}

export function loadRuns(): RunRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? (raw as RunRecord[]) : [];
  } catch {
    return [];
  }
}

function store(list: RunRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    /* storage full or blocked */
  }
}

/** Upserts the run for this game; called whenever a legacy report is written. */
export function recordRun(g: GameState) {
  const report = getLegacy(g);
  if (!report) return;
  const pp = playerParty(g);
  const sc = legacyScore(g);
  const rec: RunRecord = {
    id: g.id,
    finishedAt: Date.now(),
    player: g.player.name,
    country: g.country.name,
    flag: g.country.flag,
    startYear: g.country.startYear,
    endYear: g.ended?.year ?? g.year,
    mode: g.mode,
    party: pp.name,
    partyColor: pp.color,
    office: g.office,
    grade: report.grade || gradeFor(sc.total),
    title: report.title,
    verdict: report.verdict,
    epitaph: report.epitaph,
    best: report.best.slice(0, 2).map((b) => b.summary),
    worst: report.worst.slice(0, 2).map((b) => b.summary),
    score: Math.round(sc.total),
    approval: Math.round(g.approval),
    yearsInPower: g.gov.yearsInPower,
    elections: g.elections.filter((e) => e.kind === 'general').length,
    difficulty: g.difficulty,
    daily: g.daily,
    achievements: g.achievements.map((a) => a.label),
    endReason: g.ended?.reason,
  };
  const list = loadRuns().filter((r) => r.id !== rec.id);
  store([rec, ...list]);
}

export function clearRuns() {
  store([]);
}
