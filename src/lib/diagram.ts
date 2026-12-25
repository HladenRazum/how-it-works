import dagre from "@dagrejs/dagre";
import type { Diagram } from "@/lib/schema/node";

/** Checks and positions the diagrams the AI describes. Drawing them is up to components/Diagram.tsx. */

const MAX_BOXES = 8;

export const BOX_WIDTH = 140;
export const BOX_HEIGHT = 50;
const LABEL_WIDTH = 100;
const LABEL_HEIGHT = 18;

/**
 * Repairs small mistakes in the AI's answer, such as an arrow to a box that doesn't exist,
 * so one bad arrow doesn't cost us the whole diagram. Returns null when there is nothing to draw.
 */
export function cleanDiagram(diagram: Diagram | undefined): Diagram | null {
  if (!diagram) return null;
  const simplify = (name: string) => name.trim().toLowerCase();

  const boxByName = new Map<string, string>();
  for (const box of diagram.boxes) {
    const name = simplify(box);
    if (name && !boxByName.has(name) && boxByName.size < MAX_BOXES) boxByName.set(name, box.trim());
  }

  const arrows: Diagram["arrows"] = [];
  for (const arrow of diagram.arrows) {
    const from = boxByName.get(simplify(arrow.from));
    const to = boxByName.get(simplify(arrow.to));
    if (!from || !to || from === to) continue;
    const alreadyThere = arrows.some((a) => a.from === from && a.to === to);
    if (!alreadyThere) arrows.push({ from, to, label: arrow.label.trim() });
  }

  if (arrows.length === 0) return null;
  // A box that no arrow touches would float on its own and explain nothing.
  const boxes = [...boxByName.values()].filter((box) => arrows.some((a) => a.from === box || a.to === box));
  return { caption: diagram.caption.trim(), boxes, arrows };
}

export interface DiagramLayout {
  width: number;
  height: number;
  /** x and y are the top-left corner. */
  boxes: { name: string; x: number; y: number }[];
  /** labelX and labelY are the middle of the label. */
  arrows: { label: string; points: { x: number; y: number }[]; labelX: number; labelY: number }[];
}

/** Positions a cleaned diagram from top to bottom with Dagre, the library that also lays out the tree. */
export function layoutDiagram(diagram: Diagram): DiagramLayout {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "TB", nodesep: 24, ranksep: 24, marginx: 6, marginy: 6 });
  for (const box of diagram.boxes) g.setNode(box, { width: BOX_WIDTH, height: BOX_HEIGHT });
  for (const arrow of diagram.arrows) {
    const labelSize = arrow.label ? { width: LABEL_WIDTH, height: LABEL_HEIGHT } : { width: 0, height: 0 };
    g.setEdge(arrow.from, arrow.to, { ...labelSize, labelpos: "c" });
  }
  dagre.layout(g);

  const boxes = diagram.boxes.map((name) => {
    const center = g.node(name);
    return { name, x: center.x - BOX_WIDTH / 2, y: center.y - BOX_HEIGHT / 2 };
  });
  const arrows = diagram.arrows.map((arrow) => {
    const edge = g.edge(arrow.from, arrow.to);
    const points = edge.points ?? [];
    const middle = points[Math.floor(points.length / 2)];
    return { label: arrow.label, points, labelX: edge.x ?? middle.x, labelY: edge.y ?? middle.y };
  });
  const size = g.graph();
  return { width: size.width ?? 0, height: size.height ?? 0, boxes, arrows };
}
