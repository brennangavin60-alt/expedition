import { registerNav, registerScreen, registerSlot } from '../../ui/slots';
import { inOffice } from './common';
import { DiplomacyScreen } from './DiplomacyScreen';
import { openIssues } from './diplomacy';
import { DiplomacyNudge, PressurePanel, ReferendumNudge, ReferendumResult } from './panels';
import { activeReferendum } from './referendum';
import { ReferendumScreen } from './ReferendumScreen';
import { SocietyScreen } from './SocietyScreen';

registerScreen({ id: 'diplomacy', component: DiplomacyScreen });
registerScreen({ id: 'society', component: SocietyScreen });
registerScreen({ id: 'referendum', component: ReferendumScreen });

registerNav({ id: 'diplomacy', label: 'Diplomacy', icon: 'handshake', order: 55, show: inOffice, badge: (g) => (openIssues(g).length ? String(openIssues(g).length) : undefined) });
registerNav({
  id: 'society',
  label: 'Society',
  icon: 'megaphone',
  order: 57,
  show: inOffice,
  badge: (g) => {
    const n = g.protests.filter((p) => p.active && p.year === g.year).length + g.donations.filter((d) => d.status === 'offered').length;
    return n ? String(n) : undefined;
  },
});
registerNav({ id: 'referendum', label: 'Referendum', icon: 'vote', order: 59, show: inOffice, badge: (g) => (activeReferendum(g) ? '1' : undefined) });

registerSlot('briefing.side', { id: 'world-referendum', order: 28, component: ReferendumNudge, show: inOffice });
registerSlot('decisions.side', { id: 'world-diplomacy', order: 32, component: DiplomacyNudge, show: inOffice });
registerSlot('decisions.side', { id: 'world-pressure', order: 34, component: PressurePanel, show: inOffice });
registerSlot('results.main', { id: 'world-referendum-result', order: 25, component: ReferendumResult, show: (g) => inOffice(g) && g.referendums.some((r) => r.phase === 'done' && r.year === g.gov.lastResults?.year) });
