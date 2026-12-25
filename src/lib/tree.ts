import {
  type DecompositionMode,
  type Expansion,
  type GeneratedNode,
  type GenerationMetadata,
  type LearningLevel,
  type LevelContent,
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
        diagram: generated.diagram,
        image_search: generated.image_search,
      },
    },
    inputs: generated.inputs,
    outputs: generated.outputs,
    children: [],
    decomposition_mode: null,
    generation_metadata: metadata,
  };
}

/** Starts a tree from a finished root node, before any children arrive. */
export function createTreeFromRoot(
  topic: string,
  level: LearningLevel,
  rootNode: GeneratedNode,
  metadata: GenerationMetadata,
  treeId: string = crypto.randomUUID(),
): Tree {
  const now = new Date().toISOString();
  const root = toStoredNode(rootNode, null, level, metadata);
  return {
    schema_version: TREE_SCHEMA_VERSION,
    tree_id: treeId,
    topic,
    learning_level: level,
    root_id: root.node_id,
    nodes: { [root.node_id]: root },
    created_at: now,
    updated_at: now,
  };
}

export function createTree(
  topic: string,
  level: LearningLevel,
  generation: RootGeneration,
  metadata: GenerationMetadata,
): Tree {
  const tree = createTreeFromRoot(topic, level, generation.root, metadata);
  for (const child of generation.children) addChild(tree, tree.root_id, child, metadata);
  return tree;
}

/** Adds one generated child under a node (mutates the tree). Returns the new node. */
export function addChild(
  tree: Tree,
  parentId: string,
  generated: GeneratedNode,
  metadata: GenerationMetadata,
): StoredNode {
  const parent = tree.nodes[parentId];
  if (!parent) throw new Error(`Unknown node ${parentId}`);
  const stored = toStoredNode(generated, parent, metadata.learning_level, metadata);
  tree.nodes[stored.node_id] = stored;
  parent.children.push(stored.node_id);
  tree.updated_at = new Date().toISOString();
  return stored;
}

/** Adds an expansion's children under a node. Returns the new child ids. */
export function addChildren(
  tree: Tree,
  parentId: string,
  expansion: Expansion,
  metadata: GenerationMetadata,
): string[] {
  const ids = expansion.children.map((child) => addChild(tree, parentId, child, metadata).node_id);
  tree.nodes[parentId].decomposition_mode = expansion.mode as DecompositionMode;
  return ids;
}

/** All descendants of a node, depth first, not including the node itself. */
export function descendants(tree: Tree, nodeId: string): string[] {
  const out: string[] = [];
  const walk = (id: string) => {
    for (const child of tree.nodes[id]?.children ?? []) {
      out.push(child);
      walk(child);
    }
  };
  walk(nodeId);
  return out;
}

/** Removes a node's children and everything under them (mutates the tree). */
export function removeChildren(tree: Tree, nodeId: string): void {
  for (const id of descendants(tree, nodeId)) delete tree.nodes[id];
  const node = tree.nodes[nodeId];
  node.children = [];
  node.decomposition_mode = null;
  delete node.decomposition_reason;
  tree.updated_at = new Date().toISOString();
}

/** Stores a node's text for one learning level (mutates the tree). */
export function setContent(tree: Tree, nodeId: string, level: LearningLevel, content: LevelContent): void {
  tree.nodes[nodeId].content[level] = content;
  tree.updated_at = new Date().toISOString();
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
