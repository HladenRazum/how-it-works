"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  type OnNodesChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { type CardNode, NodeCard } from "@/components/NodeCard";

const nodeTypes = { card: NodeCard };

export interface FitRequest {
  /** Changes whenever the canvas should re-fit. */
  key: number;
  /** Nodes to fit; all nodes when empty. */
  ids: string[];
}

interface CanvasProps {
  nodes: CardNode[];
  edges: Edge[];
  onSelect: (id: string) => void;
  /** Called while a node is dragged, with how far it moved since the last call. Its branch moves with it. */
  onMove: (id: string, dx: number, dy: number) => void;
  fit: FitRequest;
}

function Flow({ nodes, edges, onSelect, onMove, fit }: CanvasProps) {
  const flow = useReactFlow();
  const [dragging, setDragging] = useState(false);
  // The nodes are rebuilt on every change (and on every step of a drag), so React Flow would forget each card's
  // measured size and hide it until it is measured again, which flickers and breaks dragging. Keep the sizes here.
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  const measuredNodes = useMemo(
    () => nodes.map((n) => (sizes[n.id] ? { ...n, measured: sizes[n.id] } : n)),
    [nodes, sizes],
  );
  const onNodesChange: OnNodesChange<CardNode> = (changes) => {
    const next: Record<string, { width: number; height: number }> = {};
    for (const c of changes) {
      if (c.type !== "dimensions" || !c.dimensions) continue;
      const old = sizes[c.id];
      if (old?.width !== c.dimensions.width || old?.height !== c.dimensions.height) next[c.id] = c.dimensions;
    }
    if (Object.keys(next).length) setSizes((s) => ({ ...s, ...next }));
  };

  // The positions are controlled from outside, so turn a drag into a move of the dragged node's branch.
  const drag = (node: CardNode) => {
    const current = nodes.find((n) => n.id === node.id);
    if (!current) return;
    const dx = node.position.x - current.position.x;
    const dy = node.position.y - current.position.y;
    if (dx || dy) onMove(node.id, dx, dy);
  };

  useEffect(() => {
    // Wait a frame so newly added nodes are measured before fitting.
    const t = window.setTimeout(() => {
      void flow.fitView({
        nodes: fit.ids.length ? fit.ids.map((id) => ({ id })) : undefined,
        duration: 400,
        padding: 0.25,
        maxZoom: 1.1,
      });
    }, 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit.key]);

  return (
    <ReactFlow
      className={`hiw-flow${dragging ? " is-dragging" : ""}`}
      nodes={measuredNodes}
      edges={edges}
      onNodesChange={onNodesChange}
      nodeTypes={nodeTypes}
      nodesDraggable
      onNodeDragStart={() => setDragging(true)}
      onNodeDrag={(_, node) => drag(node)}
      onNodeDragStop={(_, node) => {
        drag(node);
        setDragging(false);
      }}
      nodesConnectable={false}
      elementsSelectable={false}
      edgesFocusable={false}
      onNodeClick={(_, node) => {
        if (node.data.state !== "ghost" && node.data.state !== "streaming") onSelect(node.id);
      }}
      minZoom={0.2}
      maxZoom={1.75}
      fitView
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--line2)" />
      <Controls showInteractive={false} position="bottom-right" />
    </ReactFlow>
  );
}

/** The interactive canvas (spec 6.2): pan, zoom, select, collapse, auto layout, and dragging branches. */
export function TreeCanvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  );
}
