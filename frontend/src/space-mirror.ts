/**
 * MICRO-ME5 (E.D., 1 Dec 2026: «il grafo, il Tabular e il resto dell'interfaccia
 * scorrono fluidi nell'app desktop») · THE SPACE'S SCENE, MIRRORED INTO ITS WORKER
 * — the page's side.
 *
 * ME4 put the tilesets in a worker; in WebKit (Safari, the desktop app) that
 * did not help, because the page still drew its own scene in WebGL and those
 * commands waited in the ONE GPU process behind the worker's uploads. Here the
 * page draws nothing: it keeps its three.js scene as a MODEL (the proxies, the
 * sketches, the grid, the gizmo, the previews — everything `scene3d.ts` builds,
 * unchanged, picked and edited as before) and, once per frame it would have
 * drawn, sends the worker what CHANGED (`collect`):
 *  · a geometry once (its attributes copied), again only when an attribute's
 *    version moves; its `dispose` lets the worker's copy go;
 *  · a material when its version or one of the values that change without a
 *    version (colour, opacity, the flags) moves: its type and own values;
 *  · a texture once its picture is there (an ImageBitmap made from it, a data
 *    or compressed texture's arrays copied);
 *  · per object its world matrix, effective visibility, render order (only
 *    when one changed), and the objects gone.
 * The ghosts of the worker's own tiles (`tiles-remote.ts`) are the page's
 * alone and are not sent. Whatever the mirror cannot carry (a shader of its
 * own, a video, instanced or skinned meshes, sprites) is REFUSED by name: the
 * scene then goes back to drawing on the page (`scene3d.ts`), as in ME4.
 */
import type { MirrorFrame, MirrorGeom, MirrorMat, MirrorObj, MirrorTex } from "./tiles-remote-protocol";

const MAT_TYPES = new Set(["MeshBasicMaterial", "MeshLambertMaterial", "MeshStandardMaterial", "MeshPhongMaterial",
  "MeshPhysicalMaterial", "MeshNormalMaterial", "MeshMatcapMaterial", "MeshToonMaterial", "LineBasicMaterial", "LineDashedMaterial", "PointsMaterial"]);
const TEX_KEYS = ["map", "alphaMap", "aoMap", "bumpMap", "displacementMap", "emissiveMap", "lightMap", "metalnessMap", "normalMap",
  "roughnessMap", "specularMap", "matcap", "gradientMap"];
/** a material's own values not carried (identity, the page's bookkeeping, what the worker cannot use) */
const MAT_SKIP = new Set(["uuid", "name", "type", "id", "version", "userData", "clippingPlanes", "defines", "envMap", "envMapRotation",
  "onBuild", "onBeforeRender", "onBeforeCompile", "customProgramCacheKey", "isMaterial", "blendColor"]);

export interface MirrorCollect { frame: MirrorFrame; transfer: Transferable[]; refused: string | null; objects: number; sentMB: number }

export interface SceneMirror {
  /** the scene's changes since the last call; `refused` names what the mirror cannot carry */
  collect(scene: any): MirrorCollect;
  stats(): { objects: number; geoms: number; mats: number; texs: number; sentMB: number; frames: number };
  dispose(): void;
}

const kindOf = (o: any): MirrorObj["kind"] | "refuse" | null => {
  if (o.isLight) {
    if (o.isHemisphereLight) return "HemisphereLight";
    if (o.isDirectionalLight) return "DirectionalLight";
    if (o.isAmbientLight) return "AmbientLight";
    if (o.isPointLight) return "PointLight";
    return "refuse";
  }
  if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || o.isSprite || o.isSplatMesh || o.isLOD) return "refuse";
  if (o.isMesh) return "Mesh";
  if (o.isLineSegments) return "LineSegments";
  if (o.isLineLoop) return "LineLoop";
  if (o.isLine) return "Line";
  if (o.isPoints) return "Points";
  if (o.material && o.geometry) return "refuse";
  return null;
};
const col = (c: any) => [c.r, c.g, c.b];

export function createSceneMirror(): SceneMirror {
  const objIds = new WeakMap<object, number>();
  let nextObj = 1;
  /** what the worker holds: object id → last matrix, flags */
  const objs = new Map<number, { mw: Float64Array; vis: boolean; ro: number; g: number; m: string; lsig: string }>();
  const geomIds = new WeakMap<object, number>(), matIds = new WeakMap<object, number>(), texIds = new WeakMap<object, number>();
  let nextGeom = 1, nextMat = 1, nextTex = 1;
  /** geometry id → the attributes' versions sent */
  const geomSent = new Map<number, string>();
  const matSent = new Map<number, Float64Array>();
  /** texture id → version sent (−1: on its way) */
  const texSent = new Map<number, number>();
  const texReady: MirrorTex[] = [];
  const dropGeoms: number[] = [], dropMats: number[] = [], dropTexs: number[] = [];
  let sentBytes = 0, frames = 0;

  const idOf = (map: WeakMap<object, number>, o: object, next: () => number): number => {
    let id = map.get(o);
    if (id == null) { id = next(); map.set(o, id); }
    return id;
  };

  const copy = (a: any): any => (ArrayBuffer.isView(a) ? (a as any).slice() : a);

  function geomOf(g: any, out: MirrorGeom[], transfer: Transferable[]): number | string {
    const id = idOf(geomIds, g, () => {
      const n = nextGeom++;
      g.addEventListener("dispose", () => { geomSent.delete(n); dropGeoms.push(n); });
      return n;
    });
    let sig = `${g.index ? g.index.version : -1}|${g.drawRange.start},${g.drawRange.count}|${g.groups.length}`;
    for (const k in g.attributes) { const a = g.attributes[k]; sig += `|${k}:${a.isInterleavedBufferAttribute ? a.data.version : a.version}:${a.count}`; }
    if (geomSent.get(id) === sig) return id;
    if (Object.keys(g.morphAttributes ?? {}).length) return "morph targets";
    const attrs: MirrorGeom["attrs"] = [];
    for (const name in g.attributes) {
      const a = g.attributes[name];
      let array: any;
      if (a.isInterleavedBufferAttribute) {
        array = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) array[i * a.itemSize + c] = a.getComponent(i, c);
      } else array = copy(a.array);
      attrs.push({ name, array, itemSize: a.itemSize, normalized: !!a.normalized });
      transfer.push(array.buffer); sentBytes += array.byteLength;
    }
    const index = g.index ? copy(g.index.array) : null;
    if (index) { transfer.push(index.buffer); sentBytes += index.byteLength; }
    out.push({ id, attrs, index, groups: g.groups.map((x: any) => [x.start, x.count, x.materialIndex ?? 0]),
      drawRange: [g.drawRange.start, Number.isFinite(g.drawRange.count) ? g.drawRange.count : -1] });
    geomSent.set(id, sig);
    return id;
  }

  /** a texture: its id now; its picture sent when ready (an ImageBitmap is made asynchronously) */
  function texOf(t: any): number | string {
    if (t.isVideoTexture || t.isCubeTexture || t.isDepthTexture || t.isFramebufferTexture || t.isCompressedArrayTexture
      || t.isDataArrayTexture || t.isData3DTexture || t.isRenderTargetTexture) return "a texture of a special kind";
    const id = idOf(texIds, t, () => {
      const n = nextTex++;
      t.addEventListener("dispose", () => { texSent.delete(n); dropTexs.push(n); });
      return n;
    });
    const v = texSent.get(id);
    if (v === t.version || v === -1) return id;
    const params: Record<string, any> = { wrapS: t.wrapS, wrapT: t.wrapT, magFilter: t.magFilter, minFilter: t.minFilter,
      anisotropy: t.anisotropy, colorSpace: t.colorSpace, generateMipmaps: t.generateMipmaps, flipY: t.flipY,
      premultiplyAlpha: t.premultiplyAlpha, unpackAlignment: t.unpackAlignment, channel: t.channel ?? 0,
      offset: [t.offset.x, t.offset.y], repeat: [t.repeat.x, t.repeat.y], rotation: t.rotation, center: [t.center.x, t.center.y],
      matrixAutoUpdate: t.matrixAutoUpdate, matrix: Array.from(t.matrix.elements), format: t.format, type: t.type };
    const version = t.version;
    if (t.isCompressedTexture) {
      const mipmaps = (t.mipmaps ?? []).map((m: any) => ({ data: copy(m.data), width: m.width, height: m.height }));
      texReady.push({ id, kind: "compressed", mipmaps, width: t.image?.width, height: t.image?.height, format: t.format, type: t.type, params });
      texSent.set(id, version);
      return id;
    }
    const img = t.image;
    if (!img) return id;
    if (t.isDataTexture || (img.data && ArrayBuffer.isView(img.data))) {
      texReady.push({ id, kind: "data", data: copy(img.data), width: img.width, height: img.height, format: t.format, type: t.type, params });
      texSent.set(id, version);
      return id;
    }
    // a picture: an <img> not loaded yet waits for the next frame
    if (typeof HTMLImageElement !== "undefined" && img instanceof HTMLImageElement && !(img.complete && img.naturalWidth)) return id;
    if (typeof createImageBitmap !== "function") return "no createImageBitmap";
    texSent.set(id, -1);
    // the page's flipY is the upload's: an ImageBitmap carries its own orientation
    const flip = !!t.flipY && !(typeof ImageBitmap !== "undefined" && img instanceof ImageBitmap);
    createImageBitmap(img, { imageOrientation: flip ? "flipY" : "from-image", premultiplyAlpha: t.premultiplyAlpha ? "premultiply" : "none",
      colorSpaceConversion: "none" } as ImageBitmapOptions)
      .then((bmp) => { if (texSent.get(id) !== -1) { bmp.close(); return; } texReady.push({ id, kind: "bitmap", image: bmp, params: { ...params, flipY: false } }); texSent.set(id, version); },
        () => { texSent.delete(id); });
    return id;
  }

  /** what changes a material without its version: a few numbers, compared each frame */
  const matSig = (m: any): number[] => [m.version, m.visible ? 1 : 0, m.opacity, m.transparent ? 1 : 0, m.depthWrite ? 1 : 0, m.depthTest ? 1 : 0,
    m.colorWrite ? 1 : 0, m.side, m.color ? m.color.r : -1, m.color ? m.color.g : -1, m.color ? m.color.b : -1,
    m.emissive ? m.emissive.r + m.emissive.g * 3 + m.emissive.b * 7 : -1, m.map ? m.map.id * 1e3 + m.map.version : -1,
    m.wireframe ? 1 : 0, m.alphaTest ?? 0, m.polygonOffset ? m.polygonOffsetFactor * 31 + m.polygonOffsetUnits : -1e9,
    m.dashSize ?? 0, m.gapSize ?? 0, m.size ?? 0, m.vertexColors ? 1 : 0];
  function matOf(m: any, out: MirrorMat[]): number | string {
    if (!MAT_TYPES.has(m.type)) return `the material ${m.type}`;
    const id = idOf(matIds, m, () => {
      const n = nextMat++;
      m.addEventListener("dispose", () => { matSent.delete(n); dropMats.push(n); });
      return n;
    });
    const sig = matSig(m);
    const was = matSent.get(id);
    if (was && was.length === sig.length && sig.every((x, i) => x === was[i] || (Number.isNaN(x) && Number.isNaN(was[i])))) {
      // its textures still on their way: asked again until they are sent
      for (const k of TEX_KEYS) { const t = m[k]; if (t?.isTexture) texOf(t); }
      return id;
    }
    const props: Record<string, any> = {};
    for (const k of Object.keys(m)) {
      if (k.startsWith("_") || MAT_SKIP.has(k)) continue;
      const v = m[k];
      if (v == null) { if (TEX_KEYS.includes(k)) props[k] = null; continue; }
      if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") props[k] = v;
      else if (v.isColor) props[k] = { c: col(v) };
      else if (v.isTexture) { const t = texOf(v); if (typeof t === "string") return t; props[k] = { t }; }
      else if (v.isVector2) props[k] = { v: [v.x, v.y] };
    }
    out.push({ id, type: m.type, props });
    matSent.set(id, Float64Array.from(sig));
    return id;
  }

  return {
    collect(scene) {
      frames++;
      const before = sentBytes;
      const frame: MirrorFrame = { geoms: [], texs: [], mats: [], objs: [], gone: [], dropGeoms: [], dropMats: [], dropTexs: [] };
      const transfer: Transferable[] = [];
      let refused: string | null = null;
      const seen = new Set<number>();
      const visit = (o: any, vis: boolean) => {
        if (refused) return;
        // the ghosts of the worker's own tiles: the page's (depth, rays), not drawn twice
        if (o.userData?.remoteTiles != null) return;
        const v = vis && o.visible !== false;
        const k = kindOf(o);
        if (k === "refuse") { refused = `${o.type || "an object"}${o.name ? ` «${o.name}»` : ""}`; return; }
        if (k) {
          const id = idOf(objIds, o, () => nextObj++);
          seen.add(id);
          let g = 0, mk = "", m: number | number[] | undefined, lsig = "";
          let light: MirrorObj["light"];
          if (o.isLight) {
            light = { color: col(o.color), intensity: o.intensity };
            if (o.groundColor) light.ground = col(o.groundColor);
            if (o.isDirectionalLight) { o.target.updateMatrixWorld(); light.target = [o.target.matrixWorld.elements[12], o.target.matrixWorld.elements[13], o.target.matrixWorld.elements[14]]; }
            if (o.isPointLight) { light.distance = o.distance; light.decay = o.decay; }
            lsig = JSON.stringify(light);
          } else {
            const gg = geomOf(o.geometry, frame.geoms, transfer);
            if (typeof gg === "string") { refused = gg; return; }
            g = gg;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            const ids: number[] = [];
            for (const mt of mats) {
              // the page's ghost material (depth only, ME4) never reaches the worker
              if (mt?.userData?.ghost) return;
              const r = matOf(mt, frame.mats);
              if (typeof r === "string") { refused = r; return; }
              ids.push(r);
            }
            m = Array.isArray(o.material) ? ids : ids[0];
            mk = ids.join(",");
          }
          const e = o.matrixWorld.elements;
          const was = objs.get(id);
          let same = !!was && was.vis === v && was.ro === o.renderOrder && was.g === g && was.m === mk && was.lsig === lsig;
          if (same) for (let i = 0; i < 16; i++) if (was!.mw[i] !== e[i]) { same = false; break; }
          if (!same) {
            objs.set(id, { mw: Float64Array.from(e), vis: v, ro: o.renderOrder, g, m: mk, lsig });
            frame.objs.push({ id, kind: k, ...(g ? { g } : {}), ...(m !== undefined ? { m } : {}), mw: Array.from(e), vis: v,
              ro: o.renderOrder, fc: o.frustumCulled !== false, ...(light ? { light } : {}) });
          }
        }
        // an invisible branch is still walked (its objects stay the worker's, hidden), cheaply
        const ch = o.children;
        for (let i = 0; i < ch.length; i++) visit(ch[i], v);
      };
      visit(scene, true);
      for (const id of objs.keys()) if (!seen.has(id)) { objs.delete(id); frame.gone.push(id); }
      frame.texs = texReady.splice(0);
      for (const t of frame.texs) {
        if (t.image) transfer.push(t.image);
        if (t.data) { transfer.push(t.data.buffer); sentBytes += t.data.byteLength; }
        for (const mm of t.mipmaps ?? []) { transfer.push(mm.data.buffer); sentBytes += mm.data.byteLength; }
        if (t.image) sentBytes += t.image.width * t.image.height * 4;
      }
      // a thing disposed and sent again in this same frame (three lets a disposed geometry be drawn again) stays
      const resent = (ids: number[], list: Array<{ id: number }>) => { const s = new Set(list.map((x) => x.id)); return ids.filter((x) => !s.has(x)); };
      frame.dropGeoms = resent(dropGeoms.splice(0), frame.geoms); frame.dropMats = resent(dropMats.splice(0), frame.mats);
      frame.dropTexs = resent(dropTexs.splice(0), frame.texs);
      return { frame, transfer: [...new Set(transfer)], refused, objects: seen.size, sentMB: +((sentBytes - before) / 1048576).toFixed(2) };
    },
    stats: () => ({ objects: objs.size, geoms: geomSent.size, mats: matSent.size, texs: texSent.size, sentMB: +(sentBytes / 1048576).toFixed(1), frames }),
    dispose() { objs.clear(); geomSent.clear(); matSent.clear(); texSent.clear(); texReady.length = 0; },
  };
}

/** a mirror frame with nothing in it (no message sent) */
export const emptyMirrorFrame = (f: MirrorFrame): boolean => !f.geoms.length && !f.texs.length && !f.mats.length && !f.objs.length
  && !f.gone.length && !f.dropGeoms.length && !f.dropMats.length && !f.dropTexs.length;
