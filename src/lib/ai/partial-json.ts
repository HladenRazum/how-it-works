/**
 * Best-effort parser for a JSON document that is still streaming in.
 *
 * It returns the largest prefix of the text that can be closed into valid JSON:
 * complete values are kept, an unfinished string value is cut where it stands
 * (so long text can "type out"), and anything else that is unfinished (a key
 * without a value, half a number or `tru`) is dropped. Returns undefined when
 * nothing usable has arrived yet.
 */
export function parsePartialJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // fall through to the partial parse
  }

  type Frame = { kind: "obj" | "arr"; expectKey: boolean };
  const stack: Frame[] = [];
  const closers = () =>
    stack
      .slice()
      .reverse()
      .map((f) => (f.kind === "obj" ? "}" : "]"))
      .join("");

  let safe: { pos: number; closers: string } | null = null;
  const markSafe = (pos: number) => {
    safe = { pos, closers: closers() };
  };

  let inString = false;
  let stringIsKey = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') {
        inString = false;
        if (!stringIsKey) markSafe(i + 1);
      }
      continue;
    }
    const top = stack[stack.length - 1];
    switch (c) {
      case "{":
        stack.push({ kind: "obj", expectKey: true });
        markSafe(i + 1);
        break;
      case "[":
        stack.push({ kind: "arr", expectKey: false });
        markSafe(i + 1);
        break;
      case "}":
      case "]":
        stack.pop();
        markSafe(i + 1);
        break;
      case '"':
        inString = true;
        stringIsKey = top?.kind === "obj" && top.expectKey;
        break;
      case ":":
        if (top) top.expectKey = false;
        break;
      case ",":
        // Everything before a comma is a complete value.
        markSafe(i);
        if (top?.kind === "obj") top.expectKey = true;
        break;
      default:
        break;
    }
  }

  let candidate: string | null = null;
  if (inString && !stringIsKey) {
    // Close the unfinished string value, minus any half-written escape.
    let body = text;
    if (escaped) body = body.slice(0, -1);
    const unicode = /\\u[0-9a-fA-F]{0,3}$/.exec(body);
    if (unicode) {
      const before = body.slice(0, unicode.index);
      const slashes = /\\*$/.exec(before)?.[0].length ?? 0;
      if (slashes % 2 === 0) body = before;
    }
    candidate = body + '"' + closers();
  } else if (safe) {
    const s = safe as { pos: number; closers: string };
    candidate = text.slice(0, s.pos) + s.closers;
  }
  if (candidate === null) return undefined;
  try {
    return JSON.parse(candidate);
  } catch {
    if (safe) {
      const s = safe as { pos: number; closers: string };
      try {
        return JSON.parse(text.slice(0, s.pos) + s.closers);
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}
