import {
  type DecompositionMode,
  type Expansion,
  type GeneratedNode,
  type GenerationMetadata,
  type LearningLevel,
  type RootGeneration,
  type StoredNode,
  type Tree,
  TREE_SCHEMA_VERSION,
} from "@/lib/schema/node";

/** Helpers that turn model output into stored tree nodes. */

function toStoredNode(
  generated: GeneratedNode,
  parent: StoredNode | null,
  level: LearningLevel,
  metadata: GenerationMetadata,
): StoredNode {
  return {
    node_id: crypto.randomUUID(),
    parent_id: parent?.node_id ?? null,
    depth_level: parent ? parent.depth_level + 1 : 0,
    title: generated.title,
    node_type: generated.node_type,
    relationship: parent ? generated.relationship : null,
    content: {
      [level]: {
        summary: generated.summary,
        explanation: generated.explanation,
        analogy: generated.analogy,
        examples: generated.examples,
      },
    },
    inputs: generated.inputs,
    outputs: generated.outputs,
    children: [],
    decomposition_mode: null,
    generation_metadata: metadata,
  };
}

export function createTree(
  topic: string,
  level: LearningLevel,
  generation: RootGeneration,
  metadata: GenerationMetadata,
): Tree {
  const now = new Date().toISOString();
  const root = toStoredNode(generation.root, null, level, metadata);
  const nodes: Record<string, StoredNode> = { [root.node_id]: root };
  for (const child of generation.children) {
    const stored = toStoredNode(child, root, level, metadata);
    nodes[stored.node_id] = stored;
    root.children.push(stored.node_id);
  }
  return {
    schema_version: TREE_SCHEMA_VERSION,
    tree_id: crypto.randomUUID(),
    topic,
    learning_level: level,
    root_id: root.node_id,
    nodes,
    created_at: now,
    updated_at: now,
  };
}

/** Adds an expansion's children under a node. Returns the new child ids. */
export function addChildren(
  tree: Tree,
  parentId: string,
  expansion: Expansion,
  metadata: GenerationMetadata,
): string[] {
  const parent = tree.nodes[parentId];
  if (!parent) throw new Error(`Unknown node ${parentId}`);
  const ids: string[] = [];
  for (const child of expansion.children) {
    const stored = toStoredNode(child, parent, metadata.learning_level, metadata);
    tree.nodes[stored.node_id] = stored;
    parent.children.push(stored.node_id);
    ids.push(stored.node_id);
  }
  parent.decomposition_mode = expansion.mode as DecompositionMode;
  tree.updated_at = new Date().toISOString();
  return ids;
}

export function ancestorPath(tree: Tree, nodeId: string): StoredNode[] {
  const path: StoredNode[] = [];
  let current: StoredNode | undefined = tree.nodes[nodeId];
  while (current) {
    path.unshift(current);
    current = current.parent_id ? tree.nodes[current.parent_id] : undefined;
  }
  return path;
}

export function siblings(tree: Tree, nodeId: string): StoredNode[] {
  const node = tree.nodes[nodeId];
  if (!node?.parent_id) return [];
  const parent = tree.nodes[node.parent_id];
  return parent.children.filter((id) => id !== nodeId).map((id) => tree.nodes[id]);
}

/** Best available text for a node: the requested level, else any level. */
export function contentFor(node: StoredNode, level: LearningLevel) {
  return node.content[level] ?? Object.values(node.content)[0];
}

/** Context sent to the model when expanding or re-explaining a node (spec 7.2, 7.7). */
export function nodeContext(tree: Tree, nodeId: string, level: LearningLevel, objective?: string) {
  const path = ancestorPath(tree, nodeId);
  const node = path[path.length - 1];
  if (!node) throw new Error(`Unknown node ${nodeId}`);
  const root = path[0];
  const text = (n: StoredNode) => contentFor(n, level);
  return {
    rootTopic: tree.topic,
    rootSummary: text(root)?.summary ?? "",
    ancestors: path.slice(0, -1).map((n) => ({ title: n.title, summary: text(n)?.summary ?? "" })),
    node: {
      title: node.title,
      summary: text(node)?.summary ?? "",
      explanation: text(node)?.explanation ?? "",
    },
    siblings: siblings(tree, nodeId).map((n) => n.title),
    existingChildren: node.children.map((id) => tree.nodes[id].title),
    objective,
  };
}
