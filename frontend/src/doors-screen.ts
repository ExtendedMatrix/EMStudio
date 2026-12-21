/**
 * MICRO-PT86 (E.D., 20 Dec 2026) · THE TWO SCREENS OF THE START:
 *
 *  1. «WHAT DO YOU WANT TO DO?» (P1–P5): the seven doors (verbs in the first
 *     person), the other communities' row (the profiles installed from
 *     em-profiles, «+ profile…» towards the curated repository, a placeholder
 *     said as such), on the right the recent studies (a click skips the
 *     doors), under them, discreet, the training path of a door when
 *     em-academy has one; «Open a path…» (a `.empath.json`) and the preference
 *     «always open the last study».
 *  2. «WHAT DO YOU HAVE ALREADY?» (H1–H5): one screen, optional («Skip» /
 *     «Start»), the materials of the vocabulary with their action under each,
 *     the ones of a community greyed with «needs the profile X» (lit when the
 *     profile is there), on the right, live, «the first gesture will be…» and
 *     the step after, computed from door + materials. Arriving with a path
 *     file, the ticks are already set and one line says where they come from.
 *
 * Pure DOM from data (`em-path.ts`) and callbacks: main.ts opens them, binds the
 * gestures, writes the study's header. The words are `doors.*` / `have.*` of
 * i18n.ts (EN + IT).
 */
import {
  DOORS, MATERIALS, PROFILE_MATERIALS, firstGesture, materialOn,
  type DoorId, type MaterialId,
} from "./em-path";

type T = (key: string, vars?: Record<string, string | number>) => string;

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function btn(cls: string, text: string, data: Record<string, string> = {}): HTMLButtonElement {
  const b = el("button", cls, text) as HTMLButtonElement;
  b.type = "button";
  for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
  return b;
}

export interface RecentStudy {
  name: string;
  /** the door it was born from, when known */
  door: DoorId | null;
  /** «yesterday», «19 Dec» — said by the caller */
  when: string;
  /** a recent that cannot be reopened (a browser drop) is shown grey */
  reopenable: boolean;
  open(): void;
}
export interface ProfileChip { id: string; name: string }

export interface DoorsInput {
  t: T;
  recents: RecentStudy[];
  profiles: ProfileChip[];
  /** «always open the last study» */
  openLast: boolean;
  door(id: DoorId): void;
  profile(p: ProfileChip): void;
  /** «+ profile…»: the curated repository (a placeholder today) */
  moreProfiles(): void;
  /** «Open a path…»: a `.empath.json` */
  openPath(): void;
  /** the training path of a door (em-academy) */
  training(door: DoorId, path: string): void;
  /** MICRO-PT92 T1 · «Training paths»: the two-column window (in the app · em-academy) */
  trainingPaths?(): void;
  setOpenLast(on: boolean): void;
  close(): void;
}

/** «What do you want to do?» */
export function renderDoors(root: HTMLElement, a: DoorsInput): HTMLElement {
  root.textContent = "";
  const box = el("div", "doors");
  box.dataset.doors = "1";
  const main = el("div", "doors-main");
  const head = el("div", "doors-head");
  head.appendChild(el("h1", "doors-title", a.t("doors.title")));
  const x = btn("doors-x", "×", { doorsClose: "1" });
  x.title = a.t("doors.close");
  x.setAttribute("aria-label", a.t("doors.close"));
  x.addEventListener("click", () => a.close());
  head.appendChild(x);
  main.appendChild(head);

  const grid = el("div", "doors-grid");
  for (const d of DOORS) {
    const c = btn(`door-card${d.id === "inspect" ? " door-quiet" : ""}`, "", { door: d.id });
    c.appendChild(el("span", "door-name", a.t(`doors.${d.id}`)));
    c.appendChild(el("span", "door-hint", a.t(`doors.hint.${d.id}`)));
    if (d.id !== "inspect") c.appendChild(el("span", "door-go", `→ ${a.t(`doors.gesture.${d.id}`)}`));
    c.addEventListener("click", () => a.door(d.id));
    grid.appendChild(c);
  }
  main.appendChild(grid);

  // P4 · the other communities: the profiles installed (em-profiles)
  const other = el("div", "doors-other");
  other.dataset.doorsProfiles = String(a.profiles.length);
  other.appendChild(el("div", "doors-k", a.t("doors.other")));
  const chips = el("div", "doors-chips");
  if (!a.profiles.length) chips.appendChild(el("span", "doors-none", a.t("doors.otherNone")));
  for (const p of a.profiles) {
    const c = btn("doors-chip", p.name, { doorsProfile: p.id });
    c.addEventListener("click", () => a.profile(p));
    chips.appendChild(c);
  }
  const more = btn("doors-chip doors-chip-more", a.t("doors.moreProfiles"), { doorsMore: "1" });
  more.title = a.t("doors.moreProfilesTitle");
  more.addEventListener("click", () => a.moreProfiles());
  chips.appendChild(more);
  other.appendChild(chips);
  main.appendChild(other);

  const foot = el("div", "doors-foot");
  const op = btn("insp-btn", a.t("doors.openPath"), { doorsOpenPath: "1" });
  op.title = a.t("doors.openPathTitle");
  op.addEventListener("click", () => a.openPath());
  foot.appendChild(op);
  const lab = el("label", "doors-last");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = a.openLast;
  cb.dataset.doorsOpenLast = "1";
  cb.addEventListener("change", () => a.setOpenLast(cb.checked));
  lab.append(cb, document.createTextNode(` ${a.t("doors.openLast")}`));
  foot.appendChild(lab);
  main.appendChild(foot);
  box.appendChild(main);

  // P1 · the recents on the right: a click skips the doors
  const side = el("aside", "doors-side");
  side.appendChild(el("div", "doors-k", a.t("doors.recents")));
  const list = el("div", "doors-recents");
  if (!a.recents.length) list.appendChild(el("div", "doors-none", a.t("doors.recentsNone")));
  a.recents.forEach((r, i) => {
    const row = btn(`doors-recent${r.reopenable ? "" : " off"}`, "", { doorsRecent: String(i) });
    row.disabled = !r.reopenable;
    row.appendChild(el("span", "doors-recent-name", r.name));
    row.appendChild(el("span", "doors-recent-meta", [r.door ? a.t(`doors.${r.door}`) : "", r.when].filter(Boolean).join(" · ")));
    if (!r.reopenable) row.title = a.t("doors.recentNotReopenable");
    row.addEventListener("click", () => { if (r.reopenable) r.open(); });
    list.appendChild(row);
  });
  side.appendChild(list);
  // P5 · the training path of a door, when em-academy has one (else nothing)
  const tr = DOORS.filter((d) => d.training);
  if (tr.length || a.trainingPaths) {
    const t = el("div", "doors-training");
    // MICRO-PT92 T1 · the paths, all of them: those in the app and em-academy's catalogue
    if (a.trainingPaths) {
      const all = btn("doors-training-link doors-training-all", a.t("pt92.trw.doors"), { doorsTrainingAll: "1" });
      all.title = a.t("pt92.trw.doorsTitle");
      all.addEventListener("click", () => a.trainingPaths!());
      t.appendChild(all);
    }
    for (const d of tr) {
      const l = btn("doors-training-link", a.t("doors.training", { door: a.t(`doors.${d.id}`) }), { doorsTraining: d.id });
      l.title = a.t("doors.trainingTitle", { path: d.training! });
      l.addEventListener("click", () => a.training(d.id, d.training!));
      t.appendChild(l);
    }
    side.appendChild(t);
  }
  box.appendChild(side);
  root.appendChild(box);
  return box;
}

export interface HaveInput {
  t: T;
  door: DoorId;
  /** the ticks, as they start */
  have: MaterialId[];
  /** the installed profiles' ids (em-profiles) and their names */
  profiles: ReadonlySet<string>;
  profileName(id: string): string;
  /** a path file's origin («extendedmatrix.org/find-your-path»), when it came from one */
  from: string | null;
  /** materials of the file this build does not know (said, not kept) */
  dropped?: string[];
  skip(): void;
  start(have: MaterialId[]): void;
  back(): void;
}

/** «What do you have already?» — returns the root; `data-have-first` carries
 *  the gesture computed live (the probes read it). */
export function renderHave(root: HTMLElement, a: HaveInput): HTMLElement {
  root.textContent = "";
  const ticked = new Set<MaterialId>(a.have);
  const box = el("div", "doors have");
  box.dataset.have = a.door;
  const main = el("div", "doors-main");
  const head = el("div", "doors-head");
  const back = btn("doors-back", "←", { haveBack: "1" });
  back.title = a.t("have.back");
  back.addEventListener("click", () => a.back());
  head.appendChild(back);
  head.appendChild(el("h1", "doors-title", a.t("have.title")));
  head.appendChild(el("span", "have-door", a.t(`doors.${a.door}`)));
  main.appendChild(head);
  if (a.from) {
    const f = el("div", "have-from", a.t("have.fromPath", { from: a.from }));
    f.dataset.haveFrom = a.from;
    main.appendChild(f);
  }
  if (a.dropped?.length) {
    const f = el("div", "have-from have-dropped", a.t("have.dropped", { list: a.dropped.join(", ") }));
    main.appendChild(f);
  }
  const side = el("aside", "doors-side have-side");
  const refresh = (): void => {
    const g = firstGesture(a.door, [...ticked], a.profiles);
    box.dataset.haveFirst = g.now;
    box.dataset.haveMaterial = g.material ?? "";
    side.textContent = "";
    side.appendChild(el("div", "doors-k", a.t("have.first")));
    const card = el("div", "have-first");
    card.dataset.haveFirst = g.now;
    card.appendChild(el("div", "have-first-now", a.t(g.nowKey)));
    if (g.next) card.appendChild(el("div", "have-first-next", a.t(g.next.key)));
    side.appendChild(card);
    if (g.thenKey) {
      side.appendChild(el("div", "doors-k", a.t("have.then")));
      side.appendChild(el("div", "have-then", a.t(g.thenKey)));
    }
    for (const c of main.querySelectorAll<HTMLElement>("[data-material]")) {
      const on = ticked.has(c.dataset.material as MaterialId);
      c.classList.toggle("on", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    }
  };
  const card = (m: (typeof MATERIALS)[number], grid: HTMLElement): void => {
    const on = materialOn(m, a.profiles);
    const c = btn(`have-card${on ? "" : " off"}`, "", { material: m.id });
    c.appendChild(el("span", "door-name", a.t(`have.${m.id}`)));
    c.appendChild(el("span", "door-hint", a.t(`have.hint.${m.id}`)));
    c.appendChild(el("span", "door-go", on ? `→ ${a.t(`have.action.${m.id}`)}`
      : a.t("have.needsProfile", { profile: a.profileName(m.profile!) })));
    if (!on) { c.disabled = true; c.setAttribute("aria-disabled", "true"); }
    c.addEventListener("click", () => {
      if (!on) return;
      if (ticked.has(m.id)) ticked.delete(m.id); else ticked.add(m.id);
      refresh();
    });
    grid.appendChild(c);
  };
  main.appendChild(el("div", "doors-k", a.t("have.materials")));
  const grid = el("div", "doors-grid have-grid");
  for (const m of MATERIALS) card(m, grid);
  main.appendChild(grid);
  main.appendChild(el("div", "doors-k", a.t("have.withProfile")));
  const pgrid = el("div", "doors-grid have-grid");
  for (const m of PROFILE_MATERIALS) card(m, pgrid);
  main.appendChild(pgrid);
  const foot = el("div", "doors-foot have-foot");
  const skip = btn("insp-btn", a.t("have.skip"), { haveSkip: "1" });
  skip.addEventListener("click", () => a.skip());
  const go = btn("insp-btn insp-btn-primary", a.t("have.start"), { haveStart: "1" });
  go.addEventListener("click", () => a.start(MATERIALS.concat(PROFILE_MATERIALS).map((m) => m.id).filter((id) => ticked.has(id))));
  foot.append(skip, go);
  main.appendChild(foot);
  box.append(main, side);
  root.appendChild(box);
  refresh();
  return box;
}
