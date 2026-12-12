/** Keep the storage helpers independent of session boot and the API client. */
let owner: string | null = null;
const listeners = new Set<() => void>();

export function setAccountScope(id: string | null): void {
  if (owner === id) return;
  owner = id;
  for (const listener of listeners) listener();
}

export function onAccountChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function accountKey(base: string): string | null {
  return owner ? base + "." + encodeURIComponent(owner) : null;
}
