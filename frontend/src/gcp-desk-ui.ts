/**
 * MICRO-PT114 · THE DESK OF THE GROUND CONTROL POINTS, in the page.
 *
 * A panel beside the Space (not modal: a point is taken ON THE MODEL by a click
 * in the Space while it is open): the survey's file read (chosen, or pasted —
 * on the web there is no bridge and the page reads it), the GCPs chosen among
 * its points, each clicked with precision on the photographs of the series
 * (the lens, the zoom, the arrows a pixel at a time, a finger's point above the
 * fingertip), the registration computed with its residuals point by point and
 * in total in the survey's unit, a point excluded and the fit computed again;
 * fewer than three points on the model: said, not computed. When the
 * calculation is the engine's (points seen on the photographs only), the
 * request for the node. Until «Save» nothing is in the graph; every gesture is
 * one undo of the desk; «Save» is one undo of the document.
 *
 * The geometry and the shapes: gcp-desk.ts. The texts are handed in (i18n
 * stays in main.ts), and so is everything that reaches the graph, the Space or
 * the node.
 */
import { componentChip } from "./component-words";
import { fixed } from "./transform3d";
import type { DeskFit, GcpPoint, PlacementState, V2, V3, View } from "./gcp-desk";
import {
  DeskHistory, PLACEMENT_COMPONENTS, fingerTarget, fitDesk, fitView, gcpSetFromSurvey, lensRect, normaliseCrs, nudge,
  roundPixel, setExcluded, setLocal, setObservation, toImage, toScreen, zoomAt, residualWords, seenOnPhotos, suspects,
} from "./gcp-desk";

export interface DeskState {
  points: GcpPoint[];
  /** the GCPs chosen among the survey's points */
  chosen: string[];
  crs: string;
  scale: boolean;
  survey: { name: string; text: string; resourceId: string | null } | null;
  skipped: Array<{ line: number; why: string }>;
}

export interface DeskOptions {
  t: (key: string, vars?: Record<string, string | number>) => string;
  modelName: string;
  state: PlacementState | null;
  /** the judge admits it in the study's local system: placed there, never «not placed» */
  local?: boolean;
  photos: Array<{ id: string; name: string }>;
  /** the bytes of a photograph as an URL the page can draw; a string reason when it cannot */
  photoUrl: (id: string) => Promise<{ url: string } | { why: string }>;
  initial: Partial<DeskState>;
  /** where a model is to be clicked: null when the model is not in the Space (the reason) */
  modelPickable: () => string | null;
  pickModel: (pointId: string) => void;
  cancelPick: () => void;
  save: (s: DeskState, fit: DeskFit | null) => boolean;
  /** the engine's road: a sentence of what happened, or of what is missing */
  askNode: (s: DeskState) => Promise<string>;
  /** the node's verdict before asking (null = it can be asked) */
  nodeVerdict: (s: DeskState) => string | null;
  closed: () => void;
}

export interface DeskHandle {
  el: HTMLElement;
  state(): DeskState;
  fit(): DeskFit | null;
  setLocal(pointId: string, local: V3): void;
  picking(): string | null;
  undo(): boolean;
  redo(): boolean;
  gestures(): number;
  close(): void;
  /** for the checks: the photograph shown, its view, a click on it in IMAGE pixels, a key */
  test: {
    photo(): string | null;
    show(id: string): Promise<boolean>;
    view(): View | null;
    clickImage(ip: V2): boolean;
    key(k: string, shift?: boolean): void;
    loadSurvey(name: string, text: string): void;
    select(pointId: string): void;
    canvas(): HTMLCanvasElement;
  };
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  if (text) x.textContent = text;
  return x;
};

export function openGcpDesk(o: DeskOptions): DeskHandle {
  const t = o.t;
  const init: DeskState = {
    points: o.initial.points ?? [], chosen: o.initial.chosen ?? (o.initial.points ?? []).map((p) => p.id),
    crs: o.initial.crs ?? "", scale: o.initial.scale ?? true, survey: o.initial.survey ?? null, skipped: o.initial.skipped ?? [],
  };
  const H = new DeskHistory<DeskState>(init);
  let active: string | null = init.chosen[0] ?? null;
  let picking: string | null = null;
  let lastFit: DeskFit | null = null;
  let photoId: string | null = null;
  let img: HTMLImageElement | null = null;
  let view: View | null = null;
  let escArmed = false;
  let engineWords = "";

  const root = el("div", "gcp-desk");
  root.dataset.gcpDesk = "1";
  root.tabIndex = -1;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", t("gcp.title", { name: o.modelName }));

  // ── head ──
  const head = el("div", "gcp-head");
  head.appendChild(el("b", "", t("gcp.title", { name: o.modelName })));
  const close = el("button", "tv-act gcp-x", "×");
  close.type = "button"; close.title = t("gcp.cancel"); close.dataset.gcp = "close";
  close.addEventListener("click", () => doClose());
  head.appendChild(close);
  root.appendChild(head);
  const stateLine = el("div", "gcp-state");
  root.appendChild(stateLine);
  // the sections scroll; the head and the foot stay (a foot over the photograph would take its taps)
  const body = el("div", "gcp-body");
  root.appendChild(body);

  // ── 1 · the survey ──
  const s1 = el("section", "gcp-sect");
  s1.appendChild(el("h4", "", t("gcp.survey")));
  const surveyRow = el("div", "gcp-row");
  const fileIn = el("input"); fileIn.type = "file"; fileIn.dataset.gcp = "file"; fileIn.className = "gcp-file";
  const fileBtn = el("button", "tv-act", t("gcp.chooseFile")); fileBtn.type = "button"; fileBtn.dataset.gcp = "choose";
  fileBtn.addEventListener("click", () => fileIn.click());
  fileIn.addEventListener("change", async () => {
    const f = fileIn.files?.[0];
    if (!f) return;
    loadSurvey(f.name, await f.text());
    fileIn.value = "";
  });
  const pasteBtn = el("button", "tv-act", t("gcp.paste")); pasteBtn.type = "button"; pasteBtn.dataset.gcp = "paste";
  const crsIn = el("input", "gcp-crs"); crsIn.type = "text"; crsIn.placeholder = t("gcp.crsPh"); crsIn.value = init.crs; crsIn.dataset.gcp = "crs";
  crsIn.addEventListener("keydown", (e) => e.stopPropagation());
  crsIn.addEventListener("change", () => { H.seal(); H.push({ ...H.now, crs: crsIn.value.trim() }); draw(); });
  const crsLab = el("label", "gcp-crs-lab", t("gcp.crs")); crsLab.appendChild(crsIn);
  surveyRow.append(fileBtn, pasteBtn, crsLab, fileIn);
  s1.appendChild(surveyRow);
  const pasteBox = el("div", "gcp-paste hidden");
  const pasteTa = el("textarea"); pasteTa.rows = 4; pasteTa.placeholder = t("gcp.pastePh"); pasteTa.dataset.gcp = "pasteText";
  pasteTa.addEventListener("keydown", (e) => e.stopPropagation());
  const pasteOk = el("button", "tv-act", t("gcp.read")); pasteOk.type = "button"; pasteOk.dataset.gcp = "read";
  pasteOk.addEventListener("click", () => { if (pasteTa.value.trim()) { loadSurvey(t("gcp.pasted"), pasteTa.value); pasteBox.classList.add("hidden"); } });
  pasteBox.append(pasteTa, pasteOk);
  pasteBtn.addEventListener("click", () => { pasteBox.classList.toggle("hidden"); if (!pasteBox.classList.contains("hidden")) pasteTa.focus(); });
  s1.appendChild(pasteBox);
  const surveyWords = el("div", "gcp-note"); surveyWords.dataset.gcp = "surveyWords";
  s1.appendChild(surveyWords);
  body.appendChild(s1);

  // ── 2 · the points ──
  const s2 = el("section", "gcp-sect");
  s2.appendChild(el("h4", "", t("gcp.points")));
  const table = el("table", "gcp-points");
  s2.appendChild(table);
  body.appendChild(s2);

  // ── 3 · the photographs ──
  const s3 = el("section", "gcp-sect");
  s3.appendChild(el("h4", "", t("gcp.photos")));
  const strip = el("div", "gcp-strip");
  s3.appendChild(strip);
  const stage = el("div", "gcp-stage");
  const cv = el("canvas", "gcp-canvas"); cv.dataset.gcp = "canvas";
  const lens = el("canvas", "gcp-lens hidden"); lens.width = 140; lens.height = 140;
  const stageNote = el("div", "gcp-stage-note");
  const zoomBar = el("div", "gcp-zoom");
  const zb = (text: string, data: string, on: () => void, title = ""): HTMLButtonElement => {
    const b = el("button", "tv-act", text); b.type = "button"; b.dataset.gcp = data; if (title) b.title = title;
    b.addEventListener("click", (e) => { e.stopPropagation(); on(); }); return b;
  };
  zoomBar.append(
    zb("−", "zoomOut", () => zoomBy(1 / 1.6), t("gcp.zoomOut")),
    zb("⤢", "zoomFit", () => { if (img) { view = fitView(img.naturalWidth, img.naturalHeight, cv.clientWidth, cv.clientHeight); paint(); } }, t("gcp.zoomFit")),
    zb("+", "zoomIn", () => zoomBy(1.6), t("gcp.zoomIn")),
    zb("1:1", "zoom1", () => { if (view) { view = zoomAt(view, 1 / view.k, [cv.clientWidth / 2, cv.clientHeight / 2]); paint(); } }, t("gcp.zoom1")),
  );
  stage.append(cv, lens, zoomBar, stageNote);
  s3.appendChild(stage);
  const hint = el("div", "gcp-note", t("gcp.photoHintNone"));
  s3.appendChild(hint);
  body.appendChild(s3);

  // ── 4 · the registration ──
  const s4 = el("section", "gcp-sect");
  s4.appendChild(el("h4", "", t("gcp.registration")));
  const fitRow = el("div", "gcp-row");
  const scaleLab = el("label", "gcp-check");
  const scaleIn = el("input"); scaleIn.type = "checkbox"; scaleIn.checked = init.scale; scaleIn.dataset.gcp = "scale";
  scaleIn.addEventListener("change", () => { H.seal(); H.push({ ...H.now, scale: scaleIn.checked }); draw(); });
  scaleLab.append(scaleIn, document.createTextNode(` ${t("gcp.scaleToo")}`));
  fitRow.appendChild(scaleLab);
  s4.appendChild(fitRow);
  const fitWords = el("div", "gcp-fit"); fitWords.dataset.gcp = "fitWords";
  s4.appendChild(fitWords);
  const engineRow = el("div", "gcp-row");
  const askBtn = el("button", "tv-act", t("gcp.askNode")); askBtn.type = "button"; askBtn.dataset.gcp = "askNode";
  const engineNote = el("div", "gcp-note"); engineNote.dataset.gcp = "engineWords";
  askBtn.addEventListener("click", async () => {
    askBtn.disabled = true;
    engineWords = await o.askNode(H.now);
    askBtn.disabled = false;
    draw();
  });
  engineRow.append(askBtn);
  s4.append(engineRow, engineNote);
  body.appendChild(s4);

  // ── foot ──
  const foot = el("div", "gcp-foot");
  const undoB = zb(t("gcp.undo"), "undo", () => { if (H.undo()) after(); });
  const redoB = zb(t("gcp.redo"), "redo", () => { if (H.redo()) after(); });
  const footNote = el("span", "gcp-note");
  const cancelB = zb(t("gcp.cancel"), "cancel", () => doClose());
  const saveB = zb(t("gcp.save"), "save", () => {
    if (o.save(H.now, lastFit)) { H.seal(); finish(); }
  });
  saveB.classList.add("pm-primary");
  foot.append(undoB, redoB, footNote, cancelB, saveB);
  root.appendChild(foot);

  // ── the gestures ──
  function after(): void { escArmed = false; draw(); }
  function loadSurvey(name: string, text: string): void {
    let read;
    try { read = gcpSetFromSurvey(text, "desk", { crs: crsIn.value.trim() || null }); }
    catch (e) { surveyWords.textContent = t("gcp.surveyNone", { name }); surveyWords.classList.add("warn"); return; }
    // the points already worked keep their observations and their place on the model
    const before = new Map(H.now.points.map((p) => [p.id, p]));
    const points = read.gcp_set.data.points.map((p) => ({ ...p, ...(before.get(p.id) ? { observations: before.get(p.id)!.observations,
      ...(before.get(p.id)!.local ? { local: before.get(p.id)!.local } : {}), ...(before.get(p.id)!.excluded ? { excluded: true } : {}) } : {}) }));
    H.seal();
    H.push({ ...H.now, points, chosen: points.map((p) => p.id), survey: { name, text, resourceId: null }, skipped: read.skipped });
    active = points[0]?.id ?? null;
    after();
  }
  function choose(id: string, on: boolean): void {
    H.seal();
    const chosen = on ? [...new Set([...H.now.chosen, id])] : H.now.chosen.filter((x) => x !== id);
    H.push({ ...H.now, chosen });
    if (!on && active === id) active = chosen[0] ?? null;
    after();
  }
  function exclude(id: string, ex: boolean): void { H.seal(); H.push({ ...H.now, points: setExcluded(H.now.points, id, ex) }); after(); }
  function observe(id: string, image: string, px: V2 | null, key: string | null = null): void {
    if (key == null) H.seal();
    H.push({ ...H.now, points: setObservation(H.now.points, id, image, px ? roundPixel(px) : null) }, key);
    escArmed = false;
    draw();
  }

  // ── the photograph ──
  function zoomBy(f: number): void {
    if (!view) return;
    view = zoomAt(view, f, [cv.clientWidth / 2, cv.clientHeight / 2], minK(), 32);
    paint();
  }
  const minK = (): number => (img ? fitView(img.naturalWidth, img.naturalHeight, cv.clientWidth, cv.clientHeight).k * 0.5 : 0);
  async function show(id: string): Promise<boolean> {
    photoId = id;
    img = null; view = null;
    stageNote.textContent = t("gcp.loading");
    drawStrip();
    paint();
    const r = await o.photoUrl(id);
    if (photoId !== id) return false;
    if ("why" in r) { stageNote.textContent = r.why; paint(); return false; }
    const im = new Image();
    im.decoding = "async";
    const loaded = await new Promise<boolean>((res) => { im.onload = () => res(true); im.onerror = () => res(false); im.src = r.url; });
    if (photoId !== id) return false;
    if (!loaded) { stageNote.textContent = t("gcp.photoBroken"); paint(); return false; }
    img = im;
    stageNote.textContent = "";
    sizeCanvas();
    view = fitView(im.naturalWidth, im.naturalHeight, cv.clientWidth, cv.clientHeight);
    paint();
    return true;
  }
  function sizeCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(10, cv.clientWidth), h = Math.max(10, cv.clientHeight);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  }
  function paint(): void {
    sizeCanvas();
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
    ctx.fillStyle = "#1d1f23"; ctx.fillRect(0, 0, cv.clientWidth, cv.clientHeight);
    if (!img || !view) return;
    ctx.imageSmoothingEnabled = view.k < 2;
    ctx.drawImage(img, view.x, view.y, img.naturalWidth * view.k, img.naturalHeight * view.k);
    for (const p of H.now.points) {
      if (!H.now.chosen.includes(p.id)) continue;
      const ob = p.observations.find((x) => x.image === photoName());
      if (!ob) continue;
      const [sx, sy] = toScreen(view, ob.pixel);
      const on = p.id === active;
      ctx.strokeStyle = on ? "#E8A33D" : "#5ad1ff"; ctx.lineWidth = on ? 2 : 1.4;
      ctx.setLineDash(p.excluded ? [3, 3] : []);
      ctx.beginPath(); ctx.arc(sx, sy, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx - 14, sy); ctx.lineTo(sx - 4, sy); ctx.moveTo(sx + 4, sy); ctx.lineTo(sx + 14, sy);
      ctx.moveTo(sx, sy - 14); ctx.lineTo(sx, sy - 4); ctx.moveTo(sx, sy + 4); ctx.lineTo(sx, sy + 14); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "600 12px system-ui, sans-serif"; ctx.fillStyle = on ? "#E8A33D" : "#5ad1ff";
      ctx.fillText(p.excluded ? `${p.id} · ${t("gcp.excludedShort")}` : p.id, sx + 11, sy - 11);
    }
  }
  const photoName = (): string => o.photos.find((p) => p.id === photoId)?.name ?? "";
  function paintLens(ip: V2, screen: V2, pointerType: string): void {
    if (!img || !view || !active) { lens.classList.add("hidden"); return; }
    const r = lensRect(ip, screen, { w: cv.clientWidth, h: cv.clientHeight }, view, 140, 4, pointerType);
    lens.style.left = `${r.left}px`; lens.style.top = `${r.top}px`;
    lens.classList.remove("hidden");
    const c = lens.getContext("2d");
    if (!c) return;
    c.imageSmoothingEnabled = false;
    c.fillStyle = "#1d1f23"; c.fillRect(0, 0, 140, 140);
    c.drawImage(img, r.src[0], r.src[1], r.src[2], r.src[3], 0, 0, 140, 140);
    c.strokeStyle = "#E8A33D"; c.lineWidth = 1;
    c.beginPath(); c.moveTo(70, 0); c.lineTo(70, 62); c.moveTo(70, 78); c.lineTo(70, 140); c.moveTo(0, 70); c.lineTo(62, 70); c.moveTo(78, 70); c.lineTo(140, 70); c.stroke();
    c.font = "600 11px system-ui, sans-serif"; c.fillStyle = "#E8A33D";
    c.fillText(`${active} · ${ip[0].toFixed(1)}, ${ip[1].toFixed(1)}`, 4, 134);
  }
  const local = (e: PointerEvent | WheelEvent): V2 => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pointers = new Map<number, V2>();
  let down: { at: V2; moved: boolean; type: string } | null = null;
  let pinch: { d: number; mid: V2 } | null = null;
  cv.addEventListener("pointerdown", (e) => {
    if (!img || !view) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
    pointers.set(e.pointerId, local(e));
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      down = null; lens.classList.add("hidden");
      return;
    }
    if (pointers.size > 2) return;
    down = { at: local(e), moved: false, type: e.pointerType };
    if (e.pointerType === "touch") { const tp = fingerTarget(local(e), "touch"); paintLens(toImage(view, tp), tp, "touch"); }
  });
  cv.addEventListener("pointermove", (e) => {
    if (!img || !view) return;
    const p = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]), mid: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      view = zoomAt({ ...view, x: view.x + mid[0] - pinch.mid[0], y: view.y + mid[1] - pinch.mid[1] }, d / (pinch.d || d), mid, minK(), 32);
      pinch = { d, mid };
      paint();
      return;
    }
    if (down && e.pointerType !== "touch") {
      const dx = p[0] - down.at[0], dy = p[1] - down.at[1];
      if (down.moved || Math.hypot(dx, dy) > 4) {
        down.moved = true;
        view = { ...view, x: view.x + dx, y: view.y + dy };
        down.at = p;
        lens.classList.add("hidden");
        paint();
        return;
      }
    }
    const tp = fingerTarget(p, e.pointerType);
    if (e.pointerType !== "touch" || down) paintLens(toImage(view, tp), tp, e.pointerType);
  });
  const up = (e: PointerEvent, cancel: boolean): void => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; down = null; return; }
    const d = down; down = null;
    if (e.pointerType === "touch") lens.classList.add("hidden");
    if (cancel || !d || d.moved || !img || !view) return;
    place(toImage(view, fingerTarget(local(e), e.pointerType)));
  };
  cv.addEventListener("pointerup", (e) => up(e, false));
  cv.addEventListener("pointercancel", (e) => up(e, true));
  cv.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") lens.classList.add("hidden"); });
  cv.addEventListener("wheel", (e) => {
    if (!view) return;
    e.preventDefault();
    view = zoomAt(view, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), local(e), minK(), 32);
    paint();
  }, { passive: false });
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  function place(ip: V2): boolean {
    if (!img || !photoId) return false;
    if (!active) { hint.textContent = t("gcp.chooseFirst"); return false; }
    if (ip[0] < 0 || ip[1] < 0 || ip[0] > img.naturalWidth || ip[1] > img.naturalHeight) return false;
    observe(active, photoName(), ip);
    return true;
  }

  // ── the keys: the arrows a pixel at a time, ⌘Z the desk's own ──
  function onKey(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName ?? "";
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) && e.key !== "Escape") return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.stopPropagation(); if (e.shiftKey ? H.redo() : H.undo()) after(); return; }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); escape(); return; }
    const dir: Record<string, V2> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (dir[e.key] && active && img && photoId) {
      const ob = H.now.points.find((p) => p.id === active)?.observations.find((x) => x.image === photoName());
      if (!ob) return;
      e.preventDefault(); e.stopPropagation();
      const step = e.shiftKey ? 10 : 1;
      observe(active, photoName(), nudge(ob.pixel, dir[e.key][0] * step, dir[e.key][1] * step, img.naturalWidth, img.naturalHeight), `nudge:${active}:${photoId}`);
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && active && photoId) {
      if (!H.now.points.find((p) => p.id === active)?.observations.some((x) => x.image === photoName())) return;
      e.preventDefault(); e.stopPropagation();
      observe(active, photoName(), null);
    }
  }
  root.addEventListener("keydown", onKey);
  function escape(): void {
    if (picking) { picking = null; o.cancelPick(); draw(); return; }
    if (H.gestures && !escArmed) { escArmed = true; footNote.textContent = t("gcp.escAgain", { n: H.gestures }); return; }
    finish();
  }
  function doClose(): void {
    if (H.gestures && !escArmed) { escArmed = true; footNote.textContent = t("gcp.escAgain", { n: H.gestures }); return; }
    finish();
  }
  function finish(): void {
    if (picking) { picking = null; o.cancelPick(); }
    root.remove();
    window.removeEventListener("resize", onResize);
    o.closed();
  }
  const onResize = (): void => { if (img && view) paint(); };
  window.addEventListener("resize", onResize);

  // ── drawing the desk ──
  function drawState(): void {
    stateLine.textContent = "";
    const s = o.state;
    for (const c of PLACEMENT_COMPONENTS) {
      const origin = s?.origins[c] ?? null;
      const sensor = s?.sensors[c];
      const words = componentChip(t, c, origin, sensor);
      const chip = el("span", "gcp-chip gcp-" + (origin ?? "none"), words);
      chip.dataset.comp = c; chip.dataset.origin = origin ?? "none";
      stateLine.appendChild(chip);
    }
    stateLine.appendChild(el("span", `gcp-placed${s?.placed || o.local ? " on" : ""}`, s?.placed ? t("gcp.placed") : o.local ? `${t("gcp.placed")} ${t("pm.admLocal")}` : t("gcp.notPlaced")));
  }
  function drawStrip(): void {
    strip.textContent = "";
    if (!o.photos.length) { strip.appendChild(el("span", "gcp-note", t("gcp.noPhotos"))); return; }
    for (const ph of o.photos) {
      const b = el("button", `tv-act gcp-ph${ph.id === photoId ? " on" : ""}`, ph.name);
      b.type = "button"; b.dataset.photo = ph.id;
      const n = H.now.points.filter((p) => H.now.chosen.includes(p.id) && p.observations.some((x) => x.image === ph.name)).length;
      if (n) b.appendChild(el("span", "gcp-badge", String(n)));
      b.addEventListener("click", () => { void show(ph.id); });
      strip.appendChild(b);
    }
  }
  function drawTable(): void {
    table.textContent = "";
    const s = H.now;
    if (!s.points.length) { const r = table.insertRow(); const c = r.insertCell(); c.textContent = t("gcp.noSurvey"); return; }
    const hr = table.createTHead().insertRow();
    for (const h of ["gcp.colGcp", "gcp.colId", "gcp.colXyz", "gcp.colModel", "gcp.colPhotos", "gcp.colFit", "gcp.colResidual"]) hr.appendChild(el("th", "", t(h)));
    const body = table.createTBody();
    const fit = lastFit?.ok ? lastFit.fit : null;
    const doubt = fit ? suspects(s.points.filter((p) => s.chosen.includes(p.id)), { scale: s.scale }) : {};
    for (const p of s.points) {
      const r = body.insertRow();
      r.dataset.point = p.id;
      const isChosen = s.chosen.includes(p.id);
      if (p.id === active) r.classList.add("on");
      if (!isChosen) r.classList.add("off");
      const c0 = r.insertCell(); const ch = el("input"); ch.type = "checkbox"; ch.checked = isChosen; ch.dataset.gcp = "chosen";
      ch.addEventListener("change", () => choose(p.id, ch.checked)); c0.appendChild(ch);
      r.insertCell().textContent = p.id;
      r.insertCell().textContent = p.world.map((x) => fixed(x, 3)).join(" ");
      const c3 = r.insertCell();
      if (isChosen) {
        const pk = el("button", "tv-act gcp-pick", picking === p.id ? t("gcp.picking") : p.local ? `✓ ${t("gcp.again")}` : t("gcp.pick"));
        pk.type = "button"; pk.dataset.gcp = "pick";
        if (picking === p.id) pk.classList.add("on");
        pk.addEventListener("click", (e) => {
          e.stopPropagation();
          if (picking === p.id) { picking = null; o.cancelPick(); draw(); return; }
          const why = o.modelPickable();
          if (why) { hint.textContent = why; return; }
          picking = p.id; active = p.id; o.pickModel(p.id); draw();
        });
        c3.appendChild(pk);
      }
      const n = p.observations.length;
      r.insertCell().textContent = n ? String(n) : "—";
      const c5 = r.insertCell();
      // MICRO-PT140 p.7c · a point seen only on the photographs too: the engine reads it, or not
      if (isChosen && (p.local || p.observations.length || p.excluded)) {
        const ex = el("input"); ex.type = "checkbox"; ex.checked = !p.excluded; ex.dataset.gcp = "inFit"; ex.title = t("gcp.inFitTitle");
        ex.addEventListener("change", () => exclude(p.id, !ex.checked)); c5.appendChild(ex);
      }
      const c6 = r.insertCell();
      const res = fit?.residuals[p.id];
      c6.textContent = res != null ? residualWords(res) : "";
      if (doubt[p.id] != null) { c6.classList.add("warn"); c6.title = t("gcp.doubt", { d: residualWords(doubt[p.id]) }); }
      if (p.excluded) { c6.classList.add("excluded"); r.classList.add("excluded"); if (res == null) c6.textContent = t("gcp.excludedShort"); }
      r.addEventListener("click", (e) => { if ((e.target as HTMLElement).tagName === "INPUT") return; active = p.id; draw(); });
    }
  }
  function drawFit(): void {
    const s = H.now;
    const chosen = s.points.filter((p) => s.chosen.includes(p.id));
    lastFit = chosen.some((p) => p.local) ? fitDesk(chosen, { scale: s.scale }) : null;
    fitWords.textContent = "";
    fitWords.classList.remove("warn");
    if (!lastFit) { fitWords.textContent = t("gcp.fitNone"); }
    else if (!lastFit.ok) {
      fitWords.classList.add("warn");
      fitWords.textContent = lastFit.why === "few" ? t("gcp.fitFew", { n: lastFit.n }) : lastFit.why === "line" ? t("gcp.fitLine") : lastFit.message;
    } else {
      const f = lastFit.fit;
      fitWords.appendChild(el("div", "gcp-total", t("gcp.fitTotal", { rms: residualWords(f.rms), mean: residualWords(f.mean), max: residualWords(f.max), n: f.n,
        unit: normaliseCrs(s.crs) ?? t("gcp.localGrid") })));
      fitWords.appendChild(el("div", "gcp-note", f.scaled ? t("gcp.fitScaled", { s: f.scale.toFixed(5) }) : t("gcp.fitNoScale")));
      if (f.excluded.length) fitWords.appendChild(el("div", "gcp-note", t("gcp.fitExcluded", { ids: f.excluded.join(", ") })));
      for (const w of f.warnings) fitWords.appendChild(el("div", "gcp-note warn", /three points/.test(w) ? t("gcp.warnThree") : /scale is/.test(w) ? t("gcp.warnScale", { s: f.scale.toFixed(4) }) : w));
    }
    const seen = seenOnPhotos(chosen).length;
    const verdict = o.nodeVerdict(s);
    askBtn.disabled = !!verdict;
    engineNote.textContent = engineWords || verdict || t("gcp.nodeReady", { n: seen });
  }
  function drawSurvey(): void {
    const s = H.now;
    surveyWords.classList.remove("warn");
    surveyWords.textContent = s.survey
      ? t("gcp.surveyRead", { name: s.survey.name, n: s.points.length, k: s.skipped.length }) + (s.skipped.length ? ` — ${s.skipped.slice(0, 3).map((x) => t("gcp.skippedLine", { line: x.line, why: x.why })).join("; ")}` : "")
      : s.points.length ? t("gcp.surveyFromGraph", { n: s.points.length }) : t("gcp.surveyAsk");
    if (crsIn.value.trim() !== s.crs) crsIn.value = s.crs;
    scaleIn.checked = s.scale;
  }
  function draw(): void {
    drawState(); drawSurvey(); drawFit(); drawTable(); drawStrip();
    undoB.disabled = !H.canUndo; redoB.disabled = !H.canRedo;
    footNote.textContent = escArmed ? t("gcp.escAgain", { n: H.gestures }) : H.gestures ? t("gcp.unsaved", { n: H.gestures }) : t("gcp.nothingYet");
    if (picking) hint.textContent = t("gcp.pickHint", { id: picking });
    else if (active) hint.textContent = t("gcp.photoHint", { id: active });
    else hint.textContent = t("gcp.photoHintNone");
    paint();
  }

  document.body.appendChild(root);
  draw();
  if (o.photos.length) void show(o.photos[0].id);
  root.focus({ preventScroll: true });

  return {
    el: root,
    state: () => H.now,
    fit: () => lastFit,
    setLocal: (pointId, l) => {
      H.seal();
      H.push({ ...H.now, points: setLocal(H.now.points, pointId, l) });
      if (picking === pointId) picking = null;
      after();
    },
    picking: () => picking,
    undo: () => { const r = H.undo(); if (r) after(); return r; },
    redo: () => { const r = H.redo(); if (r) after(); return r; },
    gestures: () => H.gestures,
    close: () => finish(),
    test: {
      photo: () => photoId,
      show,
      view: () => view,
      clickImage: (ip) => place(ip),
      key: (k, shift = false) => onKey(new KeyboardEvent("keydown", { key: k, shiftKey: shift, bubbles: true })),
      loadSurvey,
      select: (id) => { active = id; draw(); },
      canvas: () => cv,
    },
  };
}
