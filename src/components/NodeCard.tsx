"use client";

import { Handle, type Node, type NodeProps, Position, useUpdateNodeInternals } from "@xyflow/react";
import { memo, useEffect } from "react";
import type { Direction } from "@/lib/client/layout";

export type CardState = "default" | "selected" | "new" | "streaming" | "ghost";

export type CardData = {
  title: string;
  summary: string;
  isRoot: boolean;
  state: CardState;
  /** Number of children, or null when not yet broken down. */
  childCount: number | null;
  collapsed: boolean;
  onPath: boolean;
  direction: Direction;
  onToggle?: () => void;
};

export type CardNode = Node<CardData, "card">;

/** Node card (spec 6.3): title, short summary, child count or "+". The root shows the user's whole question. */
function NodeCardImpl({ id, data }: NodeProps<CardNode>) {
  const { title, summary, isRoot, state, childCount, collapsed, direction } = data;
  const horizontal = direction === "LR";
  const ghost = state === "ghost";

  // React Flow remembers where lines attach to a card, so tell it when the layout direction moves those points.
  const updateNodeInternals = useUpdateNodeInternals();
  useEffect(() => updateNodeInternals(id), [id, direction, updateNodeInternals]);

  const base =
    "relative rounded-xl border text-left shadow-[0_1px_2px_rgba(0,0,0,.06)] transition-[border-color,box-shadow] duration-500";
  // These sizes must match the ones in lib/client/layout.ts.
  const size = isRoot ? "min-h-[74px] w-[320px] px-5 py-4" : "h-[74px] w-[212px] px-3 py-2.5";
  const look = ghost
    ? "border-dashed border-line2 bg-transparent shadow-none"
    : isRoot
      ? "border-sun bg-sun text-sunink"
      : state === "streaming"
        ? "border-dashed border-hot bg-card"
        : "border-line2 bg-card";
  const ring =
    state === "selected"
      ? "!border-2 !border-acc shadow-[0_0_0_5px_var(--accbg)]"
      : state === "new"
        ? "!border-hot shadow-[0_0_0_4px_var(--hotbg)]"
        : data.onPath && !isRoot
          ? "!border-acc/60"
          : "";

  return (
    <div className={`${base} ${size} ${look} ${ring}`} aria-busy={ghost || state === "streaming"}>
      <Handle type="target" position={horizontal ? Position.Left : Position.Top} isConnectable={false} />
      {state === "new" && (
        <span className="absolute -top-2.5 left-2.5 rounded-md bg-hot px-1.5 text-[10px] font-semibold leading-4 text-white">
          new
        </span>
      )}
      {ghost ? (
        <>
          <span className="mb-2 mt-1 block h-3.5 w-3/5 rounded bg-line" />
          <span className="block h-3 w-[90%] rounded bg-line" />
        </>
      ) : isRoot ? (
        <>
          <small className="mb-1 block text-[11px] font-semibold text-sunink/75">Your question</small>
          <b className="block break-words font-display text-xl font-extrabold leading-[1.2]">{title}</b>
          {summary && <span className="mt-2 line-clamp-2 text-xs leading-[1.35] text-sunink/80">{summary}</span>}
        </>
      ) : (
        <>
          <b className="mb-0.5 block truncate font-display text-sm font-bold">{title}</b>
          <span className="line-clamp-2 text-xs leading-[1.35] text-mute">{summary}</span>
        </>
      )}
      {!ghost && state !== "streaming" && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            data.onToggle?.();
          }}
          title={childCount ? (collapsed ? "Show children" : "Hide children") : "Not broken down yet"}
          aria-label={childCount ? (collapsed ? `Show ${childCount} children` : "Hide children") : "Not broken down yet"}
          className={`nodrag absolute grid h-[22px] w-[22px] place-items-center rounded-full text-[11px] font-bold ${
            horizontal ? "-right-[11px] top-1/2 -translate-y-1/2" : "-bottom-[11px] left-1/2 -translate-x-1/2"
          } ${
            childCount
              ? collapsed
                ? "border border-ink bg-card text-ink"
                : "bg-ink text-bg"
              : "pointer-events-none border border-line2 bg-card text-sm font-medium text-mute"
          } ${isRoot && childCount ? "ring-2 ring-card" : ""}`}
        >
          {childCount ? (collapsed ? `+${childCount}` : childCount) : "+"}
        </button>
      )}
      <Handle type="source" position={horizontal ? Position.Right : Position.Bottom} isConnectable={false} />
    </div>
  );
}

export const NodeCard = memo(NodeCardImpl);
