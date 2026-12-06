import { registerNav, registerScreen, registerSlot } from '../../ui/slots';
import { CampaignScreen } from './CampaignScreen';
import { PromisePanel, PromisesScreen } from './PromisesScreen';
import { Compass } from './Compass.tsx';
import { Panel } from '../../ui/kit';
import { useGame } from '../../game/store';
import './elections.css';

registerScreen({ id: 'campaign', component: CampaignScreen });
registerScreen({ id: 'promises', component: PromisesScreen });

registerNav({
  id: 'promises',
  label: 'Promises',
  icon: 'check',
  order: 45,
  show: (g) => g.gov.pledges.length > 0 || g.decisions.length >= 3,
  badge: (g) => {
    const broken = g.gov.pledges.filter((p) => p.status === 'broken').length;
    return broken ? String(broken) : undefined;
  },
});

registerSlot('popularity.main', { id: 'elections-promises', order: 40, component: PromisePanel, show: (g) => g.gov.pledges.length > 0 });

function RecordPanel() {
  const g = useGame();
  return (
    <Panel eyebrow="Record against rhetoric" title="What you said and what you did">
      <Compass g={g} />
    </Panel>
  );
}
registerSlot('popularity.main', { id: 'elections-compass', order: 41, component: RecordPanel, show: (g) => g.decisions.length >= 2 });
