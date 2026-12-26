import { useState } from "react";
import { Check, ExternalLink, Link2, MessageCircle } from "lucide-react";
import type { LadderQuestion } from "../types";
import { buildAnswerLink, MAX_QUESTIONS } from "../utils/answerLink";
import { copyText } from "../utils/clipboard";

export function SendToClient({ questions }: { questions: LadderQuestion[] }) {
  const [copied, setCopied] = useState(false);
  if (!questions.length) return null;
  const link = buildAnswerLink(questions);
  const count = Math.min(questions.length, MAX_QUESTIONS);
  const message = `Hi! Could you answer ${count} quick questions about your project? No sign-up needed: ${link}`;
  const button = "inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10";

  return (
    <div className="rounded-2xl border border-[#10B981]/40 bg-[#111722]/90 p-5">
      <h2 className="text-base font-semibold text-white">Let your client answer directly</h2>
      <p className="mt-1 text-sm text-gray-300">
        Send a link with your top {count} questions. They answer on their phone and send the answers back;
        you paste them into Reply Merge. Anyone with the link can read the questions.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={async () => {
            if (!(await copyText(link))) return;
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-sm font-semibold text-[#06090F] hover:bg-[#34D399]"
        >
          {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
          {copied ? "Link copied" : "Copy client link"}
        </button>
        <a className={button} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          <MessageCircle className="h-4 w-4" /> Send on WhatsApp
        </a>
        <a className={button} href={link} target="_blank" rel="noreferrer">
          <ExternalLink className="h-4 w-4" /> See what the client sees
        </a>
      </div>
    </div>
  );
}
