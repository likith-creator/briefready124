import { ArrowRight, Check } from "lucide-react";

export interface Step {
  label: string;
  done: boolean;
  current: boolean;
  onClick?: () => void;
}

/** Where the user is in the journey; steps unlock once a message has been analyzed. */
export function StepBar({ steps }: { steps: Step[] }) {
  return (
    <ol aria-label="Progress" className="mt-4 flex items-center gap-1.5 sm:gap-2">
      {steps.map((step, i) => (
        <li key={step.label}>
          <button
            type="button"
            onClick={step.onClick}
            disabled={!step.onClick}
            aria-current={step.current ? "step" : undefined}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-2 py-1.5 text-xs font-semibold sm:px-3 disabled:cursor-default disabled:opacity-50 ${
              step.current ? "border-[#10B981] bg-[#10B981]/15 text-white" : "border-white/15 bg-[#111722]/90 text-gray-300"
            }`}
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-[10px]">
              {step.done ? <Check className="h-3 w-3 text-[#34D399]" /> : i + 1}
            </span>
            <span className={step.current ? "whitespace-nowrap" : "sr-only sm:not-sr-only"}>{step.label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** One clear action to take next. */
export function NextStep({ hint, action, onClick }: { hint: string; action: string; onClick: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#10B981]/40 bg-[#10B981]/10 p-4">
      <p className="text-sm text-gray-100">{hint}</p>
      <button type="button" onClick={onClick} className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-sm font-semibold text-[#06090F] hover:bg-[#34D399]">
        {action} <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}
