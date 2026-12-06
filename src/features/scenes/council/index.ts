import { registerScene } from '../registry';
import { ArrivalChamber, CouncilChamber, councilDivision, isCouncillorView, stepUpPhase } from './CouncilChamber';

registerScene({
  id: 'council',
  label: (g) => g.country.titles.council,
  priority: 4,
  match: (g, s) => stepUpPhase() === 'council' || councilDivision() || (s === 'career' && isCouncillorView(g) && !stepUpPhase()),
  component: CouncilChamber,
});

// the step up: after the council chamber and the map, the national chamber with the player's new seat
registerScene({
  id: 'arrival',
  label: (g) => g.country.titles.legislature,
  priority: 9,
  match: () => stepUpPhase() === 'chamber',
  component: ArrivalChamber,
});

export { councilVoteNow, useStepUpWatch } from './CouncilChamber';
