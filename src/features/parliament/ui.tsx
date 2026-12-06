import { isHead } from '../../game/selectors';
import { registerNav, registerScreen, registerSlot } from '../../ui/slots';
import { CabinetScreen } from './CabinetScreen';
import { CapitalPanel } from './components';
import './parliament.css';

registerScreen({ id: 'cabinet', component: CabinetScreen });
registerNav({ id: 'cabinet', label: (g) => g.country.titles.cabinet.replace(/^the /i, '').replace(/^\w/, (c) => c.toUpperCase()), icon: 'users', order: 35, show: (g) => g.phase === 'government' && g.gov.inPower && isHead(g) });

const inOffice = (g: { phase: string; gov: { inPower: boolean } }) => g.phase === 'government' && g.gov.inPower;
registerSlot('briefing.side', { id: 'parliament-capital', order: 20, component: CapitalPanel, show: inOffice });
registerSlot('decisions.side', { id: 'parliament-capital', order: 20, component: CapitalPanel, show: inOffice });
