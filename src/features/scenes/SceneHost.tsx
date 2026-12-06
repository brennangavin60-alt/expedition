// Shows the scene for the current tab over the map. Entering: the map camera dives into the capital, then the
// scene fades up out of it. Leaving: the scene dissolves and the camera pulls back to the whole country.
import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../../game/state';
import { useMapUi } from '../map/store';
import { CharacterCard, SceneTip, useCalm, useTiming } from './kit';
import { sceneFor, type SceneDef } from './registry';
import { useSceneUi } from './store';
import './scenes.css';
import './index';
import { useStepUpWatch } from './council';

export function useActiveScene(g: GameState, screenId: string): SceneDef | null {
  return sceneFor(g, screenId);
}

export function SceneHost({ g, screenId, narrow }: { g: GameState; screenId: string; narrow: boolean }) {
  useSceneUi((s) => s.rev);
  useStepUpWatch(g, screenId);
  const want = sceneFor(g, screenId);
  const timing = useTiming();
  const calm = useCalm();
  const [shown, setShown] = useState<SceneDef | null>(want);
  const [state, setState] = useState<'in' | 'out' | 'enter'>('in');
  const first = useRef(true);
  const setScene = useMapUi((s) => s.setScene);

  useEffect(() => {
    const id = want?.id ?? null;
    setScene(id);
    useSceneUi.getState().setTip(null);
    if (first.current) {
      first.current = false;
      setShown(want);
      setState('in');
      return;
    }
    if (id === (shown?.id ?? null)) return;
    if (shown) {
      // dissolve the old one, then bring in the new one (or show the map)
      setState('out');
      const t = setTimeout(() => {
        setShown(want);
        setState(want ? 'enter' : 'in');
      }, timing(360));
      return () => clearTimeout(t);
    }
    // map to scene: let the camera start its dive first
    const t = setTimeout(() => {
      setShown(want);
      setState('enter');
    }, timing(560));
    return () => clearTimeout(t);
  }, [want?.id]);

  useEffect(() => {
    if (state !== 'enter') return;
    const t = setTimeout(() => setState('in'), 30);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => () => useMapUi.getState().setScene(null), []);

  if (!shown) return <CharacterCard returnTo={screenId} />;
  const Comp = shown.component;
  return (
    <>
      <div className={`cc-scene is-${state} ${calm ? 'calm' : ''} ${narrow ? 'is-narrow' : ''}`} data-scene={shown.id}>
        <div className="sc-backdrop" aria-hidden />
        <div className="sc-stage">
          <Comp g={g} screenId={screenId} narrow={narrow} />
        </div>
        <span className="sc-tag num" aria-hidden>
          SCENE / {shown.label(g).toUpperCase()}
        </span>
        <div className="sc-vignette" aria-hidden />
      </div>
      <SceneTip />
      <CharacterCard returnTo={screenId} />
    </>
  );
}
