"use client";

import type { Edge } from "@xyflow/react";
import { ArrowDownUp, ArrowLeftRight, LayoutGrid, Loader2, PanelLeft, PanelRight, Plus, RotateCcw, Square, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Drawer } from "@/components/Drawer";
import { LevelSwitch } from "@/components/LevelSwitch";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";
import type { CardNode, CardState } from "@/components/NodeCard";
import { SidePanel } from "@/components/SidePanel";
import { type FitRequest, TreeCanvas } from "@/components/TreeCanvas";
import { UsageBadge } from "@/components/UsageBadge";
import type { ChildPreview, ExpandEvent, ExplainEvent, TreeEvent } from "@/lib/ai/events";
import { type Direction, layoutTree, NODE_HEIGHT, ROOT_WIDTH } from "@/lib/client/layout";
import { postStream } from "@/lib/client/ndjson";
import {
  addUsage,
  type DrawerSettings,
  loadDrawer,
  loadMoves,
  loadTree,
  loadUsage,
  type Moves,
  saveDrawer,
  saveMoves,
  saveTree,
  type TreeUsage,
} from "@/lib/client/storage";
import type {
  GeneratedNode,
  LearningLevel,
  LevelContent,
  RequestedMode,
  Tree,
} from "@/lib/schema/node";
import {
  addChild,
  ancestorPath,
  contentFor,
  createTreeFromRoot,
  nodeContext,
  removeChildren,
  setContent,
} from "@/lib/tree";

/** A generation in progress: creating the tree, or breaking a node down. */
interface Job {
  kind: "create" | "expand";
  /** The node being broken down; null while the root is still being created. */
  nodeId: string | null;
  label: string;
  previews: Record<number, ChildPreview>;
  /** Indices of children that have been added to the tree or dropped. */
  settled: number[];
  added: number;
  status: "running" | "error";
  error?: string;
  retry?: () => void;
  controller: AbortController;
}

interface ExplainJob {
  nodeId: string;
  level: LearningLevel;
  content: Partial<LevelContent>;
  error?: string;
  controller: AbortController;
}

const IS_DEVELOPMENT = process.env.NODE_ENV === "development";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function Workspace({ id, topic, level: initialLevel }: { id: string; topic?: string; level: LearningLevel }) {
  const [tree, setTreeState] = useState<Tree | null>(() => loadTree(id));
  const treeRef = useRef<Tree | null>(tree);
  const [draftRoot, setDraftRoot] = useState<Partial<GeneratedNode> | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const jobRef = useRef<Job | null>(null);
  const [explain, setExplain] = useState<ExplainJob | null>(null);
  const explainRef = useRef<ExplainJob | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => tree?.root_id ?? null);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [direction, setDirection] = useState<Direction>("LR");
  /** Where the user dragged nodes, relative to the automatic layout. A node's move also carries its branch. */
  const [moves, setMoves] = useState<Moves>(() => loadMoves(id, "LR"));
  const [drawer, setDrawer] = useState<DrawerSettings>(loadDrawer);
  const [fit, setFit] = useState<FitRequest>({ key: 0, ids: [] });
  const [undo, setUndo] = useState<{ tree: Tree; label: string } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [usage, setUsage] = useState<TreeUsage | null>(() => loadUsage(id));
  const [provider, setProvider] = useState<string | null>(null);

  const level: LearningLevel = tree?.learning_level ?? initialLevel;

  // --- tree updates ---------------------------------------------------------

  const commit = useCallback((next: Tree) => {
    treeRef.current = next;
    setTreeState(next);
    setSaveFailed(!saveTree(next));
  }, []);

  /** Applies a change to a copy of the current tree, saves it, and returns the change's result. */
  const mutate = useCallback(
    <R,>(change: (draft: Tree) => R): R | undefined => {
      const current = treeRef.current;
      if (!current) return undefined;
      const draft = structuredClone(current);
      const result = change(draft);
      commit(draft);
      return result;
    },
    [commit],
  );

  const updateJob = useCallback((change: (j: Job) => Job | null) => {
    const current = jobRef.current;
    if (!current) return;
    const next = change(current);
    jobRef.current = next;
    setJob(next);
  }, []);

  const startJob = useCallback((j: Job) => {
    jobRef.current?.controller.abort();
    jobRef.current = j;
    setJob(j);
  }, []);

  const refit = (ids: string[] = []) => setFit((f) => ({ key: f.key + 1, ids }));

  const markNew = (nodeId: string) => setNewIds((s) => new Set(s).add(nodeId));

  // --- create ---------------------------------------------------------------

  const create = useCallback(
    async (text: string, lvl: LearningLevel) => {
      const controller = new AbortController();
      const signal = controller.signal;
      startJob({
        kind: "create",
        nodeId: null,
        label: "Mapping",
        previews: {},
        settled: [],
        added: 0,
        status: "running",
        controller,
      });
      setDraftRoot(null);
      let rootId: string | null = null;
      let metadata: Extract<TreeEvent, { type: "root" }>["metadata"] | null = null;
      try {
        for await (const event of postStream<TreeEvent>("/api/tree", { topic: text, level: lvl }, signal)) {
          if (signal.aborted) return;
          switch (event.type) {
            case "root_partial":
              setDraftRoot(event.root);
              break;
            case "root": {
              metadata = event.metadata;
              const created = createTreeFromRoot(text, lvl, event.root, event.metadata, id);
              rootId = created.root_id;
              commit(created);
              setDraftRoot(null);
              setSelectedId(created.root_id);
              updateJob((j) => ({ ...j, nodeId: created.root_id }));
              refit();
              break;
            }
            case "child_preview":
              updateJob((j) => ({ ...j, previews: { ...j.previews, [event.index]: event } }));
              break;
            case "child": {
              if (!rootId || !metadata) break;
              const meta = metadata;
              const parent = rootId;
              const added = mutate((t) => addChild(t, parent, event.node, meta));
              if (added) markNew(added.node_id);
              updateJob((j) => ({ ...j, settled: [...j.settled, event.index], added: j.added + 1 }));
              refit();
              break;
            }
            case "child_invalid":
              updateJob((j) => ({ ...j, settled: [...j.settled, event.index] }));
              break;
            case "done":
              updateJob(() => null);
              window.history.replaceState(null, "", `/tree/${id}`);
              refit();
              break;
            case "usage":
              setUsage(addUsage(id, event));
              break;
            case "error":
              throw new Error(event.message);
          }
        }
      } catch (err) {
        if (signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        if (!treeRef.current) {
          updateJob((j) => ({ ...j, status: "error", error: message, retry: () => void create(text, lvl) }));
        } else {
          // Keep what arrived; the rest can be added with Break it down.
          const r = treeRef.current.root_id;
          updateJob((j) => ({ ...j, status: "error", error: message, retry: () => void expand(r, "auto") }));
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );

  // --- break it down ----------------------------------------------------------

  const expand = useCallback(
    async (nodeId: string, mode: RequestedMode, options: { replace?: boolean } = {}) => {
      const current = treeRef.current;
      if (!current?.nodes[nodeId]) return;
      const lvl = current.learning_level;
      if (options.replace && current.nodes[nodeId].children.length) {
        setUndo({ tree: current, label: "Children regenerated" });
        mutate((t) => removeChildren(t, nodeId));
      }
      setCollapsed((s) => {
        const next = new Set(s);
        next.delete(nodeId);
        return next;
      });
      const context = nodeContext(treeRef.current!, nodeId, lvl);
      const controller = new AbortController();
      const signal = controller.signal;
      startJob({
        kind: "expand",
        nodeId,
        label: `Breaking down ${current.nodes[nodeId].title}`,
        previews: {},
        settled: [],
        added: 0,
        status: "running",
        controller,
      });
      let metadata: Extract<ExpandEvent, { type: "mode" }>["metadata"] | null = null;
      try {
        for await (const event of postStream<ExpandEvent>("/api/expand", { context, level: lvl, mode }, signal)) {
          if (signal.aborted) return;
          switch (event.type) {
            case "mode":
              metadata = event.metadata;
              mutate((t) => {
                t.nodes[nodeId].decomposition_mode = event.mode;
                t.nodes[nodeId].decomposition_reason = event.reason;
              });
              break;
            case "child_preview":
              updateJob((j) => ({ ...j, previews: { ...j.previews, [event.index]: event } }));
              break;
            case "child": {
              if (!metadata) break;
              const meta = metadata;
              const added = mutate((t) => addChild(t, nodeId, event.node, meta));
              if (added) markNew(added.node_id);
              updateJob((j) => ({ ...j, settled: [...j.settled, event.index], added: j.added + 1 }));
              const t = treeRef.current!;
              refit([nodeId, ...t.nodes[nodeId].children]);
              break;
            }
            case "child_invalid":
              updateJob((j) => ({ ...j, settled: [...j.settled, event.index] }));
              break;
            case "done":
              updateJob(() => null);
              break;
            case "usage":
              setUsage(addUsage(id, event));
              break;
            case "error":
              throw new Error(event.message);
          }
        }
      } catch (err) {
        if (signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        updateJob((j) => ({ ...j, status: "error", error: message, retry: () => void expand(nodeId, mode) }));
      }
    },
    [id, mutate, startJob, updateJob],
  );

  // --- explain ------------------------------------------------------------------

  const runExplain = useCallback(
    async (nodeId: string, lvl: LearningLevel, options: { replace?: boolean } = {}) => {
      const current = treeRef.current;
      if (!current?.nodes[nodeId]) return;
      if (options.replace) setUndo({ tree: current, label: "Explanation regenerated" });
      explainRef.current?.controller.abort();
      const controller = new AbortController();
      const signal = controller.signal;
      const start: ExplainJob = { nodeId, level: lvl, content: {}, controller };
      explainRef.current = start;
      setExplain(start);
      const set = (next: ExplainJob | null) => {
        explainRef.current = next;
        setExplain(next);
      };
      try {
        const context = nodeContext(current, nodeId, lvl);
        for await (const event of postStream<ExplainEvent>(
          "/api/explain",
          { context, level: lvl, style: "default" },
          signal,
        )) {
          if (signal.aborted) return;
          if (event.type === "partial") set({ ...start, content: event.content });
          else if (event.type === "done") {
            mutate((t) => setContent(t, nodeId, lvl, event.content));
            set(null);
          } else if (event.type === "usage") setUsage(addUsage(id, event));
          else throw new Error(event.message);
        }
      } catch (err) {
        if (signal.aborted) return;
        set({ ...start, error: err instanceof Error ? err.message : String(err) });
      }
    },
    [id, mutate],
  );

  // --- effects -----------------------------------------------------------------

  // Start creating the tree when the page opens with a topic and nothing is saved yet.
  useEffect(() => {
    if (treeRef.current || !topic || !UUID.test(id)) return;
    void create(topic, initialLevel);
    return () => jobRef.current?.controller.abort();
  }, [create, id, topic, initialLevel]);

  useEffect(() => {
    fetch("/api/provider")
      .then((r) => r.json())
      .then((p: { provider: string }) => setProvider(p.provider))
      .catch(() => setProvider(null));
  }, []);

  // Other nodes switch level lazily: when one is opened without text at the current level, fetch it.
  useEffect(() => {
    if (!tree || !selectedId || !tree.nodes[selectedId]) return;
    if (tree.nodes[selectedId].content[level]) return;
    const e = explainRef.current;
    if (e && e.nodeId === selectedId && e.level === level) return;
    void runExplain(selectedId, level);
  }, [tree, selectedId, level, runExplain]);

  // --- actions ---------------------------------------------------------------------

  const select = (nodeId: string) => {
    setSelectedId(nodeId);
    setNewIds((s) => {
      if (!s.has(nodeId)) return s;
      const next = new Set(s);
      next.delete(nodeId);
      return next;
    });
  };

  const toggle = (nodeId: string) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });

  const updateMoves = (next: Moves) => {
    setMoves(next);
    saveMoves(id, direction, next);
  };

  const moveBranch = useCallback(
    (nodeId: string, dx: number, dy: number) => {
      setMoves((m) => {
        const prev = m[nodeId] ?? { x: 0, y: 0 };
        const next = { ...m, [nodeId]: { x: prev.x + dx, y: prev.y + dy } };
        saveMoves(id, direction, next);
        return next;
      });
    },
    [id, direction],
  );

  const changeDirection = () => {
    const next = direction === "LR" ? "TB" : "LR";
    setDirection(next);
    setMoves(loadMoves(id, next));
    refit();
  };

  const changeDrawer = (next: DrawerSettings) => {
    setDrawer(next);
    saveDrawer(next);
  };

  const switchDrawerSide = () => {
    changeDrawer({ ...drawer, side: drawer.side === "right" ? "left" : "right" });
    refit();
  };

  const changeLevel = (lvl: LearningLevel) => {
    if (!treeRef.current) return;
    mutate((t) => {
      t.learning_level = lvl;
    });
  };

  const cancel = () => {
    jobRef.current?.controller.abort();
    jobRef.current = null;
    setJob(null);
  };

  const restore = () => {
    if (!undo) return;
    jobRef.current?.controller.abort();
    jobRef.current = null;
    setJob(null);
    explainRef.current?.controller.abort();
    explainRef.current = null;
    setExplain(null);
    commit(structuredClone(undo.tree));
    setUndo(null);
    refit();
  };

  // --- canvas model -------------------------------------------------------------------

  const { nodes, edges } = useMemo(() => {
    const cards: CardNode[] = [];
    const links: Edge[] = [];
    const path = new Set(tree && selectedId && tree.nodes[selectedId] ? ancestorPath(tree, selectedId).map((n) => n.node_id) : []);
    const card = (nodeId: string, data: Partial<CardNode["data"]> & { title: string; summary: string }): CardNode => ({
      id: nodeId,
      type: "card",
      position: { x: 0, y: 0 },
      data: {
        isRoot: false,
        state: "default",
        childCount: null,
        collapsed: false,
        onPath: false,
        direction,
        ...data,
      },
    });
    const ghostsFor = (parentId: string) => {
      if (!job || job.status !== "running" || job.nodeId !== parentId) return;
      for (const [index, preview] of Object.entries(job.previews)) {
        if (job.settled.includes(Number(index))) continue;
        const pid = `preview:${index}`;
        cards.push(card(pid, { title: preview.title, summary: preview.summary, state: "streaming" }));
        links.push({ id: `e:${pid}`, source: parentId, target: pid });
      }
      cards.push(card("ghost", { title: "", summary: "", state: "ghost" }));
      links.push({ id: "e:ghost", source: parentId, target: "ghost" });
    };

    if (tree) {
      const walk = (nodeId: string) => {
        const n = tree.nodes[nodeId];
        const text = contentFor(n, level);
        const isCollapsed = collapsed.has(nodeId);
        let state: CardState = "default";
        if (nodeId === selectedId) state = "selected";
        else if (newIds.has(nodeId)) state = "new";
        cards.push(
          card(nodeId, {
            title: n.parent_id === null ? tree.topic : n.title,
            summary: text?.summary ?? "",
            isRoot: n.parent_id === null,
            state,
            childCount: n.children.length || null,
            collapsed: isCollapsed,
            onPath: path.has(nodeId),
            onToggle: () => toggle(nodeId),
          }),
        );
        if (isCollapsed) return;
        for (const c of n.children) {
          const child = tree.nodes[c];
          links.push({
            id: `e:${c}`,
            source: nodeId,
            target: c,
            label: child.relationship?.label,
            className: path.has(c) ? "on" : undefined,
            labelBgPadding: [4, 1],
            labelBgStyle: { fill: "var(--panel)" },
          });
          walk(c);
        }
        ghostsFor(nodeId);
      };
      walk(tree.root_id);
    } else if (job) {
      cards.push(
        card("draft-root", {
          title: topic || draftRoot?.title || "…",
          summary: draftRoot?.summary ?? "",
          isRoot: true,
          state: "streaming",
        }),
      );
    }

    const positions = layoutTree(
      cards.map((c) => ({ id: c.id, width: c.data.isRoot ? ROOT_WIDTH : undefined })),
      links,
      direction,
    );
    // The root's height depends on the question. Pin the side facing its children, so extra height never covers them:
    // left to right, its middle stays put; top to bottom, its bottom edge does.
    const root = cards.find((c) => c.data.isRoot);
    if (root) {
      const corner = positions[root.id];
      if (direction === "LR") {
        root.origin = [0, 0.5];
        positions[root.id] = { x: corner.x, y: corner.y + NODE_HEIGHT / 2 };
      } else {
        root.origin = [0.5, 1];
        positions[root.id] = { x: corner.x + ROOT_WIDTH / 2, y: corner.y + NODE_HEIGHT };
      }
    }
    // A dragged node takes its whole branch along, so add up the moves of the node and everything above it.
    const parentOf = new Map(links.map((l) => [l.target, l.source]));
    const shift = new Map<string, { x: number; y: number }>();
    const shiftOf = (nodeId: string): { x: number; y: number } => {
      const known = shift.get(nodeId);
      if (known) return known;
      const parent = parentOf.get(nodeId);
      const above = parent ? shiftOf(parent) : { x: 0, y: 0 };
      const own = moves[nodeId];
      const total = own ? { x: above.x + own.x, y: above.y + own.y } : above;
      shift.set(nodeId, total);
      return total;
    };
    for (const c of cards) {
      const s = shiftOf(c.id);
      c.position = { x: positions[c.id].x + s.x, y: positions[c.id].y + s.y };
      // Placeholders for children still arriving follow their parent but can't be picked up.
      if (c.data.state === "ghost" || c.data.state === "streaming") c.draggable = false;
    }
    return { nodes: cards, edges: links };
  }, [tree, job, draftRoot, selectedId, newIds, collapsed, direction, moves, level, topic]);

  // --- render ----------------------------------------------------------------------------

  const selected = tree && selectedId ? tree.nodes[selectedId] : undefined;
  const crumbs = tree && selected ? ancestorPath(tree, selected.node_id) : [];

  if (!tree && !job) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="font-display text-2xl font-bold">This tree isn&apos;t on this device</h1>
        <p className="max-w-md text-mute">
          Trees are saved in the browser that made them. It may have been made in another browser, or browser data was
          cleared.
        </p>
        <Link href="/" className="rounded-[9px] bg-acc px-4 py-2 font-semibold text-white no-underline">
          Start a new tree
        </Link>
      </div>
    );
  }

  const statusText =
    job &&
    (job.status === "error"
      ? job.error
      : `${job.label}${job.added ? `, ${job.added} so far` : ""}`);

  return (
    <div className="grid h-screen grid-rows-[52px_1fr] text-[13px] leading-[1.45]">
      <header className="flex min-w-0 items-center gap-3.5 border-b border-line bg-card px-4">
        <Logo />
        <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 overflow-hidden text-mute sm:flex">
          {crumbs.map((n, i) => (
            <Fragment key={n.node_id}>
              {i > 0 && <span aria-hidden>›</span>}
              {i === crumbs.length - 1 ? (
                <b className="truncate font-semibold text-ink">{n.title}</b>
              ) : (
                <button type="button" onClick={() => select(n.node_id)} className="truncate hover:text-ink">
                  {n.title}
                </button>
              )}
            </Fragment>
          ))}
          {!tree && <b className="truncate font-semibold text-ink">{draftRoot?.title ?? topic}</b>}
        </nav>
        <div className="flex-1" />
        {provider === "mock" && (
          <span
            className="hidden rounded-full bg-hotbg px-2.5 py-0.5 text-xs font-semibold text-hot lg:inline"
            title="No API key found on the server, so answers are placeholder text. Add a key to .env.local."
          >
            Offline mock
          </span>
        )}
        <div className="hidden md:block">
          <LevelSwitch value={level} onChange={changeLevel} disabled={!tree} />
        </div>
        {Object.keys(moves).length > 0 && (
          <button
            type="button"
            onClick={() => {
              updateMoves({});
              refit();
            }}
            title="Put every node back in its automatic place"
            aria-label="Tidy up layout"
            className="hidden h-8 w-8 place-items-center rounded-[9px] border border-line2 bg-card text-mute hover:text-ink md:grid"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={changeDirection}
          title={direction === "LR" ? "Lay out top to bottom" : "Lay out left to right"}
          aria-label="Change layout direction"
          className="hidden h-8 w-8 place-items-center rounded-[9px] border border-line2 bg-card text-mute hover:text-ink md:grid"
        >
          {direction === "LR" ? <ArrowDownUp className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={switchDrawerSide}
          title={drawer.side === "right" ? "Move the explanation to the left" : "Move the explanation to the right"}
          aria-label="Move the explanation to the other side"
          className="hidden h-8 w-8 shrink-0 place-items-center rounded-[9px] border border-line2 bg-card text-mute hover:text-ink md:grid"
        >
          {drawer.side === "right" ? <PanelLeft className="h-4 w-4" /> : <PanelRight className="h-4 w-4" />}
        </button>
        <ThemeToggle />
        <Link
          href="/"
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-line2 bg-card px-3 font-semibold text-ink no-underline"
        >
          <Plus className="h-[15px] w-[15px]" aria-hidden />
          New tree
        </Link>
      </header>

      <div
        className={`grid min-h-0 grid-cols-1 ${
          drawer.side === "right"
            ? "md:grid-cols-[minmax(0,1fr)_min(var(--drawer-width),60vw)]"
            : "md:grid-cols-[min(var(--drawer-width),60vw)_minmax(0,1fr)]"
        }`}
        style={{ "--drawer-width": `${drawer.width}px` } as React.CSSProperties}
      >
        <div className="relative hidden min-h-0 bg-panel md:block">
          <TreeCanvas nodes={nodes} edges={edges} onSelect={select} onMove={moveBranch} fit={fit} />
          {IS_DEVELOPMENT && usage && <UsageBadge usage={usage} />}
          {(job || undo || saveFailed) && (
            <div className="absolute bottom-3.5 left-4 flex flex-col items-start gap-2">
              {saveFailed && (
                <div className="flex items-center gap-2 rounded-[10px] border border-line bg-card px-3 py-[7px] text-xs">
                  <TriangleAlert className="h-3.5 w-3.5 text-hot" aria-hidden />
                  Couldn&apos;t save to this browser. Storage may be full.
                </div>
              )}
              {undo && !job && (
                <div className="flex items-center gap-2 rounded-[10px] border border-line bg-card px-3 py-[7px] text-xs">
                  {undo.label}.
                  <button type="button" onClick={restore} className="inline-flex items-center gap-1 font-semibold text-acc">
                    <RotateCcw className="h-3 w-3" aria-hidden />
                    Switch back
                  </button>
                  <button type="button" onClick={() => setUndo(null)} aria-label="Dismiss" className="text-mute hover:text-ink">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {job && (
                <div
                  role="status"
                  className="flex max-w-[520px] items-center gap-2 rounded-[10px] border border-line bg-card px-3 py-[7px] text-xs"
                >
                  {job.status === "running" ? (
                    <i className="h-2 w-2 flex-none animate-pulse rounded-full bg-hot" />
                  ) : (
                    <TriangleAlert className="h-3.5 w-3.5 flex-none text-hot" aria-hidden />
                  )}
                  <span className="truncate">{statusText}</span>
                  {job.status === "running" ? (
                    <button type="button" onClick={cancel} className="ml-1 inline-flex items-center gap-1 font-semibold text-mute hover:text-ink">
                      <Square className="h-3 w-3" aria-hidden />
                      Cancel
                    </button>
                  ) : (
                    <>
                      {job.retry && (
                        <button type="button" onClick={job.retry} className="ml-1 font-semibold text-acc">
                          Try again
                        </button>
                      )}
                      <button type="button" onClick={cancel} aria-label="Dismiss" className="text-mute hover:text-ink">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <Drawer settings={drawer} onChange={changeDrawer}>
          {selected && tree ? (
            <SidePanel
              key={selected.node_id}
              tree={tree}
              node={selected}
              level={level}
              onLevelChange={changeLevel}
              explain={explain?.nodeId === selected.node_id ? explain : null}
              busy={job?.status === "running"}
              busyHere={job?.status === "running" && job.nodeId === selected.node_id}
              jobError={job?.status === "error" && job.nodeId === selected.node_id ? job : null}
              onSelect={select}
              onBreakDown={(mode) => void expand(selected.node_id, mode)}
              onRegenerateChildren={() => void expand(selected.node_id, selected.decomposition_mode ?? "auto", { replace: true })}
              onRegenerateExplanation={() => void runExplain(selected.node_id, level, { replace: true })}
              onCancel={cancel}
            />
          ) : (
            <aside className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-card px-5 py-[18px]">
              <div className="text-xs text-mute">Your question: {topic}</div>
              <h2 className={`font-display text-[22px] font-extrabold leading-tight ${draftRoot?.title ? "" : "text-mute"}`}>
                {draftRoot?.title ?? "Mapping your question…"}
              </h2>
              {draftRoot?.summary && <p className="text-sm font-medium">{draftRoot.summary}</p>}
              {job?.status === "error" ? (
                <div className="rounded-[10px] bg-hotbg px-3 py-2.5 text-hot">
                  {job.error}{" "}
                  {job.retry && (
                    <button type="button" onClick={job.retry} className="font-semibold underline">
                      Try again
                    </button>
                  )}
                </div>
              ) : draftRoot?.explanation ? (
                <div>
                  <small className="mb-0.5 block text-[11px] font-semibold text-mute">Explanation</small>
                  <p className="typing">{draftRoot.explanation}</p>
                </div>
              ) : (
                <p className="flex items-center gap-2 text-mute">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Thinking about how to split this up…
                </p>
              )}
            </aside>
          )}
        </Drawer>
      </div>
    </div>
  );
}
