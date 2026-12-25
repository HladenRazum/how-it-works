import dagre from "@dagrejs/dagre";

export type Direction = "LR" | "TB";

export const NODE_WIDTH = 212;
export const NODE_HEIGHT = 74;
/** The root shows the whole question, so it is wider, and as tall as the question needs. */
export const ROOT_WIDTH = 320;

/** Positions nodes with Dagre. Returns top-left coordinates keyed by id. */
export function layoutTree(
  nodes: { id: string; width?: number }[],
  edges: { source: string; target: string }[],
  direction: Direction,
): Record<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: direction, nodesep: direction === "LR" ? 22 : 36, ranksep: direction === "LR" ? 110 : 80 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: n.width ?? NODE_WIDTH, height: NODE_HEIGHT });
  // Dagre stacks siblings in reverse insertion order, so insert edges reversed to keep the model's order top to bottom.
  for (const e of [...edges].reverse()) g.setEdge(e.source, e.target);
  dagre.layout(g);
  const out: Record<string, { x: number; y: number }> = {};
  for (const n of nodes) {
    const p = g.node(n.id);
    out[n.id] = { x: p.x - (n.width ?? NODE_WIDTH) / 2, y: p.y - NODE_HEIGHT / 2 };
  }
  return out;
}
