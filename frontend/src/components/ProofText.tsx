import { useEffect, useRef } from "react";
import type { BriefPoint, StatusType } from "../types";

const MARK: Record<StatusType, string> = {
  confirmed: "bg-[#10B981]/20 text-[#ECFDF5] ring-[#10B981]/60",
  unclear: "bg-[#F59E0B]/20 text-[#FFFBEB] ring-[#F59E0B]/60",
  missing: "bg-[#EF4444]/20 text-[#FEF2F2] ring-[#EF4444]/60",
};

interface Props {
  text: string;
  /** Points quoted from this text. */
  points: BriefPoint[];
  activeId: string | null;
  onSelect: (id: string) => void;
}

/** The client's message with every quoted phrase colour-marked. */
export function ProofText({ text, points, activeId, onSelect }: Props) {
  const activeRef = useRef<HTMLElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  // Cut the text at every span edge so overlapping quotes still render correctly.
  const cuts = new Set([0, text.length]);
  points.forEach((p) => p.spans.forEach((s) => cuts.add(s.start).add(s.end)));
  const edges = [...cuts].filter((n) => n >= 0 && n <= text.length).sort((a, b) => a - b);
  const active_ = points.find((p) => p.id === activeId);
  const firstActive = edges.find((n) => active_?.spans.some((s) => s.start === n));

  return (
    <>
      {edges.slice(0, -1).map((start, i) => {
        const end = edges[i + 1];
        const covering = points.filter((p) => p.spans.some((s) => s.start <= start && s.end >= end));
        const piece = text.slice(start, end);
        if (!covering.length) return <span key={start}>{piece}</span>;
        const active = covering.find((p) => p.id === activeId);
        const point = active ?? covering[0];
        const setRef = active && start === firstActive ? activeRef : undefined;
        return (
          <mark
            key={start}
            ref={setRef}
            data-active={active ? "true" : undefined}
            title={`${point.label}: ${point.status}`}
            onClick={() => onSelect(point.id)}
            className={`cursor-pointer rounded px-0.5 ${MARK[point.status]} ${
              active ? "font-bold ring-2" : "opacity-80"
            } ${point.status === "unclear" ? "underline decoration-dashed underline-offset-4" : ""}`}
          >
            {piece}
          </mark>
        );
      })}
    </>
  );
}
