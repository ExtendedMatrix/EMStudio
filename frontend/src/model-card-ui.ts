/**
 * MICRO «l'import di un modello chiede la sua carta d'identità» · the FORM of
 * the identity card, one for the ingress (the lot, or one file of it) and for
 * the Inspector's correction. It draws s3Dgraphy's fields (`model-card.ts`
 * FIELDS) and asks nothing of its own: where each value comes from and where a
 * typed value goes is the caller's (`CardFormModel`).
 *
 * Every field says its source: read from the file · declared · to be asked ·
 * different in each file of the lot. The four components of the placement are
 * a choice each: measured by a sensor (a prior, the sensors of
 * RegistrationTransformNode.PRIOR_SENSORS), arbitrary, «I don't know». Never
 * `control`: the control points are a registration (the frame «by points», the
 * desk), not a declaration.
 */
import { measuredWord, originWord } from "./component-words";
import { METHODS, COMPONENTS, PRIOR_SENSORS, type Device, type Person, type Said, type Software } from "./model-card";
import { SENSOR_COMPONENTS } from "./space-admission";
import type { Component } from "./in-force";
import { PLACE_CHOICES, SENSORS_FOR, device, person, placeChoiceOf, saidOf, software, type PlaceChoice } from "./ingress-card";

export interface FieldState { value: unknown; source: string; varies?: boolean }
export interface CardFormModel {
  get(field: string): FieldState;
  set(field: string, value: unknown): void;
  /** the typed value taken back (the file's again); absent: no such gesture */
  reset?(field: string): void;
  units(): Array<{ id: string; name: string }>;
  /** the method is the provenance's (the ingress): said, not chosen here */
  methodFrom?: string | null;
  /** the file's format (glb, ply, obj…), when known: a glb's unit is metres by norm */
  format?(): string | null;
  /** why the placement cannot be declared here (placed by points, in the Space) */
  placementLocked?: string | null;
  changed(): void;
  t(key: string, vars?: Record<string, string>): string;
}

/** the units a file's coordinates are offered in (the unit is text in s3Dgraphy: another stays as it is) */
const UNITS = ["m", "cm", "mm"];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

function input(value: string, field: string, placeholder: string, onChange: (v: string) => void): HTMLInputElement {
  const i = el("input");
  i.type = "text";
  i.value = value;
  i.placeholder = placeholder;
  i.dataset.card = field;
  i.onchange = () => onChange(i.value);
  return i;
}

/** the label of a component's choice */
export function placeWords(t: CardFormModel["t"], ch: PlaceChoice | "control" | "prior", comp = ""): string {
  // MICRO-PT133 p.7 · agreeing with the component («Orientamento — arbitrario»)
  if (ch === "unknown") return t("mc.place.unknown");
  if (ch === "arbitrary" || ch === "control" || ch === "prior") return originWord(t, ch, comp);
  return measuredWord(t, ch.slice(6), comp);
}

/** the form, drawn into `host` (redrawn by the caller after `changed`) */
export function drawCardForm(host: HTMLElement, m: CardFormModel): void {
  const t = m.t;
  const box = el("div", "mc-form");
  host.appendChild(box);

  const row = (field: string, label: string, ...controls: HTMLElement[]): HTMLElement => {
    const st = m.get(field);
    const r = el("div", "mc-row");
    r.dataset.cardField = field;
    r.dataset.source = st.varies ? "varies" : st.source;
    r.appendChild(el("span", "mc-label", label));
    const c = el("span", "mc-controls");
    c.append(...controls);
    r.appendChild(c);
    const badge = el("span", `mc-src mc-src-${st.varies ? "varies" : st.source}`, st.varies ? t("mc.src.varies") : t(`mc.src.${st.source}`));
    r.appendChild(badge);
    if (m.reset && st.source === "declared") {
      const back = el("button", "mc-reset", "↺");
      back.type = "button";
      back.title = t("mc.reset");
      back.dataset.cardReset = field;
      back.onclick = () => { m.reset!(field); m.changed(); };
      r.appendChild(back);
    }
    box.appendChild(r);
    return r;
  };

  // who made it
  const who = (m.get("made_by").value ?? {}) as Person;
  let wn = who.name ?? "", wo = who.orcid ?? "";
  const setWho = (): void => { m.set("made_by", person(wn, wo)); m.changed(); };
  row("made_by", t("mc.madeBy"),
    input(wn, "made_by.name", t("mc.ph.name"), (v) => { wn = v; setWho(); }),
    input(wo, "made_by.orcid", "0000-0000-0000-0000", (v) => { wo = v; setWho(); }));

  // when
  const date = input(String(m.get("date").value ?? ""), "date", t("mc.ph.date"), (v) => { m.set("date", v.trim() || null); m.changed(); });
  row("date", t("mc.date"), date);

  // how: the method
  if (m.methodFrom) {
    row("method", t("mc.method"), el("span", "mc-said", `${t(`mc.method.${String(m.get("method").value ?? "")}`)} · ${m.methodFrom}`));
  } else {
    const sl = el("select");
    sl.dataset.card = "method";
    const none = el("option", "", t("mc.place.unknown")); none.value = ""; sl.appendChild(none);
    for (const x of METHODS) { const o = el("option", "", t(`mc.method.${x}`)); o.value = x; sl.appendChild(o); }
    sl.value = String(m.get("method").value ?? "");
    sl.onchange = () => { m.set("method", sl.value || null); m.changed(); };
    row("method", t("mc.method"), sl);
  }

  // with what: the device, the capture app, the processing software
  const dv = (m.get("device").value ?? {}) as Device;
  let dmk = dv.make ?? "", dmd = dv.model ?? "", dsn = dv.serial ?? "";
  const setDev = (): void => { m.set("device", device(dmk, dmd, dsn)); m.changed(); };
  row("device", t("mc.device"),
    input(dmk, "device.make", t("mc.ph.make"), (v) => { dmk = v; setDev(); }),
    input(dmd, "device.model", t("mc.ph.model"), (v) => { dmd = v; setDev(); }),
    input(dsn, "device.serial", t("mc.ph.serial"), (v) => { dsn = v; setDev(); }));
  for (const f of ["app", "software"] as const) {
    const sw = (m.get(f).value ?? {}) as Software;
    let n = sw.name ?? "", v = sw.version ?? "";
    const setSw = (): void => { m.set(f, software(n, v)); m.changed(); };
    row(f, t(`mc.${f}`),
      input(n, `${f}.name`, t(`mc.ph.${f}`), (x) => { n = x; setSw(); }),
      input(v, `${f}.version`, t("mc.ph.version"), (x) => { v = x; setSw(); }));
  }

  // MICRO-PT133 p.6 · the unit of the file: said when the file says it (a glb is
  // in metres by norm, glTF 2.0 §3.4; a usdz's metersPerUnit), asked when it
  // does not (obj, ply, stl…)
  const uv = m.get("unit");
  if (uv.source === "file" && uv.value && !uv.varies) {
    const said = el("span", "mc-said", String(uv.value));
    if (m.format?.() === "glb") said.title = t("mc.unit.gltf");
    row("unit", t("mc.field.unit"), said);
  } else {
    const us = el("select");
    us.dataset.card = "unit";
    const offered = ["", ...UNITS];
    const cur = uv.varies ? "" : String(uv.value ?? "");
    if (cur && !offered.includes(cur)) offered.push(cur);
    for (const x of offered) {
      const o = el("option", "", x ? (UNITS.includes(x) ? t(`mc.unit.${x}`) : x) : t("mc.place.unknown"));
      o.value = x;
      us.appendChild(o);
    }
    us.value = cur;
    us.onchange = () => { m.set("unit", us.value || null); m.changed(); };
    row("unit", t("mc.field.unit"), us);
  }

  // what it represents
  const units = m.units();
  const nameOf = new Map(units.map((u) => [u.id, u.name]));
  const chosen = ((m.get("represents").value ?? []) as string[]).slice();
  const chips = el("span", "mc-units");
  for (const id of chosen) {
    const c = el("span", "mc-unit", nameOf.get(id) ?? id);
    c.dataset.unit = id;
    const x = el("button", "mc-unit-x", "×");
    x.type = "button";
    x.title = t("mc.unitRemove");
    x.onclick = () => { m.set("represents", chosen.filter((u) => u !== id)); m.changed(); };
    c.appendChild(x);
    chips.appendChild(c);
  }
  const pick = el("input");
  pick.type = "text";
  pick.dataset.card = "represents";
  pick.placeholder = t("mc.ph.units");
  const listId = `mc-units-${Math.random().toString(36).slice(2, 8)}`;
  pick.setAttribute("list", listId);
  const dl = el("datalist");
  dl.id = listId;
  for (const u of units) if (!chosen.includes(u.id)) { const o = el("option"); o.value = u.name; dl.appendChild(o); }
  pick.onchange = () => {
    const v = pick.value.trim();
    const u = units.find((x) => x.name === v) ?? units.find((x) => x.id === v) ?? units.find((x) => x.name.toLowerCase() === v.toLowerCase());
    if (u && !chosen.includes(u.id)) { m.set("represents", [...chosen, u.id]); m.changed(); }
    else pick.value = "";
  };
  row("represents", t("mc.represents"), chips, pick, dl);

  // the four components
  box.appendChild(el("div", "mc-sub", t("mc.placement")));
  if (m.placementLocked) box.appendChild(el("p", "mc-note", m.placementLocked));
  for (const c of COMPONENTS) {
    const f = `placement.${c}`;
    const cur = placeChoiceOf(m.get(f).value as Said | null);
    const sl = el("select");
    sl.dataset.card = f;
    const offered: Array<PlaceChoice | "control" | "prior"> = [...PLACE_CHOICES];
    if (!offered.includes(cur)) offered.push(cur);
    const good = new Set(SENSORS_FOR[c] ?? PRIOR_SENSORS);
    // MICRO-PT137 p.3 · a sensor that measures ONE component is offered there only (s3Dgraphy signals it elsewhere)
    for (let i = offered.length; i--;) {
      const only = offered[i].startsWith("prior:") ? SENSOR_COMPONENTS[offered[i].slice(6)] : undefined;
      if (only && !only.includes(c as Component) && offered[i] !== cur) offered.splice(i, 1);
    }
    // the sensors that fit the component first, the others after
    offered.sort((a, b) => rank(a, good) - rank(b, good));
    for (const ch of offered) {
      const o = el("option", "", placeWords(t, ch, c));
      o.value = ch;
      if (ch === "control" || ch === "prior") o.disabled = true;
      sl.appendChild(o);
    }
    sl.value = cur;
    sl.disabled = !!m.placementLocked;
    sl.onchange = () => { m.set(f, saidOf(sl.value as PlaceChoice)); m.changed(); };
    row(f, t(`gcp.comp.${c}`), sl);
  }
}

function rank(ch: string, good: Set<string>): number {
  if (ch === "unknown") return 0;
  if (ch === "arbitrary") return 1;
  if (ch.startsWith("prior:")) return good.has(ch.slice(6)) ? 2 : 3;
  return 4;
}
