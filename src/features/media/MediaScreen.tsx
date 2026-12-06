// The Media tab's page: outlets, the press room and every year's front-page headlines. The newsstand scene sits beside it.
import { useGame } from '../../game/store';
import { Empty, Panel } from '../../ui/kit';
import { OutletsPanel, PressRoom } from './Panels';
import { frontPageYears } from './state';
import './media.css';

export function MediaScreen() {
  const g = useGame();
  const years = frontPageYears(g).reverse();
  const ruling = g.phase === 'government' || g.phase === 'opposition';
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">The press</div>
          <h1>Media</h1>
          <p className="sub">Each outlet's latest front page, how it treats you, and the press room. Open the newsstand pages to read them in full.</p>
        </div>
      </div>
      <div className="md-col">
        <OutletsPanel />
        {ruling && <PressRoom />}
        <Panel eyebrow="Archive" title="Front pages by year">
          {years.length === 0 ? (
            <Empty>No front pages yet. They appear after the first year's results.</Empty>
          ) : (
            <div className="md-archive">
              {years.map((y) => (
                <section key={y.year}>
                  <div className="eyebrow num">{y.year + 1} editions</div>
                  <ul className="md-log">
                    {y.pages.map((p) => (
                      <li key={p.paperId}>
                        <span>
                          <strong>{p.paper}</strong> <span className="faint">{p.headline}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
