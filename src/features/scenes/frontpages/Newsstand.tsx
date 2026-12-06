// The newsstand: every outlet's front page side by side under a street lamp, one year at a time.
import { useMemo, useState } from 'react';
import type { FrontPage, Newspaper } from '../../../../shared/types';
import { Modal } from '../../../ui/kit';
import { KIND_LABEL, relationshipWord } from '../../media/outlets';
import { frontPageYears } from '../../media/state';
import { SceneTitle, useCalm } from '../kit';
import { registerScene, type SceneProps } from '../registry';
import './frontpages.css';

type Look = 'tabloid' | 'broadsheet' | 'business' | 'screen';

function lookOf(n: Newspaper): Look {
  if (n.kind === 'broadcaster' || n.kind === 'online') return 'screen';
  if (n.kind === 'tabloid' || n.slant === 'tabloid') return 'tabloid';
  if (n.slant === 'business') return 'business';
  return 'broadsheet';
}

const relTone = (r: number) => (r >= 15 ? 'pos' : r <= -15 ? 'neg' : 'mid');
const signed = (r: number) => (r > 0 ? `+${r}` : String(r));

/** One front page, drawn from its text. `full` is the readable size used in the dialog. */
function Sheet({ paper, page, year, country, full }: { paper: Newspaper; page?: FrontPage; year: number; country: string; full?: boolean }) {
  const look = lookOf(paper);
  const cls = `fp-sheet look-${look} ${full ? 'is-full' : ''} slant-${paper.slant}`;
  if (!page) {
    return (
      <div className={`${cls} is-empty`}>
        <header className="fp-mast">
          <span className="fp-name">{paper.name}</span>
        </header>
        <p className="fp-none">No edition yet</p>
      </div>
    );
  }
  return (
    <article className={cls}>
      <header className="fp-mast">
        {look === 'screen' && <span className="fp-live num">{paper.kind === 'broadcaster' ? 'ON AIR' : 'LIVE'}</span>}
        <span className="fp-name">{paper.name}</span>
        <span className="fp-meta num">
          {country} · {year + 1}
        </span>
      </header>
      <h3 className="fp-head">{page.headline}</h3>
      {page.standfirst && <p className="fp-stand">{page.standfirst}</p>}
      {full && page.body && <p className="fp-body">{page.body}</p>}
      {page.secondary.length > 0 && (
        <ul className="fp-side">
          {(full ? page.secondary : page.secondary.slice(0, 2)).map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

function Rel({ paper }: { paper: Newspaper }) {
  const r = paper.relationship ?? 0;
  return (
    <div className={`fp-rel tone-${relTone(r)}`} role="meter" aria-label={`Standing with ${paper.name}`} aria-valuemin={-100} aria-valuemax={100} aria-valuenow={r}>
      <div className="fp-rel-track">
        <i style={{ left: `${r >= 0 ? 50 : 50 + r / 2}%`, width: `${Math.abs(r) / 2}%` }} />
        <b />
      </div>
      <span className="fp-rel-n num">{signed(r)}</span>
      <span className="fp-rel-w">{relationshipWord(r)}</span>
    </div>
  );
}

function Newsstand({ g, narrow }: SceneProps) {
  const calm = useCalm();
  const years = useMemo(() => frontPageYears(g), [g.frontPages, g.sys.media, g.gov.lastResults?.year, g.year]);
  const [pick, setPick] = useState<number | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const idx = pick !== null && pick < years.length ? pick : years.length - 1;
  const cur = years[idx];
  const year = cur?.year ?? g.gov.lastResults?.year ?? g.year;
  const pageOf = (id: string) => cur?.pages.find((p) => p.paperId === id);
  const papers = g.newspapers;
  const openPaper = papers.find((p) => p.id === open);

  const scrub = (
    <nav className="fp-years" aria-label="Edition year">
      <button type="button" className="fp-step" disabled={idx <= 0} onClick={() => setPick(idx - 1)} aria-label="Earlier year">
        ‹
      </button>
      <div className="fp-year-track">
        {years.length === 0 ? (
          <span className="faint num">No editions yet</span>
        ) : (
          years.map((y, i) => (
            <button key={y.year} type="button" className={`fp-year num ${i === idx ? 'is-on' : ''}`} aria-pressed={i === idx} onClick={() => setPick(i)}>
              {y.year + 1}
            </button>
          ))
        )}
      </div>
      <button type="button" className="fp-step" disabled={idx >= years.length - 1} onClick={() => setPick(idx + 1)} aria-label="Later year">
        ›
      </button>
    </nav>
  );

  return (
    <div className={`fp ${calm ? 'is-calm' : ''} ${narrow ? 'is-narrow' : ''}`}>
      <SceneTitle kicker="The press" title="Newsstand" sub={`${papers.length} outlets. Open a paper to read it; your standing with each sits under it.`} />
      {narrow ? (
        <ul className="sc-list fp-list">
          {papers.map((p) => {
            const pg = pageOf(p.id);
            const r = p.relationship ?? 0;
            return (
              <li key={p.id}>
                <button type="button" className="fp-list-btn" onClick={() => setOpen(p.id)} aria-label={`Read ${p.name}`}>
                  <span className="fp-list-name">{p.name}</span>
                  <span className="fp-list-head">{pg ? pg.headline : 'No edition yet'}</span>
                </button>
                <span className={`num fp-list-rel tone-${relTone(r)}`}>{signed(r)}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="fp-stand-wrap">
          <div className="fp-rack" key={year}>
            {papers.map((p, i) => {
              const pg = pageOf(p.id);
              return (
                <div key={p.id} className="fp-slot" style={{ ['--i' as string]: i, ['--flick' as string]: `${(i * 1.7) % 5}s` }}>
                  <span className="fp-lamp" aria-hidden />
                  <button
                    type="button"
                    className="fp-paper"
                    onClick={() => setOpen(p.id)}
                    aria-label={pg ? `Read ${p.name}, ${year + 1}: ${pg.headline}` : `${p.name}: no edition yet`}
                    disabled={!pg}
                  >
                    <Sheet paper={p} page={pg} year={year} country={g.country.name} />
                  </button>
                  <div className="fp-shelf" aria-hidden />
                  <div className="fp-under">
                    <span className="fp-kind num">
                      {KIND_LABEL[p.kind ?? 'broadsheet']} · {p.slant === 'tabloid' ? 'populist' : p.slant}
                    </span>
                    <Rel paper={p} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="fp-kerb" aria-hidden />
        </div>
      )}
      {scrub}
      {openPaper && (
        <Modal open onClose={() => setOpen(null)} title={`${openPaper.name} · ${year + 1}`} width={780}>
          <Sheet paper={openPaper} page={pageOf(openPaper.id)} year={year} country={g.country.name} full />
          <div className="fp-modal-rel">
            <span className="eyebrow">Your standing</span>
            <Rel paper={openPaper} />
          </div>
        </Modal>
      )}
    </div>
  );
}

registerScene({ id: 'frontpages', label: () => 'Newsstand', match: (_g, screenId) => screenId === 'media', component: Newsstand });
