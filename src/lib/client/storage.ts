import { Tree } from "@/lib/schema/node";

/**
 * Local saving (spec 8.0). Each tree is one JSON document in localStorage,
 * plus a small index for the home screen. Trees live only in this browser.
 */

const TREE_KEY = "hiw:tree:";
const INDEX_KEY = "hiw:trees";

export interface TreeSummary {
  id: string;
  topic: string;
  title: string;
  nodeCount: number;
  updatedAt: string;
}

function readIndex(): TreeSummary[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    const list = raw ? (JSON.parse(raw) as TreeSummary[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeIndex(list: TreeSummary[]) {
  localStorage.setItem(INDEX_KEY, JSON.stringify(list));
}

/** Most recently changed first. */
export function listTrees(): TreeSummary[] {
  return readIndex().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function loadTree(id: string): Tree | null {
  try {
    const raw = localStorage.getItem(TREE_KEY + id);
    if (!raw) return null;
    const parsed = Tree.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      console.warn(`Saved tree ${id} is not valid`, parsed.error.issues);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/** Saves a tree. Returns false if the browser refused (for example, storage is full). */
export function saveTree(tree: Tree): boolean {
  try {
    localStorage.setItem(TREE_KEY + tree.tree_id, JSON.stringify(tree));
    const summary: TreeSummary = {
      id: tree.tree_id,
      topic: tree.topic,
      title: tree.nodes[tree.root_id]?.title ?? tree.topic,
      nodeCount: Object.keys(tree.nodes).length,
      updatedAt: tree.updated_at,
    };
    writeIndex([summary, ...readIndex().filter((t) => t.id !== tree.tree_id)]);
    return true;
  } catch (err) {
    console.warn("Could not save the tree", err);
    return false;
  }
}

export function deleteTree(id: string) {
  localStorage.removeItem(TREE_KEY + id);
  for (const d of ["LR", "TB"]) localStorage.removeItem(`hiw:moves:${id}:${d}`);
  writeIndex(readIndex().filter((t) => t.id !== id));
}

const DRAWER_KEY = "hiw:drawer";

/** Where the side panel sits and how wide it is, shared by all trees. */
export interface DrawerSettings {
  side: "left" | "right";
  width: number;
}

export function loadDrawer(): DrawerSettings {
  const settings: DrawerSettings = { side: "right", width: 380 };
  try {
    const saved = JSON.parse(localStorage.getItem(DRAWER_KEY) ?? "{}") as Partial<DrawerSettings> | null;
    if (saved?.side === "left") settings.side = "left";
    if (typeof saved?.width === "number") settings.width = saved.width;
  } catch {
    // Unreadable settings: use the defaults.
  }
  return settings;
}

export function saveDrawer(settings: DrawerSettings) {
  try {
    localStorage.setItem(DRAWER_KEY, JSON.stringify(settings));
  } catch {
    // The panel still moves; it just won't be remembered after a refresh.
  }
}

const MOVES_KEY = "hiw:moves:";

/** How far the user has dragged each node away from its automatic position, keyed by node id. */
export type Moves = Record<string, { x: number; y: number }>;

/** Dragged positions are kept per layout direction, since a move in one direction means nothing in the other. */
export function loadMoves(treeId: string, direction: string): Moves {
  try {
    const raw = localStorage.getItem(`${MOVES_KEY}${treeId}:${direction}`);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Moves) : {};
  } catch {
    return {};
  }
}

export function saveMoves(treeId: string, direction: string, moves: Moves) {
  try {
    const key = `${MOVES_KEY}${treeId}:${direction}`;
    if (Object.keys(moves).length) localStorage.setItem(key, JSON.stringify(moves));
    else localStorage.removeItem(key);
  } catch {
    // Losing a dragged position is harmless; the automatic layout still works.
  }
}
