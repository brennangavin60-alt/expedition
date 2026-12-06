// Speeches, named outlets, press conferences and voice input.
import { registerScreen, registerSlot } from '../../ui/slots';
import { BudgetSpeechOffer, OutletsPanel, PressRoom } from './Panels';
import { SpeechScreen } from './SpeechScreen';
import './system';

registerScreen({ id: 'speech', component: SpeechScreen });
registerSlot('briefing.side', { id: 'media-press-room', order: 30, component: PressRoom, show: (g) => g.phase === 'government' });
registerSlot('opposition.main', { id: 'media-press-room', order: 30, component: PressRoom });
registerSlot('decisions.review', { id: 'media-budget-speech', order: 30, component: BudgetSpeechOffer });
registerSlot('popularity.main', { id: 'media-outlets', order: 30, component: OutletsPanel });

export { startSpeech, canGive, scoreOffline } from './speech';
export { MicButton, voiceSupported } from './voice';
export { shiftOutlet, outletBrief, relationshipWord } from './outlets';
export { lastNegotiation } from './state';
