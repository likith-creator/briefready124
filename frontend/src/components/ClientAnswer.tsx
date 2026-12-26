import { useEffect, useState } from "react";
import { buildAnswerSheet, readAnswerLink } from "../utils/answerLink";
import { copyText } from "../utils/clipboard";
import { useSessionState } from "../utils/session";

/** The page a client opens from the link. The answers are not sent to our server. */
export function ClientAnswer({ hash }: { hash: string }) {
  const questions = readAnswerLink(hash);
  const [answers, setAnswers] = useSessionState<string[]>(`answers:${hash.slice(-40)}`, []);
  const [copied, setCopied] = useState(false);
  const sheet = questions ? buildAnswerSheet(questions, answers) : "";
  const ready = sheet.includes("\nA: ");
  useEffect(() => setCopied(false), [sheet]);

  return (
    <main className="mx-auto max-w-xl px-5 py-8 text-gray-100">
      <p className="text-sm font-semibold text-[#34D399]">BriefReady</p>
      {!questions ? (
        <p role="alert" className="mt-4 text-base">
          This link is incomplete. Please ask the person who sent it to share it again.
        </p>
      ) : (
        <>
          <h1 className="mt-2 text-2xl font-bold">A few questions about your project</h1>
          <p className="mt-2 text-sm text-gray-300">
            Answer in your own words. Skip anything you don&apos;t know yet. Please don&apos;t include passwords or
            payment details.
          </p>
          <ol className="mt-6 space-y-5">
            {questions.map((x, i) => (
              <li key={x.q}>
                <label className="block text-sm font-medium">
                  {i + 1}. {x.q}
                  <textarea
                    value={answers[i] ?? ""}
                    onChange={(e) => {
                      const next = questions.map((_, n) => answers[n] ?? "");
                      next[i] = e.target.value;
                      setAnswers(next);
                    }}
                    rows={2}
                    maxLength={300}
                    className="mt-2 block w-full rounded-xl border border-white/15 bg-[#111722] p-3 text-base text-white outline-none focus:border-[#10B981]"
                  />
                </label>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col gap-3">
            <a
              href={ready ? `https://wa.me/?text=${encodeURIComponent(sheet)}` : undefined}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!ready}
              className={`rounded-xl bg-[#10B981] px-4 py-3 text-center text-sm font-bold text-[#06090F] ${ready ? "" : "opacity-40"}`}
            >
              Send answers on WhatsApp
            </a>
            <button
              type="button"
              disabled={!ready}
              onClick={async () => setCopied(await copyText(sheet))}
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold disabled:opacity-40"
            >
              {copied ? "Copied. Now paste it in your chat." : "Copy answers"}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
