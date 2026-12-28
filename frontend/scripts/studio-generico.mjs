// MICRO-PT141 (E.D., 28 Dec 2026) · the study the checks open when the machine has no
// copy of a real one. Not a check itself.
//
// Eleven checks read a copy of Templu Mare that a past session had left in /tmp, and
// passed without looking at anything once it was gone. The repository's own
// `testdata/TempluMare.em.json` (206 nodes, one graph, no 3D) is not enough for them:
// here it is put in a container and given, by hand and with INVENTED data, what they
// look for. No excavation data is added: the names below («Rilievo 3D», «Ricostruzione»,
// D.50, D.60…) belong to no site, the models are the small walls of `testdata/lod`.
//
//   epochs      II A.D. ▸ «Cantiere» and «Abbandono» (sub-epochs) · 2015: six in all
//   D.50        a survey: 10 models in the container «Rilievo 3D», in 2015; the
//               container's own tileset; two extractors, one at a point of a model
//   D.60        a reconstruction: 12 models in the container «Ricostruzione», in II A.D.,
//               each with two lighter versions (LOD) and the process that made them
//   D.70        a PDF and a picture · D.72 a PDF · D.71 a set of photographs published by a model
//   proxies     SU001–SU004 (`proxies/<unit>.glb`, conservation_state on two)
//   sheets      SU002–SU004, USV108: definition, interpretation, height, act
//   works       two rooms made twice (a series in «Edificio», its copy outside)
//   narrative   «Il racconto», three chapters, in English
//
//   const doc = studio();                       // the container, in memory
//   const { file, dir } = studioFile();         // …on disk, in a new folder of the temp,
//                                               // removed at the end of the process
//   studioFile({ files: true })                 // …with the files it names beside it
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { repoFile } from "./esito.mjs";

const TD = fileURLToPath(new URL("../testdata/", import.meta.url));
/** how many of each: the checks compare with these, never with a number of a site */
export const N = { survey: 10, reconstruction: 12, lods: 2, epochs: 6, rooms: 2, proxies: 4 };
export const NAME = { survey: "Rilievo 3D", reconstruction: "Ricostruzione", surveyDoc: "D.50", reconstructionDoc: "D.60", papersDoc: "D.70", photosDoc: "D.71" };
export const GEO = { epsg: 32633, shift_x: 300000, shift_y: 4640000, shift_z: 0 };

const sha = (k) => `sha256:${String(k).padStart(64, "0")}`;

export function studio() {
  const raw = JSON.parse(readFileSync(repoFile(`${TD}TempluMare.em.json`), "utf8"));
  // the two legacy «link» nodes are outside the datamodel: not in this study
  const link = new Set(raw.graph.nodes.filter((n) => n.node_type === "link").map((n) => n.id));
  const nodes = raw.graph.nodes.filter((n) => !link.has(n.id));
  const edges = raw.graph.edges.filter((e) => !link.has(e.source) && !link.has(e.target));
  const byName = (name) => nodes.find((n) => n.name === name).id;
  const node = (id, node_type, name, data = {}, description = "") => { nodes.push({ id, node_type, name, description, data }); return id; };
  const edge = (source, edge_type, target) => { edges.push({ id: `${source}__${edge_type}__${target}`, edge_type, source, target }); };
  let k = 0;
  const resource = (id, name, url, data = {}) => node(id, "resource", name, { url, url_type: "3d_model", checksum: sha(++k), residency: "resident", ...data });
  const property = (owner, id, type, value, description = value) => { node(id, "property", type, { property_type: type, value }, description); edge(owner, "has_property", id); return id; };

  node("studio", "graph", "Studio di prova", {}, "A study made for the checks");
  Object.assign(nodes.find((n) => n.node_type === "geo_position").data, GEO);
  node("gen_author", "author", "Ada Prova", { name: "Ada", surname: "Prova", orcid: "0000-0000-0000-0001" });

  // epochs
  const AD2 = byName("II A.D.");
  node("gen_ep_a", "EpochNode", "Cantiere", { start_time: 100, end_time: 130, color: "#FFEEAA" });
  node("gen_ep_b", "EpochNode", "Abbandono", { start_time: 180, end_time: 199, color: "#FFDD99" });
  node("gen_ep_2015", "EpochNode", "2015", { start_time: 2015, end_time: 2015, color: "#CCDDFF" });
  edge(AD2, "has_sub_epoch", "gen_ep_a"); edge(AD2, "has_sub_epoch", "gen_ep_b");
  for (const [id, ep] of [["gen_us_a", "gen_ep_a"], ["gen_us_b", "gen_ep_b"]]) { node(id, "US", id === "gen_us_a" ? "SU901" : "SU902", {}, "A layer of the test"); edge(id, "has_first_epoch", ep); }
  edge("gen_us_b", "is_after", "gen_us_a");

  // the survey (D.50) and the reconstruction (D.60): documents, containers, models
  const document = (id, name, description, epoch, data = {}) => { node(id, "document", name, data, description); edge(id, "has_first_epoch", epoch); return id; };
  const model = (doc, group, epoch, id, name, x) => {
    node(id, "representation_model", name, { transform: { position: [x, 0, 0], rotation: [0, 0, 0], rotation_order: "XYZ", angle_unit: "deg", scale: [1, 1, 1], up_axis: "Z" } });
    edge(doc, "has_representation_model", id); edge(epoch, "has_representation_model", id);
    edges.push({ id: `${id}_is_in_representation_model_group_${group}`, edge_type: "is_in_representation_model_group", source: id, target: group });
  };
  const container = (doc, name) => { const id = `${doc}_rmgroup`; node(id, "RepresentationModelNodeGroup", name); edges.push({ id: `${doc}_has_representation_model_${id}`, edge_type: "has_representation_model", source: doc, target: id }); return id; };
  document("gen_D50", NAME.surveyDoc, "Survey of a wall, invented", "gen_ep_2015", { absolute_time_start: 2015 });
  property("gen_D50", "gen_D50_when", "absolute_time_start", "2015");
  const survey = container("gen_D50", NAME.survey);
  for (let i = 0; i < N.survey; i++) {
    model("gen_D50", survey, "gen_ep_2015", `gen_S${i}`, `Muro_${i}`, i * 3);
    resource(`gen_S${i}_res`, `Muro_${i}.glb`, `../RB/Muro_${i}.glb`, { tier: "master" });
    edge(`gen_S${i}`, "has_linked_resource", `gen_S${i}_res`);
  }
  resource("gen_tiles", "Rilievo 3D (tileset)", "../RB/tiles/tileset.json", { tier: "distribution", media_type: "application/json", packaging: "directory" });
  edge(survey, "has_linked_resource", "gen_tiles");
  document("gen_D60", NAME.reconstructionDoc, "Reconstruction of a wall, invented", AD2);
  const rec = container("gen_D60", NAME.reconstruction);
  for (let i = 0; i < N.reconstruction; i++) {
    const id = `gen_R${i}`, base = `Parte_${i}_BAKE_SM_Parte_${i}_BAKE`;
    model("gen_D60", rec, AD2, id, `Parte_${i}`, i * 3);
    resource(`${id}_res`, `${base} — reconstruction model, master (Studio.blend)`, `../RM/Parte_${i}.glb`, { tier: "master" });
    edge(id, "has_linked_resource", `${id}_res`);
    let from = `${id}_res`, fromName = nodes.at(-1).name;
    for (let l = 0; l < N.lods; l++) {
      const v = `${id}_lod${l}`;
      const vName = resource(v, `${base} lod${l}`, `../RM/versions/Parte_${i}@lod${l}.glb`, { tier: "distribution", use: [l ? "heriverse" : "analysis"] }) && nodes.at(-1).name;
      node(`${v}_p`, "dtc_process", `LOD generation lod${l} of ${fromName}`, { dtc_kind: "lod_generation", parameters: { level: `lod${l}` } });
      edge(`${v}_p`, "dtc_had_output", v); edge(`${v}_p`, "dtc_had_input", from); edge(v, "dtc_derived_from", from);
      from = v; fromName = vName;
    }
  }
  node("gen_step", "dtc_process", "Drawing of the elevation, by hand", { dtc_kind: "vectorization" });

  // readings: on the survey, one at a point of its first model
  for (const [id, name] of [["gen_X1", "D.50.01"], ["gen_X2", "D.50.02"]]) node(id, "extractor", name, {}, "A reading of the survey");
  node("gen_AR", "annotation_region", "D.50.01", { geometry_kind: "point", coords: [[1, 1, 0.2]] });
  edge("gen_X1", "extracted_from", "gen_AR"); edge("gen_AR", "is_on_resource", "gen_S0"); edge("gen_X2", "extracted_from", "gen_D50");

  // papers: a PDF, a picture; photographs as a set
  document("gen_D70", NAME.papersDoc, "Report, invented", "gen_ep_2015");
  resource("gen_pdf", "relazione.pdf", "DosCo/relazione.pdf", { url_type: "document" }); edge("gen_D70", "has_linked_resource", "gen_pdf");
  resource("gen_jpg", "prospetto.jpg", "DosCo/prospetto.jpg", { url_type: "image" }); edge("gen_D70", "has_linked_resource", "gen_jpg");
  // a document that holds a PDF and nothing else
  document("gen_D72", "D.72", "Notes, invented", "gen_ep_2015");
  resource("gen_pdf2", "appunti.pdf", "DosCo/appunti.pdf", { url_type: "document" }); edge("gen_D72", "has_linked_resource", "gen_pdf2");
  node("gen_X3", "extractor", "D.70.01", {}, "p. 3"); edge("gen_X3", "extracted_from", "gen_D70");
  document("gen_D71", NAME.photosDoc, "Photographs, invented", "gen_ep_2015");
  model("gen_D71", survey, "gen_ep_2015", "gen_P0", "Muro_foto", 40);
  nodes.find((n) => n.id === "gen_P0").data.acquired = 2015; // its own date; the others' is their document's
  node("gen_set", "resource", "Campagna foto", { url: "../RB/foto", packaging: "directory" }); edge("gen_P0", "has_linked_resource", "gen_set");

  // units: proxies, sheets
  const SU = Object.fromEntries(["SU001", "SU002", "SU003", "SU004", "SU019", "SU050", "USV108"].map((u) => [u, byName(u)]));
  for (const u of ["SU001", "SU002", "SU003", "SU004"]) {
    const px = `gen_px_${u}`;
    node(px, "property", "geometry", { property_type: "geometry", value: `${px}_shape` }); edge(SU[u], "has_property", px);
    node(`${px}_shape`, "semantic_shape", `${u} geometry`, { convexshapes: [], spheres: [] }); edge(px, "has_semantic_shape", `${px}_shape`);
    resource(`${px}_res`, `${u}.glb`, `proxies/${u}.glb`, { url_type: "proxy_model" }); edge(`${px}_shape`, "has_linked_resource", `${px}_res`);
  }
  property(SU.SU003, "gen_def3", "definition", "A wall made for the test"); edge("gen_def3", "has_data_provenance", "gen_X3");
  property(SU.SU002, "gen_def2", "definition", nodes.find((n) => n.id === SU.SU002).description);
  property(SU.USV108, "gen_def108", "definition", "A level rebuilt for the test"); property(SU.USV108, "gen_int108", "interpretation", "A level read for the test");
  property(SU.SU003, "gen_cons3", "conservation_state", "good"); property(SU.SU001, "gen_cons1", "conservation_state", "poor");
  property(SU.SU001, "gen_mat1", "material", "test stone");
  property(SU.SU004, "gen_h4", "height", "1.20");
  node("gen_C02", "US", "C02", {}, "A layer of the test, over SU050"); edge("gen_C02", "overlies", SU.SU050); edge("gen_C02", "has_first_epoch", AD2);
  for (const [i, words] of ["A capital reused", "A column reused", "A block with the word prova", "A base reused"].entries()) {
    const id = `gen_RSF${i + 1}`; node(id, "RSF", `RSF00${i + 1}`, {}, words);
    // the first one is born before and lives on, reused; the others are born reused
    edge(id, "has_first_epoch", i ? byName("Post antiquity") : AD2); if (!i) edge(id, "survive_in_epoch", byName("Post antiquity"));
  }

  // two rooms made twice: the series inside «Edificio», the copy outside
  const work = (id, name, scale, created_at) => node(id, "FunctionalUnitNodeGroup", name, { scale, created_at });
  work("gen_W", "Edificio", "building", "2026-01-01T10:00:00Z");
  for (let i = 0; i < N.rooms; i++) for (const [copy, at] of [["a", "2026-01-02T10:00:00Z"], ["b", "2026-02-02T10:00:00Z"]]) {
    const id = work(`gen_W${i}${copy}`, `Stanza ${i + 1}`, "room", at);
    if (copy === "a") edge(id, "is_in_functional_unit", "gen_W");
    for (const u of i ? ["SU003", "SU004"] : ["SU001", "SU002"]) edge(SU[u], "is_in_functional_unit", id);
  }

  node("gen_narrative", "narrative", "Il racconto", { lang: "en", chapters: [
    { title: "The wall", blocks: [{ block_type: "prose", text: "A wall was built, then it fell." }, { block_type: "embed", ref: SU.SU003, view_type: "us" },
      { block_type: "prose", text: "The survey shows what is left of it." }, { block_type: "embed", ref: "gen_D50", view_type: "source" },
      { block_type: "prose", text: "The rest was rebuilt on paper." }, { block_type: "embed", ref: AD2, view_type: "matrix" }] },
    { title: "The reconstruction", blocks: [{ block_type: "prose", text: "Twelve parts, and why." }] },
    { title: "The sources", blocks: [{ block_type: "prose", text: "What was read." }] }] });

  const graph_id = raw.graph.graph_id;
  // the lane of 2015 on top, newest first; the rest of the drawing down by its height
  const L = raw.layout, H = 80;
  const layout = { ...L, canvas: { ...L.canvas, height: L.canvas.height + H },
    swimlanes: [{ epoch_id: "gen_ep_2015", order: 0, y: 0, height: H }, ...L.swimlanes.map((s) => ({ ...s, order: s.order + 1, y: s.y + H }))],
    positions: Object.fromEntries(Object.entries(L.positions).map(([id, p]) => [id, { ...p, y: p.y + H }])) };
  layout.positions.gen_RSF1 = { x: L.canvas.width + 60, y: 184, w: 90, h: 32 };   // in the band of Post antiquity
  return { header: { ...raw.header }, active_graph_id: graph_id,
    graphs: { [graph_id]: { graph_id, name: "Studio di prova", nodes, edges, layout } } };
}
/** the graph of a container (the active one) */
export const graphOf = (doc) => doc.graphs[doc.active_graph_id];

/** the study on disk: `<dir>/EM/Studio.em.json`; with `files`, the files its nodes name */
export function studioFile({ files = false, name = "Studio.em.json", doc = studio() } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "em-studio-generico-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "EM", name);
  mkdirSync(dirname(file), { recursive: true });
  if (files) for (const n of graphOf(doc).nodes) {
    const url = n.node_type === "resource" ? n.data?.url : null;
    if (!url) continue;
    const at = join(dirname(file), url);
    mkdirSync(dirname(at), { recursive: true });
    if (/tileset\.json$/.test(url)) cpSync(repoFile(`${TD}tiles-prova`), dirname(at), { recursive: true });
    else if (/\.glb$/.test(url)) copyFileSync(repoFile(`${TD}lod/muro_LOD${/@lod(\d)/.exec(url)?.[1] ?? 3}.glb`), at);
    else if (/\.jpg$/.test(url)) copyFileSync(repoFile(`${TD}catena-prospetto.jpg`), at);
    else if (/\.pdf$/.test(url)) writeFileSync(at, "%PDF-1.4\n%%EOF\n");
    else { mkdirSync(at, { recursive: true }); copyFileSync(repoFile(`${TD}catena-prospetto.jpg`), join(at, "foto_1.jpg")); }
  }
  writeFileSync(file, JSON.stringify(doc));
  return { dir, file, doc };
}
