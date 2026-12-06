/**
 * Feature modules. Each registers its game systems (src/game/systems.ts) and UI
 * (src/ui/slots.tsx) at import time, so this file must be imported before the app renders.
 */
import './economy';
import './parliament';
import './people';
import './elections';
import './media';
import './world';
import './meta';
import { useStore } from '../game/store';
import { ensureDefaults } from '../game/systems';

// The save is hydrated when the store module first loads, possibly before the systems above
// registered; run their init() over the loaded game now.
const loaded = useStore.getState().game;
if (loaded) useStore.setState({ game: ensureDefaults(structuredClone(loaded)) });
