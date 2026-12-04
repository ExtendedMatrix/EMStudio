/**
 * MICRO-ME5 · THE SPACE'S SCENE, MIRRORED INTO ITS WORKER — the worker's side.
 * What `space-mirror.ts` sends, rebuilt as three.js objects under one group of
 * the worker's scene (flat: each object carries its world matrix), drawn with
 * the tiles in the same pass — so a proxy behind a wall of the model is hidden
 * by the real depth, not by a ghost's.
 */
import type { MirrorFrame, MirrorTex } from "./tiles-remote-protocol";

export interface MirrorApply {
  root: any;
  apply(f: MirrorFrame): void;
  clear(): void;
  count(): number;
}

export function createMirrorApply(THREE: any): MirrorApply {
  const root = new THREE.Group();
  root.name = "space-mirror";
  root.matrixAutoUpdate = false;
  const objs = new Map<number, any>();
  const geoms = new Map<number, any>();
  const mats = new Map<number, any>();
  const texs = new Map<number, any>();
  /** material id → the texture ids it asked (re-applied when a picture comes) */
  const wantTex = new Map<number, { type: string; props: Record<string, any> }>();
  const fallback = () => new THREE.MeshBasicMaterial({ visible: false });

  const makeTex = (t: MirrorTex): any => {
    let tex: any;
    if (t.kind === "bitmap") tex = new THREE.Texture(t.image);
    else if (t.kind === "data") tex = new THREE.DataTexture(t.data, t.width, t.height, t.format, t.type);
    else { tex = new THREE.CompressedTexture(t.mipmaps, t.width, t.height, t.format, t.type); }
    const p = t.params;
    for (const k of ["wrapS", "wrapT", "magFilter", "minFilter", "anisotropy", "colorSpace", "generateMipmaps", "flipY", "premultiplyAlpha",
      "unpackAlignment", "channel", "rotation", "matrixAutoUpdate"]) if (p[k] !== undefined) tex[k] = p[k];
    if (p.offset) tex.offset.set(p.offset[0], p.offset[1]);
    if (p.repeat) tex.repeat.set(p.repeat[0], p.repeat[1]);
    if (p.center) tex.center.set(p.center[0], p.center[1]);
    if (p.matrix && p.matrixAutoUpdate === false) tex.matrix.fromArray(p.matrix);
    tex.needsUpdate = true;
    return tex;
  };

  const setMat = (id: number, type: string, props: Record<string, any>) => {
    let m = mats.get(id);
    if (!m || m.type !== type) {
      m?.dispose();
      const C = THREE[type];
      m = C ? new C() : fallback();
      mats.set(id, m);
      for (const o of objs.values()) relink(o);
    }
    let missing = false;
    for (const [k, v] of Object.entries(props)) {
      if (v && typeof v === "object") {
        if ("c" in v) { if (m[k]?.isColor) m[k].setRGB(v.c[0], v.c[1], v.c[2]); }
        else if ("t" in v) { const t = texs.get(v.t) ?? null; if (!t) missing = true; m[k] = t; }
        else if ("v" in v) { if (m[k]?.isVector2) m[k].set(v.v[0], v.v[1]); }
      } else if (v === null) m[k] = null;
      else m[k] = v;
    }
    if (missing) wantTex.set(id, { type, props }); else wantTex.delete(id);
    m.needsUpdate = true;
  };

  /** an object's material(s) and geometry, from their ids */
  const relink = (o: any) => {
    const d = o.userData.mirror;
    if (!d) return;
    if (d.g != null) o.geometry = geoms.get(d.g) ?? o.geometry;
    if (d.m != null) o.material = Array.isArray(d.m) ? d.m.map((x: number) => mats.get(x) ?? fallback()) : mats.get(d.m) ?? o.material;
  };

  const makeObj = (kind: string): any => {
    switch (kind) {
      case "Mesh": return new THREE.Mesh(new THREE.BufferGeometry(), fallback());
      case "LineSegments": return new THREE.LineSegments(new THREE.BufferGeometry(), fallback());
      case "LineLoop": return new THREE.LineLoop(new THREE.BufferGeometry(), fallback());
      case "Line": return new THREE.Line(new THREE.BufferGeometry(), fallback());
      case "Points": return new THREE.Points(new THREE.BufferGeometry(), fallback());
      case "HemisphereLight": return new THREE.HemisphereLight();
      case "DirectionalLight": { const l = new THREE.DirectionalLight(); l.target.matrixAutoUpdate = false; return l; }
      case "AmbientLight": return new THREE.AmbientLight();
      case "PointLight": return new THREE.PointLight();
      default: return null;
    }
  };

  return {
    root,
    count: () => objs.size,
    apply(f) {
      for (const id of f.dropTexs) { texs.get(id)?.dispose(); texs.delete(id); }
      for (const t of f.texs) {
        const was = texs.get(t.id);
        const tex = makeTex(t);
        texs.set(t.id, tex);
        // the materials holding the old one, or waiting for it
        for (const [mid, mt] of mats) for (const k of Object.keys(mt)) if (mt[k] && mt[k] === was) { mt[k] = tex; mt.needsUpdate = true; void mid; }
        was?.dispose();
      }
      for (const [mid, w] of [...wantTex]) if (Object.values(w.props).some((v: any) => v && typeof v === "object" && "t" in v && texs.has(v.t))) setMat(mid, w.type, w.props);
      for (const g of f.geoms) {
        const geo = new THREE.BufferGeometry();
        for (const a of g.attrs) geo.setAttribute(a.name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
        if (g.index) geo.setIndex(new THREE.BufferAttribute(g.index, 1));
        for (const [s, c, mi] of g.groups) geo.addGroup(s, c, mi);
        geo.setDrawRange(g.drawRange[0], g.drawRange[1] < 0 ? Infinity : g.drawRange[1]);
        geo.computeBoundingSphere();
        const was = geoms.get(g.id);
        geoms.set(g.id, geo);
        for (const o of objs.values()) if (o.userData.mirror?.g === g.id) o.geometry = geo;
        was?.dispose();
      }
      for (const m of f.mats) setMat(m.id, m.type, m.props);
      for (const id of f.gone) { const o = objs.get(id); if (o) { o.removeFromParent(); objs.delete(id); } }
      for (const d of f.objs) {
        let o = objs.get(d.id);
        if (!o) {
          o = makeObj(d.kind);
          if (!o) continue;
          o.matrixAutoUpdate = false;
          o.userData.mirror = { g: null, m: null };
          objs.set(d.id, o);
          root.add(o);
        }
        o.matrix.fromArray(d.mw);
        o.matrixWorldNeedsUpdate = true;
        o.visible = d.vis;
        o.renderOrder = d.ro;
        o.frustumCulled = d.fc;
        if (d.light) {
          o.color?.setRGB(d.light.color[0], d.light.color[1], d.light.color[2]);
          if (d.light.ground) o.groundColor?.setRGB(d.light.ground[0], d.light.ground[1], d.light.ground[2]);
          o.intensity = d.light.intensity;
          if (d.light.target && o.target) { o.target.matrixWorld.makeTranslation(d.light.target[0], d.light.target[1], d.light.target[2]); o.target.matrixWorldAutoUpdate = false; }
          if (d.light.distance !== undefined) { o.distance = d.light.distance; o.decay = d.light.decay; }
        } else {
          o.userData.mirror = { g: d.g ?? null, m: d.m ?? null };
          relink(o);
        }
      }
      // a geometry or material let go on the page, after its objects were (re)linked
      for (const id of f.dropGeoms) { const g = geoms.get(id); if (g) { g.dispose(); geoms.delete(id); } }
      for (const id of f.dropMats) { const m = mats.get(id); if (m) { m.dispose(); mats.delete(id); wantTex.delete(id); } }
    },
    clear() {
      for (const o of objs.values()) o.removeFromParent();
      objs.clear();
      for (const g of geoms.values()) g.dispose();
      for (const m of mats.values()) m.dispose();
      for (const t of texs.values()) t.dispose();
      geoms.clear(); mats.clear(); texs.clear(); wantTex.clear();
    },
  };
}
