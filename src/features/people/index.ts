// Citizens, delivery risk and the story director.
import { registerNav, registerScreen, registerSlot } from '../../ui/slots';
import { CitizensRow } from './CitizenCards';
import { CitizensScreen } from './CitizensScreen';
import { DeliveryPreview, DeliveryTracker } from './DeliveryPanels';
import { StoriesPanel } from './StoriesPanel';
import { watchYears } from './system';

watchYears();

registerScreen({ id: 'citizens', component: CitizensScreen });
registerNav({ id: 'citizens', label: 'Citizens', icon: 'users', order: 15, show: (g) => g.phase !== 'setup' && !!g.sys.citizens });
registerSlot('results.main', { id: 'people-citizens', order: 20, component: CitizensRow, show: (g) => !!g.sys.citizens && !!g.gov.lastResults });
registerSlot('briefing.main', { id: 'people-delivery', order: 40, component: DeliveryTracker });
registerSlot('briefing.side', { id: 'people-stories', order: 40, component: StoriesPanel });
registerSlot('decisions.review', { id: 'people-delivery-preview', order: 40, component: DeliveryPreview });
