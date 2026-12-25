import { describe, expect, it } from "vitest";
import { BOX_HEIGHT, BOX_WIDTH, cleanDiagram, layoutDiagram } from "@/lib/diagram";
import { type Diagram, LevelContent } from "@/lib/schema/node";

const rain: Diagram = {
  caption: "Water goes round and round.",
  boxes: ["Ocean", "Cloud", "Rain"],
  arrows: [
    { from: "Ocean", to: "Cloud", label: "evaporates" },
    { from: "Cloud", to: "Rain", label: "cools" },
    { from: "Rain", to: "Ocean", label: "flows back" },
  ],
};

describe("cleanDiagram", () => {
  it("keeps a valid diagram as it is", () => {
    expect(cleanDiagram(rain)).toEqual(rain);
  });

  it("drops an arrow to a missing box but keeps the rest", () => {
    const broken = { ...rain, arrows: [...rain.arrows, { from: "Rain", to: "Moon", label: "?" }] };
    expect(cleanDiagram(broken)).toEqual(rain);
  });

  it("matches box names even when capitals or spaces differ", () => {
    const untidy = { ...rain, arrows: [{ from: " ocean", to: "CLOUD ", label: "evaporates" }] };
    expect(cleanDiagram(untidy)?.arrows).toEqual([{ from: "Ocean", to: "Cloud", label: "evaporates" }]);
  });

  it("drops repeated boxes, repeated arrows and arrows from a box to itself", () => {
    const repeated = {
      ...rain,
      boxes: [...rain.boxes, "ocean"],
      arrows: [...rain.arrows, rain.arrows[0], { from: "Rain", to: "Rain", label: "" }],
    };
    expect(cleanDiagram(repeated)).toEqual(rain);
  });

  it("returns null when there is no diagram, or nothing left to draw", () => {
    expect(cleanDiagram(undefined)).toBeNull();
    expect(cleanDiagram({ caption: "", boxes: [], arrows: [] })).toBeNull();
    expect(cleanDiagram({ ...rain, arrows: [{ from: "Sun", to: "Moon", label: "" }] })).toBeNull();
  });

  it("cuts off very large diagrams", () => {
    const boxes = Array.from({ length: 30 }, (_, i) => `Box ${i}`);
    const arrows = boxes.slice(1).map((to, i) => ({ from: boxes[i], to, label: "" }));
    expect(cleanDiagram({ caption: "", boxes, arrows })?.boxes).toHaveLength(8);
  });
});

describe("layoutDiagram", () => {
  it("places every box inside the drawing, including when arrows form a loop", () => {
    const layout = layoutDiagram(rain);
    expect(layout.boxes).toHaveLength(3);
    for (const box of layout.boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + BOX_WIDTH).toBeLessThanOrEqual(layout.width);
      expect(box.y + BOX_HEIGHT).toBeLessThanOrEqual(layout.height);
    }
    for (const arrow of layout.arrows) {
      expect(arrow.points.length).toBeGreaterThan(1);
      expect(Number.isFinite(arrow.labelX) && Number.isFinite(arrow.labelY)).toBe(true);
    }
  });
});

describe("saved trees", () => {
  it("still accepts text saved before diagrams existed", () => {
    const oldText = { summary: "s", explanation: "e", analogy: "", examples: [] };
    expect(LevelContent.safeParse(oldText).success).toBe(true);
  });
});
