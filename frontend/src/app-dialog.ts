/**
 * The app's OWN question — one dialog for every «are you sure?», «what name?»
 * and «this went wrong» (MICRO contenuti-workspace-elimina-grafo, 26 Oct 2026).
 *
 * Why it exists: the desktop is a WKWebView (Tauri), and there `window.prompt`
 * opens nothing and returns `null` — the workspace bar's «+» asked a name with
 * it, got `null`, and did nothing, silently (E.D.: «il + non funziona»). The
 * same family as the detached window of dev.71 (`window.open`). `confirm` and
 * `alert` fare no better there (measured in the report), so EVERY native dialog
 * of the frontend passes through here, and `scripts/check-no-native-dialogs.mjs`
 * keeps it that way.
 *
 * One component, three uses: {@link askText} (a field), {@link askConfirm} (yes /
 * no) and {@link tell} (OK alone); {@link openDialog} is the general form, with a
 * body of one's own (the report of «Delete the graph…»). Asynchronous: a caller
 * awaits the answer. From the keyboard: the field (or OK) has the focus, Enter
 * is OK, Escape is Cancel, Tab stays inside, and the focus goes back where it
 * was. A dialog is `role="dialog"` + `aria-modal`, its title labels it.
 *
 * For a test: every dialog carries `data-app-dialog` (its kind) and its buttons
 * `data-dialog-ok` / `data-dialog-cancel`; `window.__EM_DIALOGS__` lists the
 * questions asked (message, kind, answer), the trace a bench reads instead of
 * Playwright's `page.on("dialog")`, which no longer fires.
 */
import { t } from "./i18n";
import { floating, setDiscardAsker } from "./floating";

export interface DialogOptions {
  /** the head of the card; default: the app's name for a question */
  title?: string;
  /** the question, in words (newlines kept) */
  message?: string;
  /** a body of the caller's own, under the message */
  body?: HTMLElement;
  /** a text field, with its proposal */
  input?: { value?: string; placeholder?: string; label?: string };
  /** the label of OK (default «OK»). MICRO-PT133 p.2 · `null` = no OK: the
   *  `choices` are the answers, all equal (none drawn as the main one, none
   *  taken by Enter), and Cancel — required then — is the secondary way out */
  ok?: string | null;
  /** the label of Cancel; `null` = no Cancel (a notice) */
  cancel?: string | null;
  /** OK takes something away: drawn as a danger, and the focus starts on Cancel */
  danger?: boolean;
  /** `data-app-dialog` — what a test looks for */
  kind?: string;
  /** refuse OK while this says why (the field's value given). MICRO-COR04 E4 ·
   *  `{ message, at }`: the reason belongs to a field of the caller's own body —
   *  that field is marked and the message written beside it, the dialog open */
  validate?: (value: string) => string | { message: string; at: HTMLElement } | null;
  /** MICRO-GIA-FATTI · more answers than yes / no: each a button between
   *  Cancel and OK (`data-dialog-choice`), answering `ok` with its key; OK
   *  stays the default (Enter), its `choice` undefined */
  choices?: { key: string; label: string; title?: string }[];
}

export interface DialogAnswer {
  ok: boolean;
  /** the field's value (trimmed only by the caller), "" without a field */
  value: string;
  /** the key of one of `choices`, when that button answered */
  choice?: string;
}

interface Trace { kind: string; message: string; ok: boolean; value: string; choice?: string }

function trace(): Trace[] {
  const w = window as unknown as { __EM_DIALOGS__?: Trace[] };
  return (w.__EM_DIALOGS__ ??= []);
}

const FOCUSABLE = "button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex='-1'])";

// ── MICRO-SEG02 p.1 · a dialog a SCRIPT answers ────────────────────────────
// `em.app.commands.run("door", paths=[…], date="2024", confirm=True)`: the
// command's window opens filled with what the script gave and, asked to, its
// OK is pressed — through `validate`, as a person's click: refused, the window
// stays open with the reason beside the field (Blender's INVOKE after a failed
// EXEC). Armed for ONE dialog of that kind, for a short time: a question about
// unsaved work is never answered by a script that did not arm it.
interface Arm { value?: string; choice?: string; ok: boolean; until: number }
const armed = new Map<string, Arm>();
/** The next dialog of `kind` (within `ttlMs`) gets `value` in its field and,
 *  with `ok`, its OK pressed. Gives back the disarm. */
export function armDialog(kind: string, a: { value?: string | null; choice?: string; ok?: boolean }, ttlMs = 30000): () => void {
  armed.set(kind, { ...(a.value != null ? { value: a.value } : {}), ...(a.choice ? { choice: a.choice } : {}),
    ok: !!a.ok, until: Date.now() + ttlMs });
  return () => { armed.delete(kind); };
}
/** MICRO-PT101 · the dialogs nobody but the person answers: the «yes» to a
 *  third party's service is never given by a script (no arm is taken) */
const NEVER_ARMED = new Set(["ai-consent"]);
function takeArm(kind: string): Arm | null {
  if (NEVER_ARMED.has(kind)) { armed.delete(kind); return null; }
  const a = armed.get(kind);
  if (!a) return null;
  armed.delete(kind);
  return a.until >= Date.now() ? a : null;
}

/** The general dialog. Resolves once, when it closes. */
export function openDialog(o: DialogOptions): Promise<DialogAnswer> {
  return new Promise((resolve) => {
    const before = document.activeElement as HTMLElement | null;
    const back = document.createElement("div");
    back.className = "modal app-dialog";
    back.dataset.appDialog = o.kind ?? (o.input ? "text" : o.cancel === null ? "notice" : "confirm");
    const card = document.createElement("div");
    card.className = "modal-card";
    card.setAttribute("role", o.cancel === null ? "alertdialog" : "dialog");
    card.setAttribute("aria-modal", "true");
    const head = document.createElement("div");
    head.className = "modal-head";
    head.id = `app-dialog-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    head.textContent = o.title ?? t("dlg.title");
    card.setAttribute("aria-labelledby", head.id);
    const body = document.createElement("div");
    body.className = "modal-body";
    if (o.message) {
      const p = document.createElement("p");
      p.className = "app-dialog-msg";
      p.textContent = o.message;
      body.appendChild(p);
    }
    if (o.body) body.appendChild(o.body);
    let field: HTMLInputElement | null = null;
    const err = document.createElement("div");
    err.className = "app-dialog-err";
    err.setAttribute("role", "alert");
    if (o.input) {
      const label = document.createElement("label");
      label.className = "app-dialog-field";
      if (o.input.label) label.append(o.input.label);
      field = document.createElement("input");
      field.type = "text";
      field.value = o.input.value ?? "";
      field.placeholder = o.input.placeholder ?? "";
      field.dataset.dialogInput = "1";
      field.spellcheck = false;
      if (o.message) field.setAttribute("aria-label", o.message);
      label.appendChild(field);
      body.appendChild(label);
    }
    body.appendChild(err);
    const foot = document.createElement("div");
    foot.className = "modal-foot";
    let cancelBtn: HTMLButtonElement | null = null;
    if (o.cancel !== null) {
      cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.dataset.dialogCancel = "1";
      cancelBtn.textContent = o.cancel ?? t("common.cancel");
      foot.appendChild(cancelBtn);
    }
    const chosen: HTMLButtonElement[] = [];
    for (const c of o.choices ?? []) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.dialogChoice = c.key;
      b.textContent = c.label;
      if (c.title) b.title = c.title;
      foot.appendChild(b);
      chosen.push(b);
    }
    // MICRO-PT133 p.2 · equal choices: no OK, no main button (a dialog without
    // a way out is not allowed: then OK comes back)
    const equal = o.ok === null && !!o.choices?.length && o.cancel !== null;
    if (equal) back.dataset.equalChoices = "1";
    let okBtn: HTMLButtonElement | null = null;
    if (!equal) {
      okBtn = document.createElement("button");
      okBtn.type = "button";
      okBtn.className = o.danger ? "primary danger" : "primary";
      okBtn.dataset.dialogOk = "1";
      okBtn.textContent = o.ok ?? t("dlg.ok");
      foot.appendChild(okBtn);
    }
    card.append(head, body, foot);
    back.appendChild(card);

    let done = false;
    const unmark = (): void => {
      for (const m of card.querySelectorAll(".app-dialog-field-err")) m.remove();
      for (const m of card.querySelectorAll(".app-dialog-invalid")) {
        m.classList.remove("app-dialog-invalid");
        m.removeAttribute("aria-invalid");
      }
    };
    const close = (ok: boolean, choice?: string): void => {
      if (done) return;
      const value = field?.value ?? "";
      if (ok && o.validate) {
        unmark();
        err.textContent = "";
        const why = o.validate(value);
        if (typeof why === "string" && why) { err.textContent = why; field?.focus(); return; }
        if (why && typeof why === "object") {
          const say = document.createElement("span");
          say.className = "app-dialog-field-err";
          say.setAttribute("role", "alert");
          say.textContent = why.message;
          why.at.classList.add("app-dialog-invalid");
          why.at.setAttribute("aria-invalid", "true");
          why.at.after(say);
          why.at.addEventListener("input", () => {
            why.at.classList.remove("app-dialog-invalid");
            why.at.removeAttribute("aria-invalid");
            say.remove();
          }, { once: true });
          why.at.focus();
          return;
        }
      }
      done = true;
      document.removeEventListener("keydown", onKey, true);
      back.remove();
      trace().push({ kind: back.dataset.appDialog!, message: o.message ?? o.title ?? "", ok, value, ...(choice ? { choice } : {}) });
      if (before && before.isConnected) before.focus();
      resolve({ ok, value, ...(choice ? { choice } : {}) });
    };
    // capture, so a canvas's own Enter/Escape never sees a key meant for the
    // dialog; everything else the dialog swallows too — it is modal
    const onKey = (e: KeyboardEvent): void => {
      // a dialog asked from a dialog (MICRO-SEG13 · «discard?»): the keys are the
      // top one's. Escape is `floating`'s: it closes this one, or asks first
      // when something was written in it
      const tops = document.querySelectorAll(".modal.app-dialog");
      if (tops[tops.length - 1] !== back) return;
      if (e.key === "Escape") return;
      if (e.key === "Enter" && okBtn && !e.isComposing
                 && !(e.target instanceof HTMLTextAreaElement)
                 && !(e.target instanceof HTMLButtonElement && e.target !== okBtn)) {
        e.preventDefault(); e.stopPropagation();
        close(true);
      } else if (e.key === "Tab") {
        const items = [...card.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!items.length) return;
        const i = items.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length;
        e.preventDefault(); e.stopPropagation();
        items[next].focus();
      } else if (card.contains(e.target as Node)) {
        e.stopPropagation();          // typing in the field reaches only the field
      }
    };
    okBtn?.addEventListener("click", () => close(true));
    for (const b of chosen) b.addEventListener("click", () => close(true, b.dataset.dialogChoice));
    cancelBtn?.addEventListener("click", () => close(false));
    // MICRO-SEG13 · a WORK window once something is written in it: a press
    // outside the card closes it only while it holds nothing; Esc asks then
    let touched = false;
    card.addEventListener("input", (e) => { if (e.isTrusted) touched = true; });
    card.addEventListener("change", (e) => { if (e.isTrusted) touched = true; });
    back.addEventListener("mousedown", (e) => { if (e.target === back && o.cancel !== null && !touched) close(false); });
    document.body.appendChild(back);
    floating(back, {
      work: true,
      dirty: () => touched && o.cancel !== null,
      close: () => close(o.cancel === null),   // a notice: Escape is its only OK
      name: "dialog",
    });
    document.addEventListener("keydown", onKey, true);
    if (field) { field.focus(); field.select(); }
    else (okBtn ? (o.danger && cancelBtn ? cancelBtn : okBtn) : (chosen[0] ?? cancelBtn))?.focus();
    // MICRO-SEG02 · a script's answer (`armDialog`): the field filled, OK pressed
    const arm = takeArm(back.dataset.appDialog!);
    if (arm) {
      back.dataset.scripted = "1";
      if (field && arm.value != null) { field.value = arm.value; field.dispatchEvent(new Event("input", { bubbles: true })); }
      if (arm.ok) setTimeout(() => close(!!okBtn || !!arm.choice, arm.choice), 0);
    }
  });
}

/** `prompt` of the app: the typed text, or `null` on Cancel. */
export async function askText(message: string, value = "", opts: Omit<DialogOptions, "message" | "input"> = {}): Promise<string | null> {
  const a = await openDialog({ ...opts, message, input: { value } });
  return a.ok ? a.value : null;
}

/** `confirm` of the app: true on OK. */
export async function askConfirm(message: string, opts: Omit<DialogOptions, "message"> = {}): Promise<boolean> {
  return (await openDialog({ ...opts, message })).ok;
}

/** `alert` of the app: a notice with OK alone; resolves when it is closed. */
export async function tell(message: string, opts: Omit<DialogOptions, "message" | "cancel"> = {}): Promise<void> {
  await openDialog({ ...opts, message, cancel: null });
}

// MICRO-SEG13 · the question `floating` asks before Esc throws away what was written
setDiscardAsker(() => askConfirm(t("float.discardAsk"), {
  ok: t("float.discard"), cancel: t("float.keep"), danger: true, kind: "discard",
}));
