/**
 * Acessor do módulo nativo `OmsSurfaces`. Nunca lança: uma superfície que
 * falha não pode partir a reprodução.
 *
 * Os dados vão em JSON (uma string) para o Swift os descodificar com
 * Codable nas mesmas structs que a extensão dos widgets usa.
 */
import { requireOptionalNativeModule } from "expo";

export interface SurfaceCapabilities {
  /** NSSupportsLiveActivities no Info.plist e o utilizador não as desligou. */
  liveActivities: boolean;
  /** Há App Group (entitlement) para partilhar dados com os widgets. */
  widgets: boolean;
  /** O Info.plist declara a cena do CarPlay. */
  carPlay: boolean;
}

export interface CarPlayActionEvent {
  /** Lista onde se tocou ("queue", "liked", "playlists", "playlist:<id>"). */
  listId: string;
  itemId: string;
  /** Para navegar: a app responde com resolveCarPlayList(requestId, ...). */
  requestId: string;
}

interface Subscription {
  remove(): void;
}

interface NativeModule {
  getCapabilities(): SurfaceCapabilities;
  startOrUpdateJamActivity(attributesJson: string, stateJson: string): Promise<boolean>;
  endJamActivities(): Promise<void>;
  writeWidgetSnapshot(snapshotJson: string): Promise<boolean>;
  setCarPlayTabs(tabsJson: string): void;
  resolveCarPlayList(requestId: string, tabJson: string | null): void;
  isCarPlayConnected(): boolean;
  addListener(event: "onCarPlayAction", cb: (e: CarPlayActionEvent) => void): Subscription;
  addListener(event: "onCarPlayConnection", cb: (e: { connected: boolean }) => void): Subscription;
}

export interface OmsSurfaces {
  capabilities(): SurfaceCapabilities;
  startOrUpdateJamActivity(attributes: object, state: object): Promise<boolean>;
  endJamActivities(): Promise<void>;
  writeWidgetSnapshot(snapshot: object): Promise<boolean>;
  setCarPlayTabs(tabs: object[]): void;
  resolveCarPlayList(requestId: string, tab: object | null): void;
  isCarPlayConnected(): boolean;
  onCarPlayAction(cb: (e: CarPlayActionEvent) => void): () => void;
  onCarPlayConnection(cb: (connected: boolean) => void): () => void;
}

const NONE: SurfaceCapabilities = { liveActivities: false, widgets: false, carPlay: false };

const quiet = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

const quietAsync = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await fn();
  } catch {
    return fallback;
  }
};

let cached: OmsSurfaces | null | undefined;

/** null fora do iOS ou numa build sem o módulo. */
export const getOmsSurfaces = (): OmsSurfaces | null => {
  if (cached !== undefined) return cached;
  const native = requireOptionalNativeModule<NativeModule>("OmsSurfaces");
  if (!native) {
    cached = null;
    return null;
  }
  cached = {
    capabilities: () => quiet(() => native.getCapabilities(), NONE),
    startOrUpdateJamActivity: (attributes, state) =>
      quietAsync(
        () => native.startOrUpdateJamActivity(JSON.stringify(attributes), JSON.stringify(state)),
        false,
      ),
    endJamActivities: () => quietAsync(() => native.endJamActivities(), undefined),
    writeWidgetSnapshot: (snapshot) =>
      quietAsync(() => native.writeWidgetSnapshot(JSON.stringify(snapshot)), false),
    setCarPlayTabs: (tabs) => quiet(() => native.setCarPlayTabs(JSON.stringify(tabs)), undefined),
    resolveCarPlayList: (requestId, tab) =>
      quiet(() => native.resolveCarPlayList(requestId, tab ? JSON.stringify(tab) : null), undefined),
    isCarPlayConnected: () => quiet(() => native.isCarPlayConnected(), false),
    onCarPlayAction: (cb) => {
      const sub = quiet(() => native.addListener("onCarPlayAction", cb), null);
      return () => sub?.remove();
    },
    onCarPlayConnection: (cb) => {
      const sub = quiet(() => native.addListener("onCarPlayConnection", (e) => cb(!!e?.connected)), null);
      return () => sub?.remove();
    },
  };
  return cached;
};
