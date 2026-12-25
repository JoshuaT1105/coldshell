import './style.css';
import { Engine } from './core/engine.ts';
import { Store } from './store.ts';
import { Stage } from './world/stage.ts';
import { Timeline } from './world/timeline.ts';

async function start() {
  const st = new Store(await Engine.start()); await st.full();
  const q = new URLSearchParams(location.search), stage = new Stage(document.querySelector<HTMLCanvasElement>('#world')!, (q.get('q') as 'full') ?? 'full', false);
  stage.manual = q.has('shot');
  const { roof } = await import('./world/acts/roof.ts');
  const { coat } = await import('./world/acts/coat.ts'), { grains } = await import('./world/acts/grains.ts'), { eggWall } = await import('./world/acts/eggs.ts');
  stage.add({ from: 0, to: 2, make: () => roof(stage, st) }, { from: 2, to: 3, make: () => coat(stage, st) }, { from: 3, to: 4, make: () => grains(stage, st) }, { from: 4, to: 6, make: () => eggWall(stage, st) });
  const tl = new Timeline(stage, [...document.querySelectorAll<HTMLElement>('main > section')], () => false);
  stage.onframe = (_m, L) => tl.place(L.wordAt);
  stage.resize(innerWidth, innerHeight); await stage.load((stage as any).slots[0]); await document.fonts.ready; tl.layout();
  Object.assign(window, { coldshell: st, coldshellStage: { stage, tl, async ready(T: number) { const s = (stage as any).slotAt(T); await stage.load(s); }, seek(T: number, clock = 3) { const i = Math.floor(T); scrollTo({ top: tl.yAt(i, T - i), behavior: 'instant' }); tl.settle(); stage.moment.clock = clock; stage.step(0); stage.step(0); return tl.T; } }, ready: true });
}
void start();
