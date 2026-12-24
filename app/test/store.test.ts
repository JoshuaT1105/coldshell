import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(globalThis, { location: { hash: '' }, window: globalThis });
const { Store, SCENES, DEFAULT, encode, decode } = await import('../src/store.ts');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Answers after a random delay and says which recipe, resolution and weather it was asked about. */
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const fake = () => ({
  async solve(r: any, step: number) { await sleep(rnd() * 6); return { tag: `${r.thickness}/${step}` }; },
  async weather(r: any, w: any[], _u: number, _c: number, step: number) { await sleep(rnd() * 6); return [{ surfaceC: r.thickness * 1000 + w[0].airC, power: step }]; },
}) as any;
const thick = (t: number) => ({ ...structuredClone(DEFAULT), thickness: t });

test('a key press (preview and final in one tick) ends on the full solve', async () => {
  for (let i = 0; i < 30; i++) {
    const st = new Store(fake()); st.setRecipe(thick(100 + i), true); st.setRecipe(thick(100 + i), false); await sleep(30);
    assert.equal(st.coarse, false); assert.equal((st.film as any).tag, `${100 + i}/1`);
  }
});
test('any mix of edits and weather changes ends on the last of both', async () => {
  await Promise.all(Array.from({ length: 150 }, async (_, i) => {
    const st = new Store(fake()); let t = 100;
    for (let k = 0; k < 6; k++) { if (rnd() < .5) st.setScene(SCENES[Math.floor(rnd() * 4)]); else st.setRecipe(thick(t = 100 + i * 10 + k), rnd() < .5); await sleep(rnd() * 5); }
    await sleep(330);
    assert.equal(st.coarse, false); if (st.film) assert.equal((st.film as any).tag, `${t}/1`);
    if (!Number.isNaN(st.result.surfaceC)) assert.equal(st.result.surfaceC, st.recipe.thickness * 1000 + st.scene.w.airC);
  }));
});
test('recipe links: round trip, and hostile ones are refused or clamped', () => {
  assert.equal(encode(decode(encode(DEFAULT))!), encode(DEFAULT));
  for (const bad of ['', '400.a.20.70', '4O0.a.20.70.50.0.600.700.160', '400.a.20.70.50.0.600.700.160.0.10.700.160', '400.a.20.70.50.9.600.700.160', '400.a.20.70.50.0.700.700.160.1.700.700.160', '__proto__', 'NaN.a.20.70.50']) assert.equal(decode(bad), null, bad);
  const r = decode('1e99.99.-5.70.0.0.600.99999999.250')!;
  assert.deepEqual([r.thickness, r.air, r.substrate, r.order, r.fillers[0].d50, r.fillers[0].sigma], [1000, .6, 0, .5, 10, 1.6]);
});
test('a damaged link is reported, and a used link does not undo later edits', async () => {
  (globalThis as any).history = { replaceState() { (globalThis as any).location.hash = ''; } };
  (globalThis as any).location.hash = '#r-400.a.20'; assert.equal(new Store(fake()).badLink, true);
  (globalThis as any).location.hash = '#r-200.a.20.70.50.0.600.700.160'; const st = new Store(fake()); assert.equal(st.recipe.thickness, 200);
  st.setRecipe(thick(300)); st.followLink(); assert.equal(st.recipe.thickness, 300);
  (globalThis as any).location.hash = '#r-200.a.20.70.50.0.600.700.160'; st.followLink(); assert.equal(st.recipe.thickness, 200, 'the same link opens again after an edit');
  (globalThis as any).location.hash = '#r-150.a.20.70.50.0.600.700.160'; st.followLink(); assert.equal(st.recipe.thickness, 150); await sleep(40);
});
