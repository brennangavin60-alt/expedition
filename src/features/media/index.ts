// Speeches, named outlets, press conferences and voice input.
import { registerNav, registerScreen, registerSlot } from '../../ui/slots';
import { MediaScreen } from './MediaScreen';
import { BudgetSpeechOffer, OutletsPanel, PressRoom } from './Panels';
import { SpeechScreen } from './SpeechScreen';
import './system';

registerScreen({ id: 'speech', component: SpeechScreen });
registerScreen({ id: 'media', component: MediaScreen });
registerNav({ id: 'media', label: 'Media', icon: 'paper', order: 45, show: (g) => g.phase !== 'setup' });
registerSlot('briefing.side', { id: 'media-press-room', order: 30, component: PressRoom, show: (g) => g.phase === 'government' });
registerSlot('opposition.main', { id: 'media-press-room', order: 30, component: PressRoom });
registerSlot('decisions.review', { id: 'media-budget-speech', order: 30, component: BudgetSpeechOffer });
registerSlot('popularity.main', { id: 'media-outlets', order: 30, component: OutletsPanel });

export { startSpeech, canGive, scoreOffline } from './speech';
export { MicButton, voiceSupported } from './voice';
export { shiftOutlet, outletBrief, relationshipWord } from './outlets';
export { lastNegotiation } from './state';
