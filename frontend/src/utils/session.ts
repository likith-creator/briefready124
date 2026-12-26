import { useEffect, useState } from "react";

const PREFIX = "briefready:v1:";

/** State that survives a refresh and is cleared when the tab closes. */
export function useSessionState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = sessionStorage.getItem(PREFIX + key);
      return saved === null ? initial : (JSON.parse(saved) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Storage can be blocked; the app still works without it.
    }
  }, [key, value]);
  return [value, setValue] as const;
}
