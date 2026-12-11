"use client";

import { useEffect, useState } from "react";

// Cost Estimation remembers how the user left it (page, BOQ view, columns, filters) in this browser.
const PREFIX = "dcos.costEstimation.";

export function readSaved<T>(key: string, check: (v: unknown) => v is T): T | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return undefined;
    const value: unknown = JSON.parse(raw);
    return check(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Like useState, but kept in localStorage. A saved value that fails `check` is ignored. */
export function useSavedState<T>(key: string, initial: T, check: (v: unknown) => v is T) {
  const [value, setValue] = useState<T>(() => readSaved(key, check) ?? initial);
  useEffect(() => {
    try {
      window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // storage full or blocked: the view just is not remembered
    }
  }, [key, value]);
  return [value, setValue] as const;
}

/** Forgets every saved Cost Estimation view setting whose key starts with `scope`. */
export function clearSaved(scope: string) {
  for (const k of Object.keys(window.localStorage)) {
    if (k.startsWith(PREFIX + scope)) window.localStorage.removeItem(k);
  }
}

export const isString = (v: unknown): v is string => typeof v === "string";
export const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);
