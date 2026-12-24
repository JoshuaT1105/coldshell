import { Kernel } from './kernel.ts';
let kernel: Kernel;
self.onmessage = async (e: MessageEvent) => {
  const { id, op, args } = e.data;
  try {
    let v: unknown = null;
    if (op === 'load') kernel = await Kernel.load(args[0], args[1]);
    else v = (kernel as unknown as Record<string, (...a: unknown[]) => unknown>)[op](...args);
    self.postMessage({ id, v });
  } catch (err) { self.postMessage({ id, err: err instanceof Error ? err.message : String(err) }); }
};
