// Back handling for pages and sheets.
//
// Every page or sheet that opens adds one browser history entry ("layer").
// Closing always goes through history.back(), so the in-app back button, the
// Android back button, the browser's back and Escape all take the same path:
// popstate -> the top layer's onPop() closes it.

const layers = []; // { onPop, owner }
let skipPops = 0;
// History entries left over from before a reload belong to no open layer.
const SESSION = Math.random().toString(36).slice(2);

export function pushLayer(onPop, owner = null) {
  layers.push({ onPop, owner });
  history.pushState({ orbit: SESSION, depth: layers.length }, '');
}

export function back() {
  if (layers.length) history.back();
}

// Close the top layer, then run fn once that has happened (for example to
// open a sheet from a menu without the two racing each other).
const afterPop = [];
export function backThen(fn) {
  if (!layers.length) return fn();
  afterPop.push(fn);
  history.back();
}

window.addEventListener('popstate', (e) => {
  if (skipPops > 0) {
    skipPops--;
    return;
  }
  const depth = e.state?.orbit === SESSION ? e.state.depth : 0;
  while (layers.length > depth) layers.pop().onPop();
  afterPop.splice(0).forEach((fn) => fn());
});

// Switching tabs: the tab you leave keeps its open pages, but its history
// entries are taken off, so Back never closes a page you can't see.
// Returns what was taken off; give it to restoreLayers() when you come back.
export function stashLayers(owner) {
  let n = 0;
  while (n < layers.length && layers[layers.length - 1 - n].owner === owner) n++;
  if (!n) return [];
  const taken = layers.splice(layers.length - n, n);
  skipPops++;
  history.go(-n);
  return taken;
}

export function restoreLayers(taken) {
  for (const l of taken) pushLayer(l.onPop, l.owner);
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
