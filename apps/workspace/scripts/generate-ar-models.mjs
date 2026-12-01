/** Generate original stylised food GLBs in metres. Codex, 2026-10-01. */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('../public/models/', import.meta.url));
const TAU = Math.PI * 2;
const SEGMENTS = 48;
const palette = {
  brass: [0.68, 0.47, 0.19], cream: [0.9, 0.84, 0.68], curry: [0.65, 0.22, 0.07],
  dal: [0.82, 0.52, 0.08], rice: [0.94, 0.88, 0.7], bread: [0.65, 0.4, 0.17],
  green: [0.22, 0.38, 0.08], paneer: [0.93, 0.78, 0.51], jamun: [0.3, 0.09, 0.025],
  syrup: [0.7, 0.4, 0.11], chai: [0.5, 0.28, 0.11], brown: [0.3, 0.16, 0.07],
};

/** Connect a regularly sampled parametric surface, optionally reversing its winding. */
function gridIndices(rows, columns, reverse = false) {
  const indices = [];
  for (let row = 0; row < rows - 1; row++) for (let column = 0; column < columns - 1; column++) {
    const a = row * columns + column, b = a + columns;
    const triangles = [a, b, a + 1, b, b + 1, a + 1];
    indices.push(...(reverse ? [a, a + 1, b, b, a + 1, b + 1] : triangles));
  }
  return indices;
}

/** Revolve a closed radius/height profile around the vertical axis. */
function lathe(profile) {
  const positions = [], normals = [];
  profile.forEach(([radius, height], row) => {
    const previous = profile[Math.max(0, row - 1)], next = profile[Math.min(profile.length - 1, row + 1)];
    const dr = next[0] - previous[0], dy = next[1] - previous[1], length = Math.hypot(dr, dy) || 1;
    for (let column = 0; column <= SEGMENTS; column++) {
      const angle = column / SEGMENTS * TAU;
      positions.push(radius * Math.cos(angle), height, radius * Math.sin(angle));
      normals.push(dy / length * Math.cos(angle), -dr / length, dy / length * Math.sin(angle));
    }
  });
  return { positions, normals, indices: gridIndices(profile.length, SEGMENTS + 1) };
}

/** Unit sphere, scaled by glTF nodes to make food and garnish. */
function sphere() {
  const positions = [], normals = [], rows = 17, columns = 25;
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const phi = row / (rows - 1) * Math.PI, theta = column / (columns - 1) * TAU;
    const point = [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
    positions.push(...point); normals.push(...point);
  }
  return { positions, normals, indices: gridIndices(rows, columns, true) };
}

/** A vertical ring for the cup handle. */
function handle() {
  const positions = [], normals = [], rows = 33, columns = 13;
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const u = row / (rows - 1) * TAU, v = column / (columns - 1) * TAU;
    const radius = 0.019 + 0.005 * Math.cos(v);
    positions.push(radius * Math.cos(u), radius * Math.sin(u), 0.005 * Math.sin(v));
    normals.push(Math.cos(u) * Math.cos(v), Math.sin(u) * Math.cos(v), Math.sin(v));
  }
  return { positions, normals, indices: gridIndices(rows, columns, true) };
}

/** Assemble geometry once per shape/material and encode a self-contained glTF 2 binary. */
function createScene() {
  const gltf = { asset: { version: '2.0', generator: 'HospitalityOS original stylised demo generator' },
    scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [], meshes = new Map(), materials = new Map();
  let offset = 0;
  function accessor(values, componentType, type, bounds = false) {
    const data = componentType === 5126 ? new Float32Array(values) : new Uint16Array(values);
    const bytes = Buffer.from(data.buffer), padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
    bytes.copy(padded); chunks.push(padded);
    const bufferView = gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length }) - 1;
    offset += padded.length;
    const width = type === 'VEC3' ? 3 : 1;
    const item = { bufferView, componentType, count: values.length / width, type };
    if (bounds) {
      item.min = [Infinity, Infinity, Infinity]; item.max = [-Infinity, -Infinity, -Infinity];
      values.forEach((value, index) => { const axis = index % 3; item.min[axis] = Math.min(item.min[axis], value); item.max[axis] = Math.max(item.max[axis], value); });
    }
    return gltf.accessors.push(item) - 1;
  }
  function add(name, geometry, color, translation = [0, 0, 0], scale = [1, 1, 1]) {
    const key = `${name}-${color}`;
    if (!materials.has(color)) materials.set(color, gltf.materials.push({ name: color,
      pbrMetallicRoughness: { baseColorFactor: [...palette[color], 1], metallicFactor: color === 'brass' ? 0.7 : 0, roughnessFactor: ['chai', 'syrup'].includes(color) ? 0.23 : 0.65 } }) - 1);
    if (!meshes.has(key)) meshes.set(key, gltf.meshes.push({ name, primitives: [{
      attributes: { POSITION: accessor(geometry.positions, 5126, 'VEC3', true), NORMAL: accessor(geometry.normals, 5126, 'VEC3') },
      indices: accessor(geometry.indices, 5123, 'SCALAR'), material: materials.get(color),
    }] }) - 1);
    gltf.scenes[0].nodes.push(gltf.nodes.push({ name, mesh: meshes.get(key), translation, scale }) - 1);
  }
  function encode() {
    const binary = Buffer.concat(chunks); gltf.buffers = [{ byteLength: binary.length }];
    const json = Buffer.from(JSON.stringify(gltf)), jsonChunk = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20);
    json.copy(jsonChunk);
    const header = Buffer.alloc(12), jsonHeader = Buffer.alloc(8), binHeader = Buffer.alloc(8);
    header.writeUInt32LE(0x46546c67); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + jsonChunk.length + binary.length, 8);
    jsonHeader.writeUInt32LE(jsonChunk.length); jsonHeader.writeUInt32LE(0x4e4f534a, 4);
    binHeader.writeUInt32LE(binary.length); binHeader.writeUInt32LE(0x004e4942, 4);
    return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binary]);
  }
  return { add, encode };
}

const ball = sphere();
const plate = radius => lathe([[0, 0], [radius * .72, 0], [radius, .009], [radius, .013], [radius * .96, .014], [radius * .7, .005], [0, .005]]);
const bowl = lathe([[0, 0], [.021, 0], [.03, .012], [.034, .036], [.032, .038], [.027, .013], [.019, .004], [0, .004]]);
const liquid = lathe([[0, 0], [.027, 0], [.027, .002], [0, .002]]);

function thali() {
  const scene = createScene(); scene.add('brass-plate', plate(.16), 'brass');
  [[-.068, -.043, 'curry'], [0, -.079, 'dal'], [.071, -.04, 'green']].forEach(([x, z, color]) => {
    scene.add('bowl', bowl, 'brass', [x, .006, z]); scene.add('sauce', liquid, color, [x, .032, z]);
  });
  scene.add('rice-mound', ball, 'rice', [.01, .022, .02], [.045, .019, .038]);
  for (let index = 0; index < 35; index++) {
    const angle = index * 2.399, radius = Math.sqrt(index / 35) * .032;
    scene.add('rice-grain', ball, 'rice', [.01 + Math.cos(angle) * radius, .034 - radius * .1, .02 + Math.sin(angle) * radius], [.005, .002, .002]);
  }
  scene.add('roti', ball, 'bread', [-.071, .011, .057], [.044, .004, .037]);
  scene.add('roti', ball, 'bread', [-.068, .015, .055], [.039, .003, .034]);
  for (let index = 0; index < 12; index++) {
    scene.add('roti-toast', ball, 'brown', [-.069 + Math.sin(index * 2.399) * .025, .018, .055 + Math.cos(index * 2.399) * .022], [.0035, .0005, .003]);
  }
  for (let index = 0; index < 5; index++) scene.add('paneer', ball, 'paneer', [-.068 + Math.sin(index * 2.399) * .013, .036, -.043 + Math.cos(index * 2.399) * .012], [.005, .003, .004]);
  scene.add('pickle', ball, 'curry', [.079, .011, .069], [.021, .006, .018]);
  scene.add('garnish', ball, 'green', [.013, .041, .021], [.014, .0008, .004]);
  return scene.encode();
}

function dessert() {
  const scene = createScene(); scene.add('dessert-plate', plate(.1), 'cream');
  scene.add('syrup', lathe([[0, 0], [.067, 0], [.067, .002], [0, .002]]), 'syrup', [0, .006, 0]);
  [[-.032, -.008], [.031, .012]].forEach(([x, z]) => {
    scene.add('gulab-jamun', ball, 'jamun', [x, .029, z], [.025, .023, .025]);
    for (let index = 0; index < 5; index++) scene.add('pistachio', ball, 'green', [x + Math.sin(index * 2.399) * .01, .051, z + Math.cos(index * 2.399) * .009], [.003, .001, .0015]);
  });
  return scene.encode();
}

function chai() {
  const scene = createScene(); scene.add('saucer', plate(.075), 'cream');
  const cup = lathe([[0, 0], [.025, 0], [.028, .004], [.039, .064], [.037, .067], [.034, .064], [.025, .007], [0, .007]]);
  scene.add('cup', cup, 'cream', [0, .005, 0]);
  scene.add('tea', lathe([[0, 0], [.0335, 0], [.0335, .002], [0, .002]]), 'chai', [0, .064, 0]);
  scene.add('handle', handle(), 'cream', [.04, .04, 0]);
  return scene.encode();
}

await mkdir(output, { recursive: true });
for (const [name, create] of [['thali', thali], ['gulab-jamun', dessert], ['chai', chai]]) {
  const glb = create();
  await writeFile(`${output}/demo-${name}.glb`, glb);
  console.info(`demo-${name}.glb: ${(glb.length / 1024).toFixed(1)} KiB`);
}
