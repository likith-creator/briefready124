import type { LadderQuestion } from "../types";

export const MAX_QUESTIONS = 5;

export interface SharedQuestion {
  c: string; // category
  l: string; // field label
  q: string; // question
}

/** The questions travel inside the link, so no database or account is needed. */
export function buildAnswerLink(questions: LadderQuestion[]): string {
  const shared: SharedQuestion[] = questions
    .slice(0, MAX_QUESTIONS)
    .map((x) => ({ c: x.category, l: x.label, q: x.question }));
  const bytes = new TextEncoder().encode(JSON.stringify(shared));
  const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${window.location.origin}${window.location.pathname}#answer=${encoded}`;
}

export function readAnswerLink(hash: string): SharedQuestion[] | null {
  try {
    const encoded = hash.replace(/^#answer=/, "").replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(data)) return null;
    const valid = data.filter(
      (x): x is SharedQuestion =>
        typeof x?.c === "string" && typeof x?.l === "string" && typeof x?.q === "string"
    );
    return valid.length ? valid.slice(0, MAX_QUESTIONS) : null;
  } catch {
    return null;
  }
}

/** The text the client sends back. Reply Merge reads this format. */
export function buildAnswerSheet(questions: SharedQuestion[], answers: string[]): string {
  const lines = ["BriefReady answers"];
  questions.forEach((x, i) => {
    const answer = (answers[i] ?? "").replace(/\s+/g, " ").trim();
    if (answer) lines.push(`Q${i + 1} [${x.c} | ${x.l.replace(/[\]\n]/g, " ")}] ${x.q}`, `A: ${answer}`);
  });
  return lines.join("\n");
}
