import { useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig, motion } from "framer-motion";
import {
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  Lock,
  ArrowLeft,
  Eye,
  EyeOff,
  Cpu,
  Loader2,
  FileText,
  Pencil,
  Check,
  X,
  Copy,
  CheckCheck,
  Crosshair,
  Terminal,
  ChevronDown,
  ChevronUp,
  Hash,
} from "lucide-react";
import type {
  AnalyzeResponse,
  BriefPoint,
  ChangeLogEntry,
  MergeDiffItem,
  MergeResponse,
  RecomputeResponse,
  StatusType,
} from "./types";
import { maskSensitiveText } from "./utils/mask";
import { postJson } from "./utils/api";
import { copyText } from "./utils/clipboard";
import { useSessionState } from "./utils/session";
import { ProofText } from "./components/ProofText";
import { SendToClient } from "./components/SendToClient";
import { NextStep, StepBar } from "./components/Steps";
import { ReplyMergePanel } from "./components/ReplyMergePanel";
import { LandingPage } from "./components/LandingPage";
import { QuestionExporter } from "./components/QuestionExporter";
import { BriefExportModal } from "./components/BriefExportModal";
import { Background } from "./components/Background";
import { Cursor } from "./components/Cursor";
import { Logo } from "./components/Logo";
import { DEMO_PRESETS, type DemoPreset } from "./data/demoPresets";

const STATUS_STYLES: Record<
  StatusType,
  { badge: string; label: string; icon: typeof ShieldCheck }
> = {
  confirmed: {
    badge: "bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30",
    label: "CONFIRMED",
    icon: ShieldCheck,
  },
  unclear: {
    badge: "bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30",
    label: "UNCLEAR",
    icon: AlertTriangle,
  },
  missing: {
    badge: "bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/30",
    label: "MISSING",
    icon: HelpCircle,
  },
};

const PAGES = {
  "proof-lock": "Proof Lock",
  "question-ladder": "Question Ladder",
  "reply-merge": "Reply Merge",
} as const;
type Page = keyof typeof PAGES;

function readPage(): Page | "home" {
  const id = window.location.hash.slice(1);
  return id in PAGES ? (id as Page) : "home";
}

export default function App() {
  // Each page has its own address, so the browser's Back button works too.
  const [view, setView] = useState(readPage);
  const [depth, setDepth] = useState(0);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    const onHash = () => {
      setView(readPage());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function go(page: Page | "home") {
    setDepth((d) => d + 1);
    window.location.hash = page === "home" ? "" : page;
  }

  function goBack() {
    if (depth > 0) {
      setDepth((d) => d - 1);
      window.history.back();
    } else {
      window.location.hash = "";
    }
  }

  const [input, setInput] = useState(() => {
    try {
      return sessionStorage.getItem("briefready:input") ?? "";
    } catch {
      return "";
    }
  });
  // Only the masked form is ever stored.
  useEffect(() => {
    try {
      sessionStorage.setItem("briefready:input", maskSensitiveText(input).maskedText);
    } catch {
      // Storage can be blocked; the app still works without it.
    }
  }, [input]);

  const [rulesOnly, setRulesOnly] = useSessionState("rulesOnly", false);
  const [result, setResult] = useSessionState<AnalyzeResponse | null>("result", null);
  const [changeLog, setChangeLog] = useSessionState<ChangeLogEntry[]>("changeLog", []);
  const [replies, setReplies] = useSessionState<string[]>("replies", []);
  const [diffs, setDiffs] = useSessionState<MergeDiffItem[]>("diffs", []);

  const [showMaskedPreview, setShowMaskedPreview] = useState(() => result !== null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Proof Lens, inline edit, copy feedback
  const [activePointId, setActivePointId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editStatus, setEditStatus] = useState<StatusType>("confirmed");
  const [copiedType, setCopiedType] = useState<"brief" | "questions" | null>(
    null
  );
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const requestId = useRef(0);

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [loading]);

  const maskInfo = useMemo(() => maskSensitiveText(input), [input]);

  // A contradiction stays Unclear, and unchanged, until the user picks a side.
  const points = useMemo(() => {
    if (!result) return [];
    return result.points.map((p) => {
      const clash = diffs.find(
        (d) => d.tag === "conflict" && d.decision === "pending" && d.before?.id === p.id
      );
      return clash
        ? { ...p, status: "unclear" as const, conflict_with: clash.after.value, reason: `Conflict: the reply says "${clash.after.value}". Resolve it on the Reply Merge page.` }
        : p;
    });
  }, [result, diffs]);

  // Keep the meter, questions and hash in step with edits, merges and conflicts.
  const originalText = result?.original_text;
  const [derived, setDerived] = useState<RecomputeResponse | null>(null);
  useEffect(() => {
    if (originalText === undefined) return;
    let stale = false;
    postJson<RecomputeResponse>("/api/recompute", { original_text: originalText, points })
      .then((data) => !stale && setDerived(data))
      .catch((err: Error) => !stale && setError(err.message));
    return () => {
      stale = true;
    };
  }, [originalText, points]);

  const view_ = useMemo<AnalyzeResponse | null>(
    () => (result ? { ...result, ...derived, points } : null),
    [result, derived, points]
  );
  const settledCount = view_?.settled_count ?? 0;

  const activePoint = points.find((p) => p.id === activePointId) ?? null;
  const shownReply = activePoint?.reply_index ?? null;
  const shownText = shownReply === null ? result?.original_text : replies[shownReply];
  const stale = result !== null && maskInfo.maskedText.trim() !== result.original_text;

  async function handleAnalyze(
    textOverride?: string,
    modeOverride?: "rules_only" | "auto" | "simulate_hallucination"
  ) {
    const rawText = textOverride ?? input;
    const modeToUse = modeOverride ?? (rulesOnly ? "rules_only" : "auto");
    if (!rawText.trim()) return;

    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    setActivePointId(null);
    setEditingId(null);

    try {
      const data = await postJson<AnalyzeResponse>("/api/analyze", {
        text: maskSensitiveText(rawText).maskedText,
        mode: modeToUse,
      });
      if (id !== requestId.current) return;
      setResult(data);
      setDerived(null);
      setChangeLog([]);
      setReplies([]);
      setDiffs([]);
      setRunId((n) => n + 1);
      setShowMaskedPreview(true);
      if (window.matchMedia("(max-width: 1023px)").matches) {
        setTimeout(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }), 100);
      }
      setActivePointId(data.points.find((p) => p.spans.length > 0)?.id ?? null);
      // The stress test is about the log; otherwise keep it out of the way.
      setShowAuditLog(data.engine_used === "simulated_hallucination");
    } catch (err) {
      if (id === requestId.current) setError((err as Error).message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  function applyPreset(preset: DemoPreset) {
    const isSample = DEMO_PRESETS.some(
      (s) => input === s.text || input === maskSensitiveText(s.text).maskedText
    );
    const hasOwnWork =
      (input.trim() !== "" && !isSample) ||
      changeLog.length > 0 ||
      (result?.points.some((p) => p.source === "user") ?? false);
    if (hasOwnWork && !window.confirm("Replace your message and brief with this sample? Your current work will be lost.")) return;
    setInput(preset.text);
    // Samples follow your AI setting; only the stress test needs its own mode.
    handleAnalyze(preset.text, preset.mode === "simulate_hallucination" ? preset.mode : undefined);
  }

  function selectPoint(id: string) {
    setActivePointId(id);
    setShowMaskedPreview(true);
  }

  function startEdit(pt: BriefPoint) {
    setEditingId(pt.id);
    setEditValue(pt.value);
    setEditStatus(pt.status);
  }

  function saveEdit(ptId: string) {
    if (!result) return;
    const value = editValue.trim();
    setResult({
      ...result,
      points: result.points.map((p) => {
        if (p.id !== ptId) return p;
        if ((!value || value === p.value) && editStatus === p.status) return p;
        return {
          ...p,
          value: value || p.value,
          status: editStatus,
          source: "user" as const,
          open_detail: editStatus === "confirmed" ? null : p.open_detail,
          reason: editStatus === "confirmed" ? null : p.reason || "Updated manually during review.",
        };
      }),
    });
    // The user has settled this field, so any pending conflict on it is answered.
    setDiffs((prev) => prev.map((d) => (d.before?.id === ptId && d.decision === "pending" ? { ...d, decision: "rejected" } : d)));
    setEditingId(null);
  }

  async function handleCompare(replyText: string) {
    const current = requestId.current;
    const data = await postJson<MergeResponse>("/api/merge", {
      reply: maskSensitiveText(replyText).maskedText,
      mode: rulesOnly ? "rules_only" : "auto",
      points: result?.points ?? [],
    });
    if (current !== requestId.current) return data.warnings;
    const known = replies.indexOf(data.reply_text);
    const replyIndex = known >= 0 ? known : replies.length;
    if (known < 0) setReplies([...replies, data.reply_text]);
    setDiffs(
      data.diffs.map((d) => ({
        ...d,
        after: { ...d.after, reply_index: replyIndex },
        decision: d.tag === "unchanged" ? "accepted" : "pending",
      }))
    );
    return data.warnings;
  }

  function handleDecision(diff: MergeDiffItem, decision: "accepted" | "rejected") {
    if (!result || diff.decision !== "pending") return;
    setDiffs((prev) => prev.map((d) => (d.id === diff.id ? { ...d, decision } : d)));
    if (decision !== "accepted") return;

    const exists = result.points.some((p) => p.id === diff.after.id);
    setResult({
      ...result,
      points: exists
        ? result.points.map((p) => (p.id === diff.after.id ? diff.after : p))
        : [...result.points, diff.after],
    });
    setChangeLog((prev) => [
      {
        id: `log-${Date.now()}-${diff.id}`,
        timestamp: new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
        tag: diff.tag,
        label: diff.after.label,
        summary: `${diff.after.label}: ${diff.before ? `${diff.before.value} → ` : ""}${diff.after.value}`,
        sourceQuote: diff.after.quote,
      },
      ...prev,
    ]);
  }

  async function copyToClipboard(type: "brief" | "questions") {
    if (!view_) return;
    let text = "";

    if (type === "brief") {
      const confirmed = view_.points.filter((p) => p.status === "confirmed");
      const unclear = view_.points.filter((p) => p.status === "unclear");
      const missing = view_.decisions.filter(
        (d) => !view_.points.some((p) => p.category === d.category && p.status !== "missing")
      );

      text = [
        "# Draft Project Brief (BriefReady)",
        `Decisions settled: ${settledCount} / ${view_.total_decisions}`,
        view_.brief_hash ? `Verification Hash: ${view_.brief_hash}` : "",
        "",
        "## Confirmed",
        ...(confirmed.length
          ? confirmed.map(
              (p) =>
                `- **${p.label}:** ${p.value} ${
                  p.source === "user" ? "(Edited by you)" : p.quote ? `— "${p.quote}"` : ""
                }${p.open_detail ? ` (to be confirmed: ${p.open_detail})` : ""}`
            )
          : ["- None yet."]),
        "",
        "## Unclear (Needs Clarification)",
        ...(unclear.length
          ? unclear.map((p) =>
              p.conflict_with
                ? `- **${p.label}:** conflict between "${p.value}" and "${p.conflict_with}"`
                : `- **${p.label}:** ${p.value} ${p.quote ? `— "${p.quote}"` : ""}`
            )
          : ["- None."]),
        "",
        "## Missing (To be confirmed)",
        ...(missing.length
          ? missing.map((d) => `- ${d.title}: To be confirmed`)
          : ["- All 10 decisions covered."]),
      ].join("\n");
    } else {
      text = [
        "Hi! Thanks for sharing the details. Before I start, could you clarify a few quick things so we're fully aligned?",
        "",
        ...view_.questions.map((q) => `${q.priority}. ${q.question}`),
        "",
        "Once we confirm these, I'll lock the scope and share the timeline!",
      ].join("\n");
    }

    if (await copyText(text)) {
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 1800);
    }
  }

  const merged = changeLog.length > 0;
  const steps = [
    { label: "Paste", done: !!view_, current: view === "proof-lock" && !view_, onClick: () => { go("proof-lock"); setShowMaskedPreview(false); } },
    { label: "Review", done: !!view_, current: view === "proof-lock" && !!view_, onClick: view_ ? () => go("proof-lock") : undefined },
    { label: "Ask", done: merged, current: view === "question-ladder", onClick: view_ ? () => go("question-ladder") : undefined },
    { label: "Merge reply", done: merged, current: view === "reply-merge", onClick: view_ ? () => go("reply-merge") : undefined },
    { label: "Export", done: false, current: showExportModal, onClick: view_ ? () => setShowExportModal(true) : undefined },
  ];

  const readinessPct = view_
    ? Math.round((settledCount / view_.total_decisions) * 100)
    : 0;

  return (
    <MotionConfig reducedMotion="user">
      <Background />
      <Cursor />
      <div className="relative z-10">
        {view === "home" ? (
          <LandingPage onLaunchWorkspace={() => go("proof-lock")} onNavigate={go} />
        ) : (
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className={view === "reply-merge" ? "text-gray-100" : "min-h-screen text-gray-100"}
          >
            <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B0F17]/85 backdrop-blur-md">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3">
                <div className="flex items-center gap-4">
                  <button type="button" onClick={goBack} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm font-medium hover:bg-white/10">
                    <ArrowLeft className="h-4 w-4" /> Back
                  </button>
                  <button type="button" onClick={() => go("home")} className="cursor-pointer" aria-label="BriefReady home">
                    <Logo />
                  </button>
                </div>
                <nav aria-label="Features" className="hidden gap-1 sm:flex">
                  {(Object.keys(PAGES) as Page[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => go(id)}
                      aria-current={view === id ? "page" : undefined}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold ${view === id ? "bg-[#10B981]/15 text-[#34D399]" : "text-gray-400 hover:text-white"}`}
                    >
                      {PAGES[id]}
                      {id === "reply-merge" && changeLog.length > 0 && ` (${changeLog.length})`}
                    </button>
                  ))}
                </nav>
                {view_ && (
                  <div className="flex items-center gap-3">
                    {view_.brief_hash && (
                      <span className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-[11px] text-gray-300 md:inline-flex">
                        <Hash className="h-3 w-3 text-[#10B981]" />
                        {view_.brief_hash}
                      </span>
                    )}
                    <span className="hidden rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-gray-300 sm:inline-flex">
                      Engine:{" "}
                      <span className="ml-1 text-white">
                        {view_.engine_used === "rules_only"
                          ? "Rules-Only"
                          : view_.engine_used === "simulated_hallucination"
                          ? "Stress Test"
                          : view_.engine_used}
                      </span>
                    </span>
                    <div className="rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 text-xs font-semibold text-[#10B981]">
                      Decisions settled: {settledCount} /{" "}
                      {view_.total_decisions}
                    </div>
                  </div>
                )}
              </div>
            </header>

            <div className="mx-auto max-w-7xl px-6 pt-8">
              <h1 className="text-3xl font-bold text-white">{PAGES[view]}</h1>
              <p className="mt-1 text-sm text-gray-400">
                {view === "proof-lock"
                  ? "Check every point against the client’s exact words."
                  : view === "question-ladder"
                  ? "Ask the questions that prevent the most rework first."
                  : "Fold the client’s reply into your brief."}
              </p>
              <StepBar steps={steps} />
            </div>

            {/* Two-Panel Workspace */}
            <main className={`mx-auto max-w-7xl gap-6 px-6 py-8 ${view === "proof-lock" ? "grid grid-cols-1 lg:grid-cols-12" : "hidden"}`}>
              {/* LEFT PANEL: Original Request + Proof Lens Highlight View */}
              <section className="lg:col-span-5">
                <div className="br-glass sticky top-24 rounded-2xl p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <FileText className="h-4 w-4 text-[#10B981]" />
                      {activePoint ? "Proof Lens Active" : "Client Request"}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        if (showMaskedPreview) setActivePointId(null);
                        setShowMaskedPreview((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-gray-300 transition hover:bg-white/10"
                    >
                      {showMaskedPreview ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" /> Edit message
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" /> Preview masked
                        </>
                      )}
                    </button>
                  </div>

                  <div className="rounded-2xl bg-gradient-to-br from-[#10B981]/70 via-[#10B981]/15 to-[#10B981]/60 p-px shadow-[0_0_28px_rgba(16,185,129,.25)]">
                    {showMaskedPreview ? (
                      <div className="max-h-[360px] min-h-[220px] overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-[#0C1519] p-4 text-[15px] leading-8 text-gray-100">
                        {result && shownText !== undefined && !(stale && shownReply === null && !activePoint) ? (
                          <>
                            {shownReply !== null && (
                              <p className="mb-1 text-xs font-semibold uppercase text-sky-400">Client reply {shownReply + 1}</p>
                            )}
                            <ProofText
                              text={shownText}
                              points={points.filter((p) => (p.reply_index ?? null) === shownReply && (p.source !== "user" || p.quote))}
                              activeId={activePointId}
                              onSelect={selectPoint}
                            />
                          </>
                        ) : (
                          maskInfo.maskedText || "Nothing to preview yet."
                        )}
                      </div>
                    ) : (
                      <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        maxLength={4000}
                        rows={8}
                        aria-label="Client message"
                        placeholder="Type or paste any client message here, or try a sample below."
                        className="block min-h-[220px] w-full resize-none rounded-2xl bg-[#0C1519] p-4 text-[15px] leading-8 text-gray-100 placeholder-gray-500 outline-none"
                      />
                    )}
                  </div>

                  {/* Demo presets */}
                  <p className="mb-2 mt-3 text-xs text-gray-400">Or try a sample (replaces your message):</p>
                  <div className="mb-3 flex flex-wrap gap-2">
                    {DEMO_PRESETS.map((preset) => {
                      const tone =
                        preset.mode === "simulate_hallucination"
                          ? "border-[#EF4444]/60 bg-[#EF4444]/15 text-[#FCA5A5]"
                          : preset.id === "scope-creep"
                          ? "border-[#F59E0B]/60 bg-[#F59E0B]/15 text-[#FBBF24]"
                          : "border-white/20 bg-white/5 text-gray-200";
                      const selected = input === preset.text;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          disabled={loading}
                          title={preset.description}
                          aria-pressed={selected}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:brightness-125 ${tone} ${selected ? "shadow-[0_0_14px_rgba(16,185,129,.45)]" : ""}`}
                        >
                          {preset.mode === "simulate_hallucination" ? "⚡ " : ""}
                          {preset.label}
                          {selected && <Check className="h-3.5 w-3.5 rounded-full bg-[#10B981] p-0.5 text-[#06090F]" />}
                        </button>
                      );
                    })}
                  </div>

                  {activePoint && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-gray-300">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Crosshair className="h-4 w-4 text-[#10B981]" />
                        Highlighting:
                        <strong className="text-white">
                          {activePoint.label}
                          {activePoint.quote ? ` • [${activePoint.quote}]` : ""}
                        </strong>
                        {activePoint.proof_verified && activePoint.source !== "user" && (
                          <span className="rounded-md border border-[#10B981]/40 bg-[#10B981]/10 px-1.5 py-0.5 text-[10px] text-[#34D399]">Verified Match</span>
                        )}
                      </span>
                      <button type="button" onClick={() => setActivePointId(null)} className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-white/15 px-2 py-1 hover:bg-white/10">
                        <X className="h-3 w-3" /> Clear
                      </button>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-start justify-between gap-2 text-xs text-gray-400">
                    <span className={`inline-flex items-center gap-1.5 ${maskInfo.total > 0 ? "text-[#34D399]" : ""}`}>
                      <Lock className="h-3.5 w-3.5" />
                      {maskInfo.total > 0
                        ? `Masked ${maskInfo.total} sensitive item${maskInfo.total > 1 ? "s" : ""} in browser`
                        : "No emails, phones, or cards detected."}
                    </span>
                    <div className="flex flex-col items-end gap-1 text-[10px]">
                      <span className="flex items-center gap-2">
                        <span className="h-1 w-16 overflow-hidden rounded-full bg-white/10">
                          <span className="block h-full bg-[#10B981]" style={{ width: `${input.length / 40}%` }} />
                        </span>
                        {input.length} / 4000 CHARACTERS
                      </span>
                      {view_?.brief_hash && <span className="font-mono">HASH: {view_.brief_hash}</span>}
                    </div>
                  </div>

                  <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!rulesOnly}
                      onClick={() => setRulesOnly((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-medium text-gray-100"
                    >
                      <Cpu className="h-4 w-4 text-[#10B981]" />
                      {rulesOnly ? "Rules-Only Mode (No AI)" : "AI + Proof Lock Engine"}
                      <span className={`flex h-5 w-9 rounded-full p-0.5 transition ${rulesOnly ? "justify-start bg-white/20" : "justify-end bg-[#10B981]"}`}>
                        <span className="h-4 w-4 rounded-full bg-white" />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAnalyze()}
                      disabled={loading || !input.trim()}
                      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#6EE7B7] bg-gradient-to-r from-[#059669] to-[#10B981] px-5 py-3 text-sm font-bold uppercase text-white shadow-[0_0_24px_rgba(16,185,129,.55)] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                      {loading ? "Analyzing..." : "Analyze Brief →"}
                    </button>
                  </div>

                  {slow && loading && (
                    <p role="status" className="mt-3 text-xs text-[#F59E0B]">
                      The server is waking up. This can take about a minute the first time, so please keep this page open.
                    </p>
                  )}

                  {stale && !loading && (
                    <p className="mt-3 text-xs text-[#F59E0B]">
                      The message has changed. Analyze again to update the brief (this replaces your edits).
                    </p>
                  )}

                  {error && (
                    <p role="alert" className="mt-3 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">
                      {error}
                    </p>
                  )}
                </div>
              </section>

              {/* RIGHT PANEL: Tabs for Draft Brief / Question Ladder & Reply Merge */}
              <section id="results" className="scroll-mt-28 space-y-6 lg:col-span-7">
                  {!view_ ? (
                    <motion.div
                      key="empty"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#111722]/90 p-8 text-center"
                    >
                      <Lock className="mb-3 h-8 w-8 text-gray-500" />
                      <p className="text-sm font-medium text-gray-300">
                        Paste a request and click{" "}
                        <span className="text-[#10B981]">Analyze Brief</span>
                      </p>
                      <p className="mt-1 max-w-sm text-xs text-gray-500">
                        Every Confirmed point must carry a verified verbatim
                        quote from the client&apos;s own message.
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="results"
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.35,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="space-y-6"
                    >
                          <NextStep
                            hint="Check each point below. Click one to see the client’s words, or use the pencil to correct it."
                            action={`Next: ask ${view_.questions.length} question${view_.questions.length === 1 ? "" : "s"}`}
                            onClick={() => go("question-ladder")}
                          />

                          {view_.warnings.length > 0 && (
                            <ul role="status" className="space-y-1 rounded-2xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FDE68A]">
                              {view_.warnings.map((w, i) => (
                                <li key={i}>{w}</li>
                              ))}
                            </ul>
                          )}

                          {/* Animated 10-Decision Readiness Meter */}
                          <div className="rounded-2xl border border-white/10 bg-[#111722]/90 p-5">
                            <div className="mb-2 flex items-center justify-between">
                              <h2 className="text-sm font-semibold text-white">
                                Readiness Meter
                              </h2>
                              <span className="text-xs font-semibold text-[#10B981]">
                                {settledCount} of {view_.total_decisions}{" "}
                                decisions settled
                              </span>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${readinessPct}%` }}
                                transition={{
                                  type: "spring",
                                  stiffness: 140,
                                  damping: 20,
                                }}
                                className="h-full rounded-full bg-[#10B981]"
                              />
                            </div>
                            <div className="mt-4 flex flex-wrap gap-2">
                              {view_.decisions.map((d) => {
                                const isSettled = d.settled;
                                return (
                                  <span
                                    key={d.category}
                                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                                      isSettled
                                        ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]"
                                        : d.status === "unclear"
                                        ? "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#F59E0B]"
                                        : "border-white/10 bg-white/5 text-gray-400"
                                    }`}
                                  >
                                    {isSettled ? "✓ " : ""}
                                    {d.title}
                                  </span>
                                );
                              })}
                            </div>
                          </div>

                          {/* Slice 7: Collapsible Proof Lock Engine Audit Log */}
                          {view_.audit_log && view_.audit_log.length > 0 && (
                            <div className="rounded-2xl border border-white/10 bg-[#111722]/90 p-4">
                              <button
                                type="button"
                                onClick={() => setShowAuditLog((v) => !v)}
                                className="flex w-full items-center justify-between text-left"
                              >
                                <span className="flex items-center gap-2 text-xs font-semibold text-white">
                                  <Terminal className="h-4 w-4 text-[#10B981]" />
                                  Proof Lock Engine Audit Log (
                                  {view_.audit_log.length} events)
                                </span>
                                <span className="inline-flex items-center gap-2 text-[11px] text-gray-400">
                                  {view_.audit_log.some(
                                    (e) => e.action === "INTERCEPTED"
                                  ) && (
                                    <span className="rounded-full border border-[#EF4444]/40 bg-[#EF4444]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FCA5A5]">
                                      {
                                        view_.audit_log.filter(
                                          (e) => e.action === "INTERCEPTED"
                                        ).length
                                      }{" "}
                                      INTERCEPTED
                                    </span>
                                  )}
                                  {showAuditLog ? (
                                    <ChevronUp className="h-4 w-4" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4" />
                                  )}
                                </span>
                              </button>

                              {showAuditLog && (
                                <ul className="mt-3 space-y-2 border-t border-white/10 pt-3 font-mono text-[11px]">
                                  {view_.audit_log.map((ev, i) => (
                                    <li
                                      key={`${ev.point_id}-${i}`}
                                      className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border px-3 py-2 ${
                                        ev.action === "INTERCEPTED"
                                          ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FECACA]"
                                          : ev.action === "DOWNGRADED_VAGUE"
                                          ? "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FDE68A]"
                                          : "border-[#10B981]/30 bg-[#10B981]/10 text-[#A7F3D0]"
                                      }`}
                                    >
                                      <span>
                                        <strong className="mr-2">
                                          [{ev.action}]
                                        </strong>
                                        <span className="text-white">
                                          {ev.label}:
                                        </span>{" "}
                                        {ev.detail}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}

                          {/* Extracted Points (Click for Proof Lens, Edit Inline) */}
                          <div className="rounded-2xl border border-white/10 bg-[#111722]/90 p-5">
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h2 className="text-sm font-semibold text-white">
                                  Draft Brief ({view_.points.length} extracted)
                                </h2>
                                <p className="text-[11px] text-gray-400">
                                  Click any card to highlight its source phrase
                                  in the client message.
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setShowExportModal(true)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1.5 text-xs font-semibold text-[#10B981] transition hover:bg-[#10B981]/20"
                                >
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  Export Sign-Off
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard("brief")}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-gray-200 transition hover:bg-white/10"
                                >
                                  {copiedType === "brief" ? (
                                    <>
                                      <CheckCheck className="h-3.5 w-3.5 text-[#10B981]" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3.5 w-3.5" />
                                      Copy brief
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            <div className="space-y-3">
                              {view_.points.length === 0 && (
                                <p className="rounded-xl border border-dashed border-white/10 p-4 text-sm text-gray-400">
                                  We couldn&apos;t find any project details in this message. Open the Question
                                  Ladder to see what to ask the client.
                                </p>
                              )}
                              {view_.points.map((pt) => {
                                const style = STATUS_STYLES[pt.status];
                                const Icon = style.icon;
                                const isActive = activePointId === pt.id;
                                const isEditing = editingId === pt.id;

                                return (
                                  <div
                                    key={pt.id}
                                    tabIndex={0}
                                    data-point={pt.label}
                                    onClick={() => {
                                      if (!isEditing) selectPoint(pt.id);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" && e.target === e.currentTarget) selectPoint(pt.id);
                                    }}
                                    className={`cursor-pointer rounded-xl border p-4 transition ${
                                      isActive
                                        ? "border-[#10B981]/60 bg-[#10B981]/[0.06]"
                                        : "border-white/10 bg-[#0B0F17] hover:border-white/25"
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${style.badge}`}
                                        >
                                          <Icon className="h-3 w-3" />
                                          {style.label}
                                        </span>
                                        {pt.source === "user" && (
                                          <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-gray-200">
                                            Edited by you
                                          </span>
                                        )}
                                        {pt.source === "reply" && (
                                          <span className="rounded-full border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-400">
                                            From reply
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <span className="text-[11px] text-gray-400">
                                          {pt.source === "user"
                                            ? "Your wording"
                                            : pt.proof_verified
                                            ? "Proof Lock verified"
                                            : "No verified quote"}
                                        </span>
                                        {!isEditing && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              startEdit(pt);
                                            }}
                                            className="rounded-md p-1 text-gray-400 transition hover:bg-white/10 hover:text-white"
                                            title="Edit point"
                                          >
                                            <Pencil className="h-3.5 w-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {isEditing ? (
                                      <div
                                        className="mt-3 space-y-2.5"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <input
                                          type="text"
                                          value={editValue}
                                          aria-label="Value"
                                          maxLength={500}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") saveEdit(pt.id);
                                            if (e.key === "Escape") setEditingId(null);
                                          }}
                                          onChange={(e) =>
                                            setEditValue(e.target.value)
                                          }
                                          className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white outline-none focus:border-[#10B981]/50"
                                        />
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <select
                                            value={editStatus}
                                            onChange={(e) =>
                                              setEditStatus(
                                                e.target.value as StatusType
                                              )
                                            }
                                            className="rounded-lg border border-white/15 bg-[#0B0F17] px-2.5 py-1 text-xs text-gray-200 outline-none"
                                          >
                                            <option value="confirmed">
                                              CONFIRMED
                                            </option>
                                            <option value="unclear">
                                              UNCLEAR
                                            </option>
                                            <option value="missing">
                                              MISSING
                                            </option>
                                          </select>
                                          <div className="flex items-center gap-2">
                                            <button
                                              type="button"
                                              onClick={() => setEditingId(null)}
                                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-gray-300 hover:bg-white/10"
                                            >
                                              <X className="h-3 w-3" /> Cancel
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => saveEdit(pt.id)}
                                              className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-2.5 py-1 text-xs font-semibold text-[#0B0F17] hover:bg-[#34D399]"
                                            >
                                              <Check className="h-3 w-3" /> Save
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    ) : (
                                      <>
                                        <p className="mt-2 text-sm font-medium text-white">
                                          {pt.label}:{" "}
                                          <span className="font-normal text-gray-300">
                                            {pt.value}
                                          </span>
                                        </p>
                                        {pt.quote && (
                                          <p className="mt-1.5 text-xs italic text-gray-400">
                                            &ldquo;{pt.quote}&rdquo;
                                          </p>
                                        )}
                                        {pt.open_detail && (
                                          <p className="mt-1 text-xs text-sky-300">
                                            Still to confirm: {pt.open_detail}.
                                          </p>
                                        )}
                                        {pt.reason && (
                                          <p className="mt-1 text-xs text-[#F59E0B]">
                                            {pt.reason}
                                          </p>
                                        )}
                                      </>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                    </motion.div>
                  )}
              </section>
            </main>

            {view !== "proof-lock" && !view_ && (
              <div className="mx-auto max-w-3xl px-6 py-10">
                <div className="rounded-2xl border border-white/10 bg-[#111722]/90 p-8 text-center">
                  <p className="text-sm text-gray-300">
                    {view === "question-ladder" ? "Questions appear" : "Reply merging opens"} after you analyze a client request.
                  </p>
                  <button type="button" onClick={() => go("proof-lock")} className="mt-4 cursor-pointer rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#0B0F17] hover:bg-[#34D399]">
                    Analyze a request
                  </button>
                </div>
              </div>
            )}

            {view === "question-ladder" && view_ && (
              <main className="mx-auto max-w-4xl space-y-4 px-6 py-8">
                <NextStep
                  hint="Copy these questions and send them to your client. When they answer, paste the reply."
                  action="Next: merge the reply"
                  onClick={() => go("reply-merge")}
                />
                <SendToClient questions={view_.questions} />
                          {/* Question Ladder */}
                          <div className="rounded-2xl border border-white/10 bg-[#111722]/90 p-5">
                            <div className="mb-4 flex items-center justify-between gap-2">
                              <h2 className="text-sm font-semibold text-white">
                                Question Ladder ({view_.questions.length}{" "}
                                ranked by rework risk)
                              </h2>
                              <button
                                type="button"
                                onClick={() => copyToClipboard("questions")}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1.5 text-xs font-semibold text-[#10B981] transition hover:bg-[#10B981]/20"
                              >
                                {copiedType === "questions" ? (
                                  <>
                                    <CheckCheck className="h-3.5 w-3.5" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    Copy questions
                                  </>
                                )}
                              </button>
                            </div>
                            <ol className="space-y-2.5">
                              {view_.questions.map((q) => (
                                <li
                                  key={q.id}
                                  className="rounded-xl border border-white/10 bg-[#0B0F17] p-3.5"
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <p className="text-sm text-gray-100">
                                      <span className="mr-2 font-semibold text-[#10B981]">
                                        {q.priority}.
                                      </span>
                                      {q.question}
                                    </p>
                                    <span className="shrink-0 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wider text-gray-400">
                                      {q.tier.replace(/_/g, " ")}
                                    </span>
                                  </div>
                                  <p className="mt-1 pl-5 text-xs text-gray-400">
                                    {q.why_it_matters}
                                  </p>
                                </li>
                              ))}
                            </ol>

                            {/* Slice 8: Multi-Channel Client Clarifier */}
                            <QuestionExporter
                              questions={view_.questions}
                              briefHash={view_.brief_hash}
                            />
                          </div>
              </main>
            )}
          </motion.div>
        )}

        {/* Stays mounted so an unfinished reply survives moving between pages */}
        {view_ && (
          <main className={view === "reply-merge" ? "mx-auto max-w-4xl px-6 pb-12 pt-6 text-gray-100" : "hidden"}>
            {(merged || diffs.length > 0) && !diffs.some((d) => d.decision === "pending") && (
              <div className="mb-5">
                <NextStep
                  hint="Your brief is up to date."
                  action="Next: export the brief"
                  onClick={() => setShowExportModal(true)}
                />
              </div>
            )}
            <ReplyMergePanel
              key={runId}
              diffs={diffs}
              changeLog={changeLog}
              onCompare={handleCompare}
              onDecision={handleDecision}
            />
          </main>
        )}
      </div>

      {/* Slice 8: Verified Sign-Off Export Modal */}
      {view_ && (
        <BriefExportModal
          open={showExportModal}
          onClose={() => setShowExportModal(false)}
          result={view_}
          settledCount={settledCount}
        />
      )}
    </MotionConfig>
  );
}