"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useEffect } from "react";
import { type CardNode, NodeCard } from "@/components/NodeCard";

const nodeTypes = { card: NodeCard };

export interface FitRequest {
  /** Changes whenever the canvas should re-fit. */
  key: number;
  /** Nodes to fit; all nodes when empty. */
  ids: string[];
}

function Flow({
  nodes,
  edges,
  onSelect,
  fit,
}: {
  nodes: CardNode[];
  edges: Edge[];
  onSelect: (id: string) => void;
  fit: FitRequest;
}) {
  const flow = useReactFlow();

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
      className="hiw-flow"
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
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

/** The interactive canvas (spec 6.2): pan, zoom, select, collapse, auto layout. */
export function TreeCanvas(props: {
  nodes: CardNode[];
  edges: Edge[];
  onSelect: (id: string) => void;
  fit: FitRequest;
}) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  );
}
