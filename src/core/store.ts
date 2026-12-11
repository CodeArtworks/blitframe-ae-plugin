// The panel's remembered choices (destinations, history, recent imports, options). Never secrets: tokens live in the token store.
export interface KeyValueStore {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
  removeAll(prefix: string): void;
}

export function localStore(storage: Storage | undefined, prefix = 'bf.'): KeyValueStore {
  return {
    get<T>(key: string, fallback: T): T {
      try {
        const v = storage?.getItem(prefix + key);
        return v === null || v === undefined ? fallback : (JSON.parse(v) as T);
      } catch {
        return fallback;
      }
    },
    set(key: string, value: unknown) {
      try {
        storage?.setItem(prefix + key, JSON.stringify(value));
      } catch {
        // storage is a convenience; the panel works without it
      }
    },
    removeAll(start: string) {
      if (!storage) return;
      const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => !!k?.startsWith(prefix + start));
      keys.forEach((k) => storage.removeItem(k));
    },
  };
}

export function memoryStore(initial: Record<string, unknown> = {}): KeyValueStore {
  const values = new Map<string, string>(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    get<T>(key: string, fallback: T): T {
      const v = values.get(key);
      return v === undefined ? fallback : (JSON.parse(v) as T);
    },
    set(key: string, value: unknown) {
      values.set(key, JSON.stringify(value));
    },
    removeAll(start: string) {
      for (const k of [...values.keys()]) if (k.startsWith(start)) values.delete(k);
    },
  };
}
