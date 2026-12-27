// MICRO-PT109 · the room of 23 Dec 2026 in the SAME SHAPE, made here (no byte of
// `podere-sette-2026` is taken): StratiField's series on US 42 —
// `dtc_acquisition` «Serie US 42» with 24 photographs (`dtc_had_output`), a
// `dtc_process` (input: the acquisition, output: the model), the model a
// resource `model/gltf-binary` addressed `asset/sha256:<hex>` as
// stratigraph-server's photogrammetry writes it, the photograph of US 25; the
// edges `US42 -has_linked_resource-> …` and `US25 -has_linked_resource-> …`
// HANG (the room holds only US 1), and US 1 names three photographs and the
// model. The photographs are addressed in both short forms (`sha256:` and
// `asset/sha256:`), some with `data.checksum`, some without.
//
//   (a) today: the model is only a `has_linked_resource` of the units;
//   (b) the server wrote document + RM + epoch «current state» (the shape
//       MICRO-PT113 writes and s3Dgraphy's hat_as_representation_model +
//       registration_transform compose: the server has not written its part yet);
//   (c) the ops that take (a) to (b) while the room is open.
//
// The bytes are generated: 25 PNGs (800×600, one colour each) and a glb box.
import crypto from "node:crypto";
import zlib from "node:zlib";

export const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

/** a PNG w×h of one colour with a stripe (decodable by any browser) */
export function png(w, h, [r, g, b]) {
  const row = Buffer.alloc(1 + w * 3);
  const raw = Buffer.alloc((1 + w * 3) * h);
  for (let y = 0; y < h; y++) {
    row[0] = 0;
    for (let x = 0; x < w; x++) {
      const k = 1 + x * 3, stripe = ((x + y) >> 5) & 1;
      row[k] = stripe ? r : 255 - r; row[k + 1] = g; row[k + 2] = stripe ? b : 255 - b;
    }
    row.copy(raw, y * row.length);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(td) >>> 0 : crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** a glb box sx×sy×sz (glTF, Y up) */
export function boxGlb(sx, sy, sz) {
  const P = [[0, 0, 0], [sx, 0, 0], [sx, sy, 0], [0, sy, 0], [0, 0, sz], [sx, 0, sz], [sx, sy, sz], [0, sy, sz]];
  const I = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  const pos = Buffer.alloc(P.length * 12); P.forEach((p, i) => p.forEach((v, k) => pos.writeFloatLE(v, i * 12 + k * 4)));
  const idx = Buffer.alloc(I.length * 2); I.forEach((v, i) => idx.writeUInt16LE(v, i * 2));
  const bin = Buffer.concat([pos, idx]);
  const json = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: P.length, type: "VEC3", min: [0, 0, 0], max: [sx, sy, sz] },
                { bufferView: 1, componentType: 5123, count: I.length, type: "SCALAR" }] };
  let js = Buffer.from(JSON.stringify(json)); while (js.length % 4) js = Buffer.concat([js, Buffer.from(" ")]);
  const total = 12 + 8 + js.length + 8 + bin.length;
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4e4f534a, 4);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(bin.length, 0); c1.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, c0, js, c1, bin]);
}

/** the bytes of the room: digest → {bytes, type} */
export function roomBytes({ w = 800, h = 600 } = {}) {
  const files = new Map();
  const photos = [];
  for (let i = 1; i <= 25; i++) {
    const b = png(w, h, [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256]);
    const hex = sha(b);
    files.set(hex, { bytes: b, type: "image/jpeg" });
    photos.push(hex);
  }
  const glb = boxGlb(1.2, 0.4, 0.8);
  const model = sha(glb);
  files.set(model, { bytes: glb, type: "model/gltf-binary" });
  return { files, photos, model };
}

/** state (a): what the room holds today */
export function stateA(bytes) {
  const { photos, model } = bytes;
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Stato attuale", description: "", data: { start_time: 2026, end_time: 2026 } },
    { id: "EP-rom", node_type: "EpochNode", name: "Età romana", description: "", data: { start_time: -100, end_time: 400 } },
    { id: "US1", node_type: "US", name: "US1", description: "the unit present" },
    { id: "ACQ42", node_type: "dtc_acquisition", name: "Serie US 42", description: "24 photographs, iPad",
      data: { dtc_kind: "photo_series", created_by: "stratifield", created_at: "2026-12-23T10:02:00Z" } },
    { id: "PROC42", node_type: "dtc_process", name: "NodeODM reconstruction", description: "",
      data: { dtc_kind: "photogrammetry", mode: "local", image_count: 24, created_at: "2026-12-23T18:40:00Z" } },
    { id: `model.${model.slice(0, 12)}`, node_type: "resource", name: "US 42 · NodeODM model", description: "",
      data: { url: `asset/sha256:${model}`, checksum: `sha256:${model}`, residency: "resident", media_type: "model/gltf-binary",
              resource_type: "3d_model", dtc_kind: "mesh", created_by: "stratifield", created_at: "2026-12-23T18:50:00Z" } },
  ];
  const MODEL = nodes[nodes.length - 1].id;
  const edges = [];
  const e = (s, t, ty) => edges.push({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  for (let i = 1; i <= 24; i++) {
    const id = `scatto-${String(i).padStart(3, "0")}`;
    const hex = photos[i - 1];
    // the two short forms, with and without the checksum written
    const data = i % 2 ? { url: `asset/sha256:${hex}` } : { url: `sha256:${hex}` };
    if (i % 3) data.checksum = `sha256:${hex}`;
    nodes.push({ id, node_type: "resource", name: id, description: "",
      data: { ...data, residency: "resident", media_type: "image/jpeg", taken_at: `2026-12-23T10:${String(10 + i).padStart(2, "0")}:00Z` } });
    e("ACQ42", id, "dtc_had_output");
    e("US42", id, "has_linked_resource");      // US 42 named, absent
    if (i <= 3) e("US1", id, "has_linked_resource");
  }
  nodes.push({ id: "US25.photo.1", node_type: "resource", name: "US25.photo.1", description: "",
    data: { url: `asset/sha256:${photos[24]}`, residency: "resident", media_type: "image/jpeg", taken_at: "2026-12-23T11:00:00Z" } });
  e("US25", "US25.photo.1", "has_linked_resource");  // US 25 named, absent
  e("PROC42", "ACQ42", "dtc_had_input");
  e("PROC42", MODEL, "dtc_had_output");
  e("US42", MODEL, "has_linked_resource");
  e("US1", MODEL, "has_linked_resource");
  return { graph: { graph_id: "pt109", name: "PT109 · podere di prova", nodes, edges }, MODEL };
}

/** the nodes and edges the server adds for (b): one document of the campaign,
 *  the model as RM of every unit of the series present, the placement declared
 *  (scale_origin prior — E.D., 23 Dec 20:15: only a scaled or placed model is
 *  an RM), the epoch «current state» */
export function bAdditions(MODEL, scaleOrigin = "prior") {
  const nodes = [
    { id: "DOC42", node_type: "document", name: "D.42 · Serie US 42", description: "the campaign of the series" },
    { id: "RM42", node_type: "representation_model", name: "US 42 · model", description: "",
      data: { transform: { location: [10, 20, 0], rotation: [0, 0, 0], scale: [1, 1, 1], pivot: [0, 0, 0] } } },
    { id: "REG42", node_type: "registration_transform", name: "Registration (site frame)", description: "",
      data: { rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [10, 20, 0], scale: 1, crs: null, scale_origin: scaleOrigin,
        // since PT132 a placement says its four components, or it is «to be completed» and not drawn
        levelling_origin: "prior", orientation_origin: "prior", position_origin: "prior" } },
  ];
  const edges = [
    ["DOC42", MODEL, "has_linked_resource"],
    ["DOC42", "RM42", "has_representation_model"],
    ["US1", "RM42", "has_representation_model"],
    ["RM42", MODEL, "has_linked_resource"],
    ["RM42", "EP-now", "has_first_epoch"],
    [MODEL, "REG42", "has_registration_transform"],
  ].map(([s, t, ty]) => ({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty }));
  return { nodes, edges };
}

export function stateB(bytes, scaleOrigin = "prior") {
  const a = stateA(bytes);
  const add = bAdditions(a.MODEL, scaleOrigin);
  a.graph.nodes.push(...add.nodes);
  a.graph.edges.push(...add.edges);
  return a;
}

/** (c): the ops of the room's wire that take (a) to (b) */
export function opsAtoB(MODEL, ts = "2026-12-24T20:00:00.000Z") {
  const add = bAdditions(MODEL);
  return [
    ...add.nodes.map((n, i) => ({ op: "add_node", id: n.id, node: n, ts: ts.replace(/00\.000Z$/, `0${i}.000Z`), author: "stratigraph-server" })),
    ...add.edges.map((e, i) => ({ op: "add_edge", id: e.id, edge_type: e.edge_type, source: e.source, target: e.target,
      ts: ts.replace(/00\.000Z$/, `1${i}.000Z`), author: "stratigraph-server" })),
  ];
}

/** a room's container, as the relay sends it */
export const container = (graph) => ({ header: { format: "em.json", version: "1.0" }, active_graph_id: graph.graph_id,
  graphs: { [graph.graph_id]: graph } });
