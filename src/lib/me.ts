import { useSyncExternalStore } from "react";

const KEY = "family-me";
const listeners = new Set<() => void>();
let memory: string | null | undefined;

function read() {
  if (memory !== undefined) return memory;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setMe(id: string | null) {
  memory = id;
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode keeps the choice for this visit */
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    memory = undefined;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useMe() {
  return useSyncExternalStore(subscribe, read, () => null);
}
