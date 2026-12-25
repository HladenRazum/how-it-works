"use client";

import { Check, ChevronDown, ChevronRight, Globe, Loader2, RefreshCw, Split, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Diagram } from "@/components/Diagram";
import { LevelSwitch } from "@/components/LevelSwitch";
import { TopicImage } from "@/components/TopicImage";
import { MODE_LABELS, MODE_OPTIONS } from "@/lib/client/labels";
import {
  LEARNING_LEVEL_LABELS,
  type LearningLevel,
  type LevelContent,
  type RequestedMode,
  type StoredNode,
  type Tree,
} from "@/lib/schema/node";
import { ancestorPath, contentFor } from "@/lib/tree";

interface Props {
  tree: Tree;
  node: StoredNode;
  level: LearningLevel;
  onLevelChange: (level: LearningLevel) => void;
  /** The explanation being streamed for this node, if any. */
  explain: { level: LearningLevel; content: Partial<LevelContent>; error?: string } | null;
  /** Some generation is running (only one at a time). */
  busy: boolean;
  /** This node is the one being broken down. */
  busyHere: boolean;
  jobError: { error?: string; retry?: () => void } | null;
  onSelect: (id: string) => void;
  onBreakDown: (mode: RequestedMode) => void;
  onRegenerateChildren: () => void;
  onRegenerateExplanation: () => void;
  onCancel: () => void;
}

function Block({ label, children, tinted }: { label: string; children: React.ReactNode; tinted?: boolean }) {
  return (
    <div className={tinted ? "rounded-[10px] bg-panel px-3 py-2.5" : ""}>
      <small className="mb-0.5 block text-[11px] font-semibold text-mute">{label}</small>
      {children}
    </div>
  );
}

/** Side panel (spec 3.2, walkthrough "Read a node"): where it sits, its text, and the actions. */
export function SidePanel(props: Props) {
  const { tree, node, level, explain } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [mode, setMode] = useState<RequestedMode>("auto");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  const path = ancestorPath(tree, node.node_id).slice(0, -1);
  const parent = path[path.length - 1];
  const stored = node.content[level];
  const streaming = explain && explain.level === level && !explain.error ? explain.content : null;
  const text: Partial<LevelContent> | undefined = streaming ?? stored ?? contentFor(node, level);
  const stale = !streaming && !stored; // showing another level's text while the new one loads
  const typingField = streaming
    ? (["examples", "analogy", "explanation", "summary"] as const).find((k) => streaming[k] !== undefined)
    : undefined;

  const children = node.children.map((id) => tree.nodes[id]).filter(Boolean);
  const requested = children[0]?.generation_metadata.requested_mode;
  const chosenByAI = !requested || requested === "auto";

  return (
    <aside className="flex min-h-0 flex-1 flex-col bg-card">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-3 pt-[18px]">
        <div className="text-xs text-mute">
          {path.length ? (
            path.map((p, i) => (
              <span key={p.node_id}>
                {i > 0 && " › "}
                <button type="button" onClick={() => props.onSelect(p.node_id)} className="hover:text-ink hover:underline">
                  {p.title}
                </button>
              </span>
            ))
          ) : (
            <>Your question: {tree.topic}</>
          )}
        </div>
        <h2 className="font-display text-[22px] font-extrabold leading-[1.1]">{node.title}</h2>
        <div className="md:hidden">
          <LevelSwitch value={level} onChange={props.onLevelChange} />
        </div>
        {(node.relationship || node.decomposition_mode) && (
          <div className="flex flex-wrap gap-1.5">
            {node.relationship && parent && (
              <span className="inline-flex items-center rounded-full bg-accbg px-2.5 py-0.5 text-xs font-semibold text-acc">
                {node.relationship.label} · {parent.title}
              </span>
            )}
            {node.decomposition_mode && (
              <span
                title={node.decomposition_reason}
                className="inline-flex items-center rounded-full bg-hotbg px-2.5 py-0.5 text-xs font-semibold text-hot"
              >
                {chosenByAI ? "AI chose" : "You chose"} {MODE_LABELS[node.decomposition_mode]}
                {chosenByAI && node.decomposition_reason ? `: ${node.decomposition_reason}` : ""}
              </span>
            )}
          </div>
        )}
        {text?.summary && (
          <p className={`text-sm font-medium ${typingField === "summary" ? "typing" : ""} ${stale ? "opacity-50" : ""}`}>
            {text.summary}
          </p>
        )}

        <div className="flex gap-1 border-b border-line" role="tablist">
          <span role="tab" aria-selected className="-mb-px border-b-2 border-acc px-2.5 py-[7px] font-semibold">
            Explain
          </span>
          <span
            role="tab"
            aria-selected={false}
            aria-disabled
            title="Find online arrives in week 3"
            className="-mb-px border-b-2 border-transparent px-2.5 py-[7px] font-semibold text-mute/60"
          >
            Find online
          </span>
        </div>

        {stale && !explain?.error && (
          <p className="flex items-center gap-2 text-xs text-mute">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Rewriting for {LEARNING_LEVEL_LABELS[level]}…
          </p>
        )}
        {explain?.error && (
          <p className="rounded-[10px] bg-hotbg px-3 py-2 text-xs text-hot">
            Couldn&apos;t rewrite this: {explain.error}{" "}
            <button type="button" onClick={props.onRegenerateExplanation} className="font-semibold underline">
              Try again
            </button>
          </p>
        )}

        <div className={`flex flex-col gap-3 ${stale ? "opacity-50" : ""}`}>
          {text?.explanation && (
            <Block label="Explanation">
              <p className={`whitespace-pre-line ${typingField === "explanation" ? "typing" : ""}`}>{text.explanation}</p>
            </Block>
          )}
          {/* Visuals wait until the text is complete, so they don't jump around while it streams in. */}
          {!streaming && <Diagram data={text?.diagram} />}
          {!streaming && text?.image_search && <TopicImage key={text.image_search} search={text.image_search} />}
          {text?.analogy && (
            <Block label="Analogy" tinted>
              <p className={typingField === "analogy" ? "typing" : ""}>{text.analogy}</p>
            </Block>
          )}
          {text?.examples && text.examples.length > 0 && (
            <Block label={text.examples.length > 1 ? "Examples" : "Example"}>
              <ul className="list-disc pl-4">
                {text.examples.map((ex, i) => (
                  <li key={i}>{ex}</li>
                ))}
              </ul>
            </Block>
          )}
          {(node.inputs.length > 0 || node.outputs.length > 0) && (
            <div className="grid grid-cols-2 gap-3">
              {node.inputs.length > 0 && (
                <Block label="Takes in">
                  <p>{node.inputs.join(", ")}</p>
                </Block>
              )}
              {node.outputs.length > 0 && (
                <Block label="Produces">
                  <p>{node.outputs.join(", ")}</p>
                </Block>
              )}
            </div>
          )}
        </div>

        {(children.length > 0 || props.busyHere) && (
          <div>
            <small className="mb-1 block text-[11px] font-semibold text-mute">
              {node.decomposition_mode ? MODE_LABELS[node.decomposition_mode] : "Parts"} · {children.length}
              {props.busyHere ? " so far" : ""}
            </small>
            <ul className="divide-y divide-line border-y border-line">
              {children.map((c) => (
                <li key={c.node_id}>
                  <button
                    type="button"
                    onClick={() => props.onSelect(c.node_id)}
                    className="flex w-full items-center gap-2 py-2 text-left hover:text-acc"
                  >
                    <span className="min-w-0 flex-1">
                      <b className="block font-semibold">{c.title}</b>
                      <span className="line-clamp-1 text-xs text-mute">{contentFor(c, level)?.summary}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 flex-none text-mute" aria-hidden />
                  </button>
                </li>
              ))}
              {props.busyHere && (
                <li className="flex items-center gap-2 py-2 text-xs text-mute">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> More on the way…
                </li>
              )}
            </ul>
          </div>
        )}
        {props.jobError && (
          <p className="rounded-[10px] bg-hotbg px-3 py-2 text-xs text-hot">
            Stopped: {props.jobError.error}{" "}
            {props.jobError.retry && (
              <button type="button" onClick={props.jobError.retry} className="font-semibold underline">
                Try again
              </button>
            )}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2.5 border-t border-line px-5 pb-4 pt-3">
        <div className="flex flex-wrap gap-3.5 text-xs text-mute">
          <button
            type="button"
            onClick={props.onRegenerateExplanation}
            disabled={!!streaming}
            className="inline-flex items-center gap-1 hover:text-ink disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Regenerate explanation
          </button>
          {children.length > 0 && (
            <button
              type="button"
              onClick={props.onRegenerateChildren}
              disabled={props.busy}
              className="inline-flex items-center gap-1 hover:text-ink disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Regenerate children
            </button>
          )}
        </div>
        <div className="relative flex gap-2" ref={menuRef}>
          {menuOpen && (
            <div
              role="menu"
              className="absolute bottom-[42px] left-0 right-0 z-10 rounded-xl border border-line2 bg-card p-1.5 shadow-[0_14px_34px_-10px_rgba(0,0,0,.3)]"
            >
              {MODE_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={mode === o.value}
                  onClick={() => {
                    setMode(o.value);
                    setMenuOpen(false);
                  }}
                  className={`grid w-full grid-cols-[18px_1fr] gap-x-2 rounded-lg px-2.5 py-2 text-left ${
                    mode === o.value ? "bg-accbg" : "hover:bg-panel"
                  }`}
                >
                  <span className="font-bold text-acc">{mode === o.value && <Check className="h-4 w-4" />}</span>
                  <b className="text-[13px]">{o.label}</b>
                  <span className="col-start-2 text-xs text-mute">{o.hint}</span>
                </button>
              ))}
            </div>
          )}
          {props.busyHere ? (
            <button
              type="button"
              onClick={props.onCancel}
              className="inline-flex h-8 flex-[1.4] items-center justify-center gap-1.5 rounded-[9px] border border-line2 bg-card font-semibold"
            >
              <Square className="h-3.5 w-3.5" aria-hidden /> Stop
            </button>
          ) : (
            <div className="flex flex-[1.4]">
              <button
                type="button"
                disabled={props.busy}
                onClick={() => props.onBreakDown(mode)}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-l-[9px] bg-acc px-3 font-semibold text-white disabled:opacity-50"
              >
                <Split className="h-[15px] w-[15px]" aria-hidden />
                {mode === "auto" ? "Break it down" : `Break into ${MODE_LABELS[mode].toLowerCase()}`}
              </button>
              <button
                type="button"
                disabled={props.busy}
                aria-label="Choose how to break it down"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex h-8 items-center rounded-r-[9px] border-l border-white/35 bg-acc px-2 text-white disabled:opacity-50"
              >
                <ChevronDown className="h-[15px] w-[15px]" aria-hidden />
              </button>
            </div>
          )}
          <button
            type="button"
            disabled
            title="Find online arrives in week 3"
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] border border-line2 bg-card font-semibold text-mute"
          >
            <Globe className="h-[15px] w-[15px]" aria-hidden /> Find online
          </button>
        </div>
      </div>
    </aside>
  );
}
