import { useMemo } from 'react';
import './map.css';
import type { GameState } from '../../game/state';
import { LENSES, lensById, type LensId, type RGB } from './lenses';
import { useMapUi } from './store';
import { currentLocalPolling } from '../elections/campaign';

const css = (c: RGB) => `rgb(${c.map((x) => Math.round(x)).join(',')})`;

const QUICK: LensId[] = ['approval', 'vote', 'unemployment', 'housing'];

/** Four quick lenses and a dropdown with the rest. */
export function LensBar({ g }: { g: GameState }) {
  const lens = useMapUi((s) => s.lens);
  const setLens = useMapUi((s) => s.setLens);
  const has = (id: string) => (id === 'citizens' ? !!g.sys?.citizens : true);
  return (
    <div className="mp-lenses">
      <div className="mp-quick" role="group" aria-label="Map shows">
        {QUICK.map((id) => (
          <button key={id} type="button" aria-pressed={lens === id} className={`mp-lens ${lens === id ? 'is-on' : ''}`} onClick={() => setLens(id, true)}>
            {lensById(id).short}
          </button>
        ))}
      </div>
      <select className="select mp-select" aria-label="Map shows" value={lens} onChange={(e) => setLens(e.target.value as LensId, true)}>
        {LENSES.filter((l) => has(l.id)).map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Legend({ g }: { g?: GameState }) {
  const lens = lensById(useMapUi((s) => s.lens));
  const ends = (g && lens.legendFor?.(g)) || lens.legend;
  const leaders = useMemo(() => {
    if (!g || lens.id !== 'vote') return [];
    try {
      // seats are coloured individually, so list the leader of every seat
      const ids = new Set(Object.values(currentLocalPolling(g)).map((s) => Object.entries(s).sort((a, b) => b[1] - a[1])[0]?.[0]));
      return g.parties.filter((p) => ids.has(p.id));
    } catch {
      return [];
    }
  }, [g, lens.id]);
  return (
    <div className="mp-legend">
      <div className="mp-legend-head">
        <strong>{lens.label}</strong>
        {lens.estimate && <span className="faint">estimate</span>}
      </div>
      {lens.id === 'vote' ? (
        <ul className="mp-parties">
          {leaders.map((p) => (
            <li key={p.id}>
              <i style={{ background: p.color }} />
              {p.short}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="mp-ramp" style={{ background: `linear-gradient(90deg, ${lens.legend.ramp().map(css).join(', ')})` }} />
          <div className="spread mp-ramp-lbl">
            <span>{ends.lo}</span>
            <span>{ends.hi}</span>
          </div>
        </>
      )}
      <p className="mp-note">{lens.note}</p>
    </div>
  );
}

/** What is under the cursor, or the selected region. */
export function RegionCard({ g }: { g: GameState }) {
  const hover = useMapUi((s) => s.hover);
  const selected = useMapUi((s) => s.selected);
  const lensId = useMapUi((s) => s.lens);
  const declared = useMapUi((s) => s.declared);
  const select = useMapUi((s) => s.select);
  const regionId = hover?.regionId ?? selected;
  const lens = lensById(lensId);
  const readings = useMemo(() => {
    try {
      return lens.regions(g);
    } catch {
      return {};
    }
  }, [g, lensId]);
  if (!regionId) return null;
  const region = g.country.regions.find((r) => r.id === regionId);
  if (!region) return null;
  const marker = hover?.markerId ? lens.markers?.(g).find((m) => m.id === hover.markerId) : undefined;
  const reading = readings[regionId];
  const approval = g.regions[regionId];
  const protests = (g.protests ?? []).filter((p) => p.regionId === regionId && p.year >= g.year - 1);
  const citizens = ((g.sys?.citizens as { list?: { id: string; name: string; regionId: string; occupation: string }[] } | undefined)?.list ?? []).filter((c) => c.regionId === regionId);
  const cell = hover?.cellId ? (g.pendingElection?.constituencies ?? []).find((c) => c.id === hover.cellId) : undefined;
  const seatName = cell?.name ?? hover?.cellName ?? hover?.cellId;
  const winner = cell && declared?.[cell.id] ? g.parties.find((p) => p.id === declared[cell.id]) : undefined;
  const pinned = !hover && selected;
  // keep the card clear of the docked page: flip to the cursor's left when it would run under it
  const edge = document.querySelector('.cc-dock')?.getBoundingClientRect().left ?? window.innerWidth;
  const style = hover ? { left: hover.x + 18 + 290 > edge ? Math.max(8, hover.x - 298) : hover.x + 18, top: Math.max(8, hover.y - 20) } : undefined;
  return (
    <div className={`mp-card ${pinned ? 'is-pinned' : ''}`} style={style} role="status">
      <div className="mp-card-kind">{seatName ? 'Constituency' : 'Region'}</div>
      <div className="mp-card-name">{marker ? marker.label : seatName ? `${seatName}` : region.name}</div>
      {marker ? (
        <p className="mp-card-detail">{marker.detail}</p>
      ) : (
        <>
          {reading && (
            <div className="mp-card-big num">
              {reading.text}
            </div>
          )}
          {winner && <div className="mp-card-row">Declared: <strong style={{ color: winner.color }}>{winner.name}</strong></div>}
          <div className="mp-card-grid num">
            <span>Approval</span>
            <strong>{approval !== undefined ? `${approval.toFixed(0)}%` : '–'}</strong>
            <span>Population</span>
            <strong>{(g.country.population * region.pop).toFixed(g.country.population * region.pop < 10 ? 1 : 0)}m</strong>
            <span>Urban</span>
            <strong>{Math.round(region.urban * 100)}%</strong>
            {protests.length > 0 && (
              <>
                <span>Unrest</span>
                <strong className="neg">{protests.length} this year</strong>
              </>
            )}
          </div>
          {citizens.length > 0 && <div className="mp-card-row faint">Home to {citizens.map((c) => c.name).join(', ')}</div>}
        </>
      )}
      {pinned && (
        <button className="mp-card-x" onClick={() => select(null)} aria-label="Close region">
          ×
        </button>
      )}
    </div>
  );
}

export function MapControls() {
  const frame = useMapUi((s) => s.frame);
  return (
    <div className="mp-controls">
      <button onClick={frame} title="Show the whole country" aria-label="Show the whole country">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
    </div>
  );
}
