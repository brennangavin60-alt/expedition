import { useGame } from '../../game/store';
import { Empty, Panel, Tag } from '../../ui/kit';
import { activeStories } from './director';
import type { StoryKind } from './types';
import './people.css';

const KIND: Record<StoryKind, string> = { rival: 'Rival', scandal: 'Scandal', callback: 'Old decision', coalition: 'Coalition', delivery: 'Delivery' };
const MAX_STAGE: Record<StoryKind, number> = { rival: 3, scandal: 2, callback: 1, coalition: 3, delivery: 3 };

export function StoriesPanel() {
  const g = useGame();
  const list = activeStories(g).sort((a, b) => b.lastBeatYear - a.lastBeatYear).slice(0, 5);
  return (
    <Panel eyebrow="Running across the years" title="Developing stories">
      {list.length === 0 ? (
        <Empty>No storylines yet. Rivals, scandals, coalition partners and old decisions build over several years.</Empty>
      ) : (
        <ul className="pp-story">
          {list.map((s) => (
            <li key={s.id}>
              <div className="pp-story-top">
                <Tag>{KIND[s.kind]}</Tag>
                <span className="pp-stage" role="img" aria-label={`Stage ${s.stage} of ${MAX_STAGE[s.kind]}`}>
                  {Array.from({ length: MAX_STAGE[s.kind] }, (_, i) => (
                    <i key={i} className={i < s.stage ? 'is-on' : ''} />
                  ))}
                </span>
              </div>
              <strong>{s.title}</strong>
              <span className="muted" style={{ fontSize: 13 }}>
                {s.summary}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
