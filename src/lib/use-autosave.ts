import { useEffect, useRef, useState } from "react";
import { get, set, del, keys, createStore } from "idb-keyval";

/**
 * Autoguardado local de borradores de formularios.
 * - Escribe en IndexedDB (con fallback a localStorage).
 * - Debounce configurable (default 600 ms).
 * - Flush síncrono en `beforeunload` y al desmontar.
 * - Los borradores son privados al dispositivo del usuario y se purgan en signOut.
 */

const STORE_NAME = "secompetitivo-drafts";
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

let store: ReturnType<typeof createStore> | null = null;
function getStore() {
  if (typeof window === "undefined") return null;
  if (!store) {
    try {
      store = createStore("secompetitivo", STORE_NAME);
    } catch {
      store = null;
    }
  }
  return store;
}

type Envelope<T> = { v: number; t: number; data: T };

async function readRaw<T>(key: string): Promise<Envelope<T> | null> {
  if (typeof window === "undefined") return null;
  try {
    const s = getStore();
    if (s) {
      const v = (await get(key, s)) as Envelope<T> | undefined;
      if (v) return v;
    }
  } catch {
    /* fallthrough */
  }
  try {
    const ls = window.localStorage.getItem(key);
    return ls ? (JSON.parse(ls) as Envelope<T>) : null;
  } catch {
    return null;
  }
}

async function writeRaw<T>(key: string, env: Envelope<T>): Promise<void> {
  if (typeof window === "undefined") return;
  const s = getStore();
  try {
    if (s) {
      await set(key, env, s);
      return;
    }
  } catch {
    /* fallthrough */
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(env));
  } catch {
    /* quota o disabled storage */
  }
}

async function deleteRaw(key: string): Promise<void> {
  if (typeof window === "undefined") return;
  const s = getStore();
  try {
    if (s) await del(key, s);
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

export interface UseAutosaveResult {
  status: AutosaveStatus;
  lastSavedAt: number | null;
  /** Forzar flush inmediato. Devuelve cuando termina la escritura. */
  flush: () => Promise<void>;
  /** Borrar el draft (típicamente al hacer submit exitoso). */
  clear: () => Promise<void>;
}

function isEmpty(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value as object).length === 0;
  return false;
}

/**
 * Persiste `value` localmente con debounce. La clave debe ser estable e
 * incluir el id del usuario y el contexto (ruta + período/entidad).
 */
export function useAutosave<T>(
  key: string | null,
  value: T,
  options?: { debounceMs?: number; version?: number; enabled?: boolean },
): UseAutosaveResult {
  const debounceMs = options?.debounceMs ?? 600;
  const version = options?.version ?? 1;
  const enabled = (options?.enabled ?? true) && !!key && typeof window !== "undefined";

  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const valueRef = useRef<T>(value);
  const keyRef = useRef<string | null>(key);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef<boolean>(false);

  valueRef.current = value;
  keyRef.current = key;

  const flush = async () => {
    if (!enabled || !keyRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    try {
      setStatus("saving");
      const env: Envelope<T> = { v: version, t: Date.now(), data: valueRef.current };
      if (isEmpty(valueRef.current)) {
        await deleteRaw(keyRef.current);
      } else {
        await writeRaw(keyRef.current, env);
      }
      dirtyRef.current = false;
      setLastSavedAt(env.t);
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  };

  const clear = async () => {
    if (!keyRef.current) return;
    await deleteRaw(keyRef.current);
    dirtyRef.current = false;
    setLastSavedAt(null);
    setStatus("idle");
  };

  // Debounced save on value/key change
  useEffect(() => {
    if (!enabled) return;
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void flush();
    }, debounceMs);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, JSON.stringify(value), debounceMs]);

  // Flush on unmount / before unload
  useEffect(() => {
    if (!enabled) return;
    const onBeforeUnload = () => {
      if (!dirtyRef.current || !keyRef.current) return;
      // Best-effort synchronous write to localStorage
      try {
        const env: Envelope<T> = { v: version, t: Date.now(), data: valueRef.current };
        window.localStorage.setItem(keyRef.current, JSON.stringify(env));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      void flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, version]);

  return { status, lastSavedAt, flush, clear };
}

/** Lee un draft existente (una sola vez al montar). */
export function useDraftRestore<T>(key: string | null): {
  draft: T | null;
  savedAt: number | null;
  loading: boolean;
  discard: () => Promise<void>;
} {
  const [draft, setDraft] = useState<T | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(!!key);

  useEffect(() => {
    let alive = true;
    if (!key || typeof window === "undefined") {
      setLoading(false);
      return;
    }
    setLoading(true);
    readRaw<T>(key).then((env) => {
      if (!alive) return;
      if (env && Date.now() - env.t < TTL_MS) {
        setDraft(env.data);
        setSavedAt(env.t);
      } else {
        setDraft(null);
        setSavedAt(null);
        if (env) void deleteRaw(key);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [key]);

  const discard = async () => {
    if (!key) return;
    await deleteRaw(key);
    setDraft(null);
    setSavedAt(null);
  };

  return { draft, savedAt, loading, discard };
}

/** Construye una clave estable. */
export function buildDraftKey(parts: Array<string | null | undefined>): string {
  return ["draft", ...parts.filter(Boolean)].join(":");
}

/** Purga todos los borradores (uso típico: signOut o limpieza por TTL). */
export async function purgeAllDrafts(): Promise<void> {
  if (typeof window === "undefined") return;
  const s = getStore();
  try {
    if (s) {
      const ks = await keys(s);
      await Promise.all(ks.map((k) => del(k, s)));
    }
  } catch {
    /* ignore */
  }
  try {
    const ls = window.localStorage;
    for (let i = ls.length - 1; i >= 0; i--) {
      const k = ls.key(i);
      if (k && k.startsWith("draft:")) ls.removeItem(k);
    }
  } catch {
    /* ignore */
  }
}

/** Purga drafts expirados (TTL). Llamar tras login. */
export async function purgeExpiredDrafts(): Promise<void> {
  if (typeof window === "undefined") return;
  const s = getStore();
  const cutoff = Date.now() - TTL_MS;
  try {
    if (s) {
      const ks = await keys(s);
      await Promise.all(
        ks.map(async (k) => {
          const env = (await get(k, s)) as Envelope<unknown> | undefined;
          if (env && env.t < cutoff) await del(k, s);
        }),
      );
    }
  } catch {
    /* ignore */
  }
}