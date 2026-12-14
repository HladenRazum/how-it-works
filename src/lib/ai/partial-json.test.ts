import { describe, expect, it } from "vitest";
import { parsePartialJson } from "@/lib/ai/partial-json";

describe("parsePartialJson", () => {
  it("parses complete JSON as is", () => {
    expect(parsePartialJson('{"a":[1,2]}')).toEqual({ a: [1, 2] });
  });

  it("closes an unfinished string value so text can type out", () => {
    expect(parsePartialJson('{"root":{"title":"How DN')).toEqual({ root: { title: "How DN" } });
  });

  it("drops a key without a value", () => {
    expect(parsePartialJson('{"a":"x","b')).toEqual({ a: "x" });
    expect(parsePartialJson('{"a":"x","b":')).toEqual({ a: "x" });
  });

  it("drops half-written literals and numbers", () => {
    expect(parsePartialJson('{"a":[1,2,3')).toEqual({ a: [1, 2] });
    expect(parsePartialJson('{"a":true,"b":tr')).toEqual({ a: true });
  });

  it("keeps open arrays and objects", () => {
    expect(parsePartialJson('{"children":[{"title":"A"},{')).toEqual({ children: [{ title: "A" }, {}] });
  });

  it("handles escapes inside strings", () => {
    expect(parsePartialJson('{"a":"say \\"hi')).toEqual({ a: 'say "hi' });
    expect(parsePartialJson('{"a":"x\\')).toEqual({ a: "x" });
    expect(parsePartialJson('{"a":"x\\u00')).toEqual({ a: "x" });
    expect(parsePartialJson('{"a":"x\\u00e9')).toEqual({ a: "xé" });
  });

  it("returns undefined before anything usable", () => {
    expect(parsePartialJson("")).toBeUndefined();
    expect(parsePartialJson("  ")).toBeUndefined();
  });

  it("never throws on any prefix of a real document", () => {
    const doc = JSON.stringify({
      strategy: "s",
      root: { title: "T \\ \"q\" é", n: -1.5e3, ok: false, nil: null },
      children: [{ a: [1, { b: "c" }] }, { d: "e" }],
    });
    for (let i = 0; i <= doc.length; i++) {
      expect(() => parsePartialJson(doc.slice(0, i))).not.toThrow();
    }
    expect(parsePartialJson(doc)).toEqual(JSON.parse(doc));
  });
});
