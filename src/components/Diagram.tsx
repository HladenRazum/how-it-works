"use client";

import { useId } from "react";
import { BOX_HEIGHT, BOX_WIDTH, cleanDiagram, layoutDiagram } from "@/lib/diagram";
import type { Diagram as DiagramData } from "@/lib/schema/node";

/** How much a small diagram may grow when the side panel is made wider. */
const MAX_ZOOM = 1.2;

/** Draws the AI's boxes and arrows as an SVG in the app's own colours. Draws nothing when there is no usable diagram. */
export function Diagram({ data }: { data: DiagramData | undefined }) {
  const arrowheadId = useId();
  const diagram = cleanDiagram(data);
  if (!diagram) return null;

  const { width, height, boxes, arrows } = layoutDiagram(diagram);
  const description = diagram.arrows.map((a) => `${a.from} → ${a.label ? `${a.label} → ` : ""}${a.to}`).join("; ");

  return (
    <figure data-testid="diagram" className="rounded-[10px] border border-line bg-panel p-3">
      <svg
        role="img"
        aria-label={`Diagram: ${diagram.caption}. ${description}`}
        viewBox={`0 0 ${width} ${height}`}
        className="mx-auto block w-full"
        style={{ maxWidth: width * MAX_ZOOM }}
      >
        <defs>
          <marker id={arrowheadId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L8 4 L0 8 z" fill="var(--acc)" />
          </marker>
        </defs>
        {arrows.map((arrow, i) => (
          <polyline
            key={i}
            points={arrow.points.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke="var(--acc)"
            strokeWidth="1.5"
            strokeLinejoin="round"
            markerEnd={`url(#${arrowheadId})`}
          />
        ))}
        {boxes.map((box) => (
          <g key={box.name}>
            <rect x={box.x} y={box.y} width={BOX_WIDTH} height={BOX_HEIGHT} rx="9" fill="var(--card)" stroke="var(--line2)" />
            {/* foreignObject lets the browser wrap long names, which plain SVG text can't do. */}
            <foreignObject x={box.x} y={box.y} width={BOX_WIDTH} height={BOX_HEIGHT}>
              <div className="flex h-full items-center justify-center px-2 text-center text-[12px] font-semibold leading-[1.2] text-ink">
                <span className="line-clamp-3">{box.name}</span>
              </div>
            </foreignObject>
          </g>
        ))}
        {/* Labels go last, with an outline in the background colour, so lines never run through the words. */}
        {arrows.map((arrow, i) => (
          <text
            key={i}
            x={arrow.labelX}
            y={arrow.labelY}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="11"
            fill="var(--mute)"
            stroke="var(--panel)"
            strokeWidth="5"
            paintOrder="stroke"
          >
            {arrow.label}
          </text>
        ))}
      </svg>
      {diagram.caption && <figcaption className="mt-2 text-center text-xs text-mute">{diagram.caption}</figcaption>}
    </figure>
  );
}
