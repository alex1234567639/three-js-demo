import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const modelPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../public/models/Car.glb"
);

const buffer = readFileSync(modelPath);
const magic = buffer.toString("utf8", 0, 4);
if (magic !== "glTF") {
  throw new Error("Not a valid GLB file");
}

const jsonChunkLength = buffer.readUInt32LE(12);
const jsonChunkType = buffer.toString("utf8", 16, 20);
if (jsonChunkType !== "JSON") {
  throw new Error("Missing JSON chunk");
}

const json = JSON.parse(buffer.toString("utf8", 20, 20 + jsonChunkLength));
const { nodes = [], meshes = [], materials = [], scenes = [] } = json;

function getNodeName(index) {
  return nodes[index]?.name ?? `(node ${index})`;
}

function getMeshName(index) {
  return meshes[index]?.name ?? `(mesh ${index})`;
}

function getMaterialName(index) {
  return materials[index]?.name ?? `(material ${index})`;
}

function printNode(nodeIndex, depth = 0, visited = new Set()) {
  if (visited.has(nodeIndex)) return;
  visited.add(nodeIndex);

  const node = nodes[nodeIndex];
  const indent = "  ".repeat(depth);
  const meshInfo =
    node.mesh !== undefined ? ` -> mesh: ${getMeshName(node.mesh)}` : "";
  const materialInfo =
    node.mesh !== undefined && meshes[node.mesh]?.primitives
      ? meshes[node.mesh].primitives
          .map((p) => `mat: ${getMaterialName(p.material)}`)
          .join(", ")
      : "";
  const extra = materialInfo ? ` [${materialInfo}]` : "";

  console.log(
    `${indent}- ${node.name || "(unnamed)"} (node ${nodeIndex})${meshInfo}${extra}`
  );

  (node.children ?? []).forEach((childIndex) => {
    printNode(childIndex, depth + 1, visited);
  });
}

console.log("=== Car.glb Structure ===\n");
console.log(
  `Scenes: ${scenes.length}, Nodes: ${nodes.length}, Meshes: ${meshes.length}, Materials: ${materials.length}\n`
);

const rootNodes = scenes[0]?.nodes ?? [];
rootNodes.forEach((nodeIndex) => printNode(nodeIndex));

console.log("\n=== All Nodes ===");
nodes.forEach((node, i) => {
  const mesh = node.mesh !== undefined ? getMeshName(node.mesh) : "-";
  console.log(`${i + 1}. ${node.name || "(unnamed)"} | mesh: ${mesh}`);
});

console.log("\n=== All Meshes ===");
meshes.forEach((mesh, i) => {
  const mats =
    mesh.primitives?.map((p) => getMaterialName(p.material)).join(", ") ?? "-";
  console.log(`${i + 1}. ${mesh.name || "(unnamed)"} | materials: ${mats}`);
});

console.log("\n=== All Materials ===");
materials.forEach((mat, i) => {
  console.log(`${i + 1}. ${mat.name || "(unnamed)"}`);
});
