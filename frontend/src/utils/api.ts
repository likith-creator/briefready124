const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      // A sleeping free-tier server can take about a minute to wake.
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error("We couldn't reach BriefReady. Your text is still here. Wait a moment and try again.");
  }
  if (res.status === 429) throw new Error("Too many requests. Please wait a minute and try again.");
  if (!res.ok) throw new Error("Something went wrong on our side. Your text is still here, so please try again.");
  return res.json() as Promise<T>;
}

/** Wake a sleeping free-tier server as soon as the page opens. */
export function wakeServer(): void {
  fetch(`${BASE}/health`).catch(() => {});
}
