/** Only this adapter's speculative source. Serialise native bridge calls:
 * a late clear for A must not discard a second preload of A after A/B/A. */
export function createPreloadSlot(
  prepare: (uri: string) => Promise<void>,
  release: (uri: string) => Promise<void>,
) {
  let wanted: string | null = null;
  let loaded: string | null = null;
  let pending = Promise.resolve();
  function set(uri: string | null) {
    if (wanted === uri) return pending;
    wanted = uri;
    pending = pending.then(async () => {
      if (loaded && loaded !== wanted) {
        const previous = loaded;
        loaded = null;
        await release(previous).catch(() => undefined);
      }
      const next = wanted;
      if (!next || next === loaded) return;
      try {
        await prepare(next);
        loaded = next;
      } catch {
        if (wanted === next) wanted = null;
      }
    }).catch(() => undefined);
    return pending;
  }
  return set;
}

// The download driver owns the existing network snapshot and data controls.
// Default closed during boot, on web and without a registered driver.
let allowed = () => false;
const revocations = new Set<() => void>();
export function installPreloadGate(read: () => boolean) { allowed = read; }
export function mayPreload() { return allowed(); }
export function checkPreloadGate() {
  if (revocations.size && !allowed()) for (const cancel of revocations) cancel();
}
export function onPreloadRevoked(cancel: () => void) {
  revocations.add(cancel);
  return () => revocations.delete(cancel);
}
