/**
 * MICRO-PT146 (E.D., 28 Dec 2026) · the simulation of an event, played in the
 * Space: a driver of the scene (as the GIS layers: `GeoDriver`) and its bar.
 *
 * With an event (SE) selected its .glb is drawn over the epoch in front, every
 * animation together, from the first to the last frame, once. It starts by
 * itself — not with «reduce motion» — and rests on the end. Another selection:
 * the bodies and the bar go, the rest was never touched; a camera moved by the
 * bar's ⤢ goes back, unless the person moved it since.
 *
 * What a body is comes from s3Dgraphy (`SimPieces`), never guessed: until it
 * answers, or without a bridge, the bodies keep the materials of the file.
 * Told apart without colour too: a find is solid with a solid line, a
 * hypothesis see-through with a dashed line, the scene has no line.
 */
import { engine } from "./embed3d-native";
import { tilesEngine, withDecoders } from "./tiles3d";
import { frameSphere, type CamState, type Pose, type V3 } from "./space-nav";
import type { GeoCtx, GeoDriver, SpaceSceneHandle } from "./scene3d";
import type { PieceClass, SimPieces } from "./simulation";

export interface SimAsk {
  eventId: string;
  name: string;
  /** null: nothing to fetch, `why` says it */
  url: string | null;
  why?: string;
  pose?: Pose;
  pieces: SimPieces | null;
  /** …why there are none (asking, no bridge) */
  piecesWhy: string;
}
export interface SimDeps {
  host: HTMLElement;
  /** where the bar goes: below the scene, which it never covers */
  below: HTMLElement;
  handle: SpaceSceneHandle;
  ask(): SimAsk | null;
  bytes(url: string): Promise<ArrayBuffer>;
  failed(e: unknown, name: string): string;
  /** linear rgb of a find (em_visual_rules, SF) */
  foundRgb(): [number, number, number] | null;
  t(k: string, v?: Record<string, string>): string;
  tn(k: string, n: number): string;
  num(v: number): string;
}
export interface SimHit { name: string; cls: PieceClass | null; node: string | null; distance: number }
export interface SimSpace {
  refresh(): void;
  pick(o: V3, d: V3): SimHit | null;
  say(words: string): void;
  destroy(): void;
}

const reduced = (): boolean => { try { return !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
const NEUTRAL: [number, number, number] = [0.36, 0.38, 0.41];
/** over this many triangles a body has no lines (they would cost more than it) */
const LINE_TRIS = 60000;

interface Body { mesh: any; name: string; file: any }

export function mountSimSpace(d: SimDeps): SimSpace {
  let ask: SimAsk | null = null;
  let key = "";
  let ctx: GeoCtx | null = null;
  let group: any = null;
  let mixer: any = null;
  let actions: Array<{ action: any; end: number }> = [];
  let bodies: Body[] = [];
  let own: any[] = [];
  let at = 0, dur = 0, playing = false, last = 0, wakeTill = 0, turn = 0;
  let state: "loading" | "ready" | "error" = "loading";
  let words = "", said = "", styled: SimPieces | null = null;
  let camBefore: CamState | null = null, camSet: CamState | null = null;

  // ── the bar ───────────────────────────────────────────────────────────────
  const bar = document.createElement("div");
  bar.className = "scn-sim hidden";
  bar.setAttribute("role", "group");
  for (const ev of ["pointerdown", "dblclick", "contextmenu", "wheel", "keydown", "keyup"]) bar.addEventListener(ev, (e) => e.stopPropagation());
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, k = ""): HTMLElementTagNameMap[K] => {
    const x = document.createElement(tag);
    x.className = cls;
    if (k) x.dataset.sim = k;
    return x;
  };
  const head = el("div", "scn-sim-head", "head");
  const row = el("div", "scn-sim-row");
  const button = (k: string, glyph: string, run: () => void): HTMLButtonElement => {
    const b = el("button", "eb-btn scn-sim-btn", k);
    b.type = "button";
    b.textContent = glyph;
    b.addEventListener("click", run);
    return b;
  };
  const bStart = button("start", "⏮", () => { playing = false; seek(0); });
  const bPlay = button("play", "▶", () => { if (playing) { playing = false; paint(); } else play(); });
  const range = el("input", "scn-sim-range", "at");
  range.type = "range";
  range.min = "0";
  range.step = "0.01";
  range.addEventListener("input", () => { playing = false; seek(Number(range.value)); });
  const time = el("span", "scn-sim-time", "time");
  const bFrame = button("frame", "⤢", () => frame());
  row.append(bStart, bPlay, range, time, bFrame);
  const legend = el("div", "scn-sim-legend", "legend");
  const line = el("div", "scn-sim-say", "say");
  line.setAttribute("role", "status");
  bar.append(head, row, legend, line);
  d.below.appendChild(bar);

  const label = (b: HTMLElement, w: string): void => { if (b.title !== w) { b.title = w; b.setAttribute("aria-label", w); } };
  /** the position, at every frame */
  function paintTime(): void {
    range.value = String(at);
    const w = d.t("sim.time", { at: d.num(at), dur: d.num(dur) });
    if (time.textContent !== w) { time.textContent = w; range.setAttribute("aria-valuetext", w); }
  }
  function paint(): void {
    bar.classList.toggle("hidden", !ask);
    if (!ask) return;
    bar.dataset.event = ask.eventId;
    bar.dataset.state = state;
    bar.setAttribute("aria-label", d.t("sim.barLabel", { x: ask.name }));
    head.textContent = d.t("sim.barHead", { x: ask.name });
    const can = state === "ready" && dur > 0;
    row.classList.toggle("hidden", state !== "ready");
    for (const b of [bStart, bPlay, range]) b.disabled = !can;
    bPlay.textContent = playing ? "⏸" : "▶";
    bPlay.dataset.playing = String(playing);
    label(bPlay, d.t(playing ? "sim.pause" : "sim.play"));
    label(bStart, d.t("sim.start"));
    label(bFrame, d.t("sim.frame"));
    range.setAttribute("aria-label", d.t("sim.position"));
    range.max = String(dur);
    paintTime();
    legend.textContent = "";
    const p = ask.pieces;
    if (state === "ready" && p)
      for (const [k, n] of [["found", p.found.length], ["hypothesised", p.hypothesised.length], ["still", p.still.length], ["missing", p.missing.length]] as const) {
        if (!n) continue;
        const chip = el("span", "sim-chip");
        chip.dataset.piece = k;
        const mark = el("i", "sim-mark");
        mark.dataset.piece = k;
        chip.append(mark, ` ${d.tn(`sim.n.${k}`, n)}`);
        legend.appendChild(chip);
      }
    line.textContent = state === "loading" ? d.t("sim.loading") : state === "error" ? words
      : [said, dur > 0 ? "" : d.t("sim.noMotion"), p ? "" : ask.piecesWhy].filter(Boolean).join(" · ");
    line.classList.toggle("warn", state === "error" || (state === "ready" && !dur));
  }

  // ── the motion ────────────────────────────────────────────────────────────
  /** every animation at the same second; one shorter than the others rests on its own last key */
  function pose(): void {
    for (const { action, end } of actions) action.time = Math.min(at, end);
    mixer?.update(0);
    wakeTill = performance.now() + 300;
  }
  function seek(t: number): void { at = Math.max(0, Math.min(dur, t)); pose(); paint(); }
  function play(): void {
    if (!dur) return;
    if (at >= dur) at = 0;
    playing = true;
    said = "";
    last = performance.now();
    pose();
    paint();
  }

  /** where the bodies pass: the box of the first and of the last frame */
  function sphere(): { c: V3; r: number } | null {
    if (!group || !ctx) return null;
    const { THREE } = ctx;
    const now = at, b = new THREE.Box3(), one = new THREE.Box3();
    for (const t of [0, dur, now]) { at = t; pose(); group.updateMatrixWorld(true); b.union(one.setFromObject(group)); }
    if (b.isEmpty()) return null;
    const s = b.getBoundingSphere(new THREE.Sphere());
    return { c: [s.center.x, s.center.y, s.center.z], r: Math.max(s.radius, 0.1) };
  }
  let place: { c: V3; r: number } | null = null;
  const near = (a: CamState, b: CamState): boolean => {
    const far = Math.hypot(...a.pos.map((x, i) => x - a.target[i])) || 1;
    return [...a.pos, ...a.target].every((x, i) => Math.abs(x - [...b.pos, ...b.target][i]) < far * 1e-3);
  };
  function frame(): void {
    const cam = d.handle.camera();
    if (!cam || !place) return;
    if (!camSet || !near(cam, camSet)) camBefore = cam;
    camSet = frameSphere(cam, place.c, place.r, ctx?.fov ?? 40, d.host.clientWidth / Math.max(1, d.host.clientHeight));
    d.handle.setCamera(camSet);
    said = "";
    paint();
  }
  /** the centre of the fall is not on the screen: said, the camera does not move by itself */
  function outOfView(): boolean {
    const p = place && d.handle.project?.(place.c);
    if (!place) return false;
    if (!p) return true;
    const r = d.host.getBoundingClientRect();
    return p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom;
  }

  // ── what a body is ────────────────────────────────────────────────────────
  const classOf = (name: string): PieceClass | null => {
    const p = ask?.pieces;
    if (!p) return null;
    return p.found.some((f) => f.name === name) ? "found" : p.hypothesised.includes(name) ? "hypothesised" : p.still.includes(name) ? "still" : null;
  };
  function undress(): void {
    for (const b of bodies) b.mesh.material = b.file;
    for (const x of own) { x.parent?.remove(x); x.geometry?.dispose(); x.dispose?.(); }
    own = [];
  }
  function dress(): void {
    if (!group || !ctx) return;
    undress();
    styled = ask?.pieces ?? null;
    if (!styled) return;
    const { THREE } = ctx;
    const colour = (rgb: [number, number, number]) => new THREE.Color().setRGB(...rgb);
    const mat = (rgb: [number, number, number], opacity: number) => new THREE.MeshLambertMaterial({ color: colour(rgb), side: THREE.DoubleSide,
      transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
    const look: Record<PieceClass, any> = { found: mat(d.foundRgb() ?? NEUTRAL, 1), hypothesised: mat(NEUTRAL, 0.35), still: mat(NEUTRAL, 0.55) };
    const solid = new THREE.LineBasicMaterial({ color: 0x1d1d1b });
    own.push(...Object.values(look), solid);
    for (const b of bodies) {
      const cls = classOf(b.name);
      if (!cls) continue;
      b.mesh.material = look[cls];
      const g = b.mesh.geometry;
      if (cls === "still" || (g.index?.count ?? g.attributes.position?.count ?? 0) / 3 > LINE_TRIS) continue;
      const edges = new THREE.EdgesGeometry(g, 25);
      let m = solid;
      if (cls === "hypothesised") {
        g.computeBoundingSphere();
        const dash = Math.max((g.boundingSphere?.radius ?? 1) / 7, 1e-3);
        m = new THREE.LineDashedMaterial({ color: 0x1d1d1b, dashSize: dash, gapSize: dash * 0.7 });
        own.push(m);
      }
      const lines = new THREE.LineSegments(edges, m);
      if (cls === "hypothesised") lines.computeLineDistances();
      lines.userData.simLine = true;
      b.mesh.add(lines);
      own.push(lines);
    }
    wakeTill = performance.now() + 300;
  }

  // ── the file ──────────────────────────────────────────────────────────────
  function clear(): void {
    undress();
    if (group) {
      group.parent?.remove(group);
      mixer?.stopAllAction();
      const mats = new Set<any>();
      group.traverse((o: any) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) mats.add(m); });
      for (const m of mats) { for (const v of Object.values(m)) if ((v as any)?.isTexture) (v as any).dispose(); m.dispose(); }
    }
    group = null; mixer = null; actions = []; bodies = []; styled = null; place = null;
    at = 0; dur = 0; playing = false; said = "";
  }
  const applyPose = (p?: Pose): void => {
    if (!group) return;
    group.position.set(...(p?.position ?? [0, 0, 0]));
    group.rotation.set(...(p?.rotation ?? [0, 0, 0]));
    group.scale.set(...(p?.scale ?? [1, 1, 1]));
  };
  async function load(c: GeoCtx): Promise<void> {
    const a = ask, mine = ++turn;
    if (!a) return;
    if (!a.url) { state = "error"; words = a.why ?? d.t("sim.noFile"); paint(); return; }
    state = "loading";
    paint();
    try {
      const [E, buf] = await Promise.all([engine(), d.bytes(a.url)]);
      const loader = new E.GLTFLoader();
      // a compressed copy wants the tiles' decoders; a plain one does not wait for them
      await tilesEngine().then((T) => withDecoders(loader, E, T, c.renderer)).catch(() => undefined);
      const gltf: any = await new Promise((res, rej) => loader.parse(buf, "", res, rej));
      if (mine !== turn || ctx !== c || !ask) return;
      const { THREE } = c;
      group = new THREE.Group();
      group.name = "simulation";
      group.add(gltf.scene);
      applyPose(ask.pose);
      // the bodies by the name the FILE gives them (three rewrites the names of
      // its objects), an animated node carrying the meshes under it: `glb_motion`
      const js = gltf.parser.json;
      const moving = new Set<number>((js.animations ?? []).flatMap((x: any) => (x.channels ?? []).map((q: any) => q.target?.node)));
      const index = (o: any): number | undefined => gltf.parser.associations.get(o)?.nodes;
      gltf.scene.traverse((o: any) => {
        if (!o.isMesh) return;
        let first: number | undefined, at0: number | undefined;
        for (let x = o; x; x = x.parent) {
          const i = index(x);
          if (i === undefined) continue;
          first ??= i;
          if (moving.has(i)) { at0 = i; break; }
        }
        bodies.push({ mesh: o, name: String(js.nodes?.[at0 ?? first ?? -1]?.name ?? ""), file: o.material });
      });
      mixer = new THREE.AnimationMixer(gltf.scene);
      actions = (gltf.animations as any[]).map((clip) => {
        const action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
        return { action, end: clip.duration as number };
      });
      dur = actions.reduce((m, x) => Math.max(m, x.end), 0);
      at = dur;
      c.scene.add(group);
      state = "ready";
      place = sphere();
      dress();
      if (outOfView()) said = d.t("sim.outOfView");
      const hint = said;
      if (dur && !reduced()) play();
      said = hint;
      paint();
    } catch (e) {
      if (mine !== turn) return;
      clear();
      state = "error";
      words = d.failed(e, a.name);
      paint();
    }
  }

  const driver: GeoDriver = {
    attach(c) { ctx = c; void load(c); },
    detach() { turn++; clear(); ctx = null; },
    update() {
      if (!playing) return;
      const now = performance.now();
      at = Math.min(dur, at + Math.min(0.25, (now - last) / 1000));
      last = now;
      pose();
      if (at >= dur) { playing = false; paint(); } else paintTime();
    },
    ownsPointer: () => false,
    far() {
      const cam = place && d.handle.camera();
      return cam && place ? Math.hypot(...cam.pos.map((x, i) => x - place!.c[i])) + place.r * 2 : null;
    },
    setCamera() { /* it holds none */ },
    busy: () => playing || performance.now() < wakeTill,
  };

  // the probes' seam: the second it is at, and each body as it is drawn now
  (d.host as unknown as { __spaceSim?: () => unknown }).__spaceSim = () => ({ event: ask?.eventId ?? null, state, at, dur, playing,
    drawn: !!group?.parent, bodies: bodies.map((b) => {
      const box = new ctx!.THREE.Box3().setFromObject(b.mesh), c = box.getCenter(new ctx!.THREE.Vector3());
      const lines = b.mesh.children.find((x: any) => x.userData.simLine);
      return { name: b.name, cls: classOf(b.name), centre: [c.x, c.y, c.z], opacity: b.mesh.material.opacity, own: b.mesh.material === b.file,
        line: lines ? (lines.material.isLineDashedMaterial ? "dashed" : "solid") : null, screen: d.handle.project?.([c.x, c.y, c.z]) ?? null };
    }) });

  function leave(): void {
    d.handle.setSimulation(null);
    const cam = camSet && camBefore ? d.handle.camera() : null;
    if (cam && near(cam, camSet!)) d.handle.setCamera(camBefore!);
    camBefore = camSet = null;
  }

  return {
    refresh() {
      const next = d.ask();
      const k = next ? JSON.stringify([next.eventId, next.url, next.url ? "" : next.why]) : "";
      if (k !== key) {
        if (key) leave();
        key = k;
        ask = next;
        state = "loading";
        if (next) d.handle.setSimulation(driver);
        paint();
        return;
      }
      if (!next) return;
      const moved = JSON.stringify(next.pose) !== JSON.stringify(ask?.pose);
      ask = next;
      if (group && moved) { applyPose(next.pose); place = sphere(); }
      if (group && next.pieces !== styled) dress();
      paint();
    },
    pick(o, dir) {
      if (!group || !ctx) return null;
      const { THREE } = ctx;
      const ray = new THREE.Raycaster(new THREE.Vector3(...o), new THREE.Vector3(...dir));
      const hit = ray.intersectObjects(bodies.map((b) => b.mesh), false)[0];
      const name = hit && bodies.find((b) => b.mesh === hit.object)?.name;
      if (!hit || name === undefined) return null;
      return { name, cls: classOf(name), node: ask?.pieces?.found.find((f) => f.name === name)?.node ?? null, distance: hit.distance };
    },
    say(w) { said = w; paint(); },
    destroy() { d.handle.setSimulation(null); key = ""; ask = null; bar.remove(); },
  };
}
