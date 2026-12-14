// A sample owns audio only until the next real transport command. Waiting for
// native "playing" notifications instead would allow a short overlap.
let active: (() => void) | undefined;

export function interruptPreview() {
  const stop = active;
  active = undefined;
  stop?.();
}

export function registerPreview(stop: () => void) {
  interruptPreview();
  active = stop;
  return () => { if (active === stop) active = undefined; };
}
