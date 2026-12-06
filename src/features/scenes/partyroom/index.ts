import { core } from '../../../game/coreState';
import { playerParty } from '../../../game/selectors';
import { registerScene } from '../registry';
import { PartyRoom } from './PartyRoom';

registerScene({
  id: 'partyroom',
  label: (g) => `${playerParty(g).short} party room`,
  match: (g, s) => s === 'party' || (!!g.gov.challengeDue && (s === 'briefing' || s === 'opposition')) || !!core(g).contest,
  priority: 5,
  component: PartyRoom,
});
