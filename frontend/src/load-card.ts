/**
 * MICRO-PT111 · THE OPEN SAYS ITSELF AT ONCE.
 *
 * E.D., 23 Dec 2026, on an iPad: «ci clicco sopra ma non me la carica, proprio
 * non reagisce». The file opened — after seconds of a page that did not move
 * and said nothing. Now the moment a file is chosen a card in the middle says
 * its name, its weight and the phase (reading · graph · drawing), and it is
 * really PAINTED (`painted()`) before the page is taken by the work.
 *
 * A read that does not arrive (a OneDrive file still downloading, a permission
 * gone) is said after a while, with «Cancel»; an error ends in the card itself,
 * with what to do, not only in the small line at the bottom.
 *
 * The page's: one card at a time, texts handed in (i18n stays in main.ts).
 */

export type LoadPhase = "read" | "graph" | "draw";

export interface LoadCardTexts {
  phase: Record<LoadPhase, string>;
  slow: (seconds: number) => string;
  cancel: string;
  ok: string;
  title: string;
}

export interface LoadCard {
  /** the phase now (the ones before ticked) */
  phase(p: LoadPhase): void;
  /** resolves once the card is on screen (two frames; a hidden page: a timeout) */
  painted(): Promise<void>;
  /** `p`, or null when Cancel was pressed first; after `patience` ms the card
   *  says the wait and offers Cancel */
  wait<T>(p: Promise<T>, patience: number): Promise<T | null>;
  /** the card ends on an error: the message and OK (resolves when closed).
   *  MICRO-RIP3 · `action`: a second button beside OK («Repair the file…»),
   *  which closes the card and runs */
  fail(message: string, action?: { label: string; run: () => void }): Promise<void>;
  close(): void;
  readonly cancelled: boolean;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB`;
}

/** two frames, so what was written before is on screen (a hidden page has none: a timeout) */
export function nextPaint(): Promise<void> {
  return new Promise((res) => {
    if (typeof document === "undefined" || document.hidden || typeof requestAnimationFrame === "undefined") {
      setTimeout(res, 0);
      return;
    }
    let done = false;
    const go = (): void => { if (!done) { done = true; res(); } };
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(go, 0)));
    setTimeout(go, 250);   // a frame that never comes (a page put aside) does not hold the open
  });
}

const PHASES: LoadPhase[] = ["read", "graph", "draw"];

export function openLoadCard(name: string, weight: string, tx: LoadCardTexts): LoadCard {
  document.querySelector(".load-veil")?.remove();
  const veil = document.createElement("div");
  veil.className = "load-veil";
  const card = document.createElement("div");
  card.className = "load-card";
  card.setAttribute("role", "status");
  card.setAttribute("aria-live", "polite");
  const head = document.createElement("div");
  head.className = "load-card-head";
  const b = document.createElement("b");
  b.className = "load-card-name";
  b.textContent = name;
  const w = document.createElement("span");
  w.className = "load-card-weight";
  w.textContent = weight;
  head.append(b, w);
  const list = document.createElement("ol");
  list.className = "load-card-phases";
  const items = new Map<LoadPhase, HTMLLIElement>();
  for (const p of PHASES) {
    const li = document.createElement("li");
    li.dataset.phase = p;
    li.textContent = tx.phase[p];
    list.appendChild(li);
    items.set(p, li);
  }
  const note = document.createElement("p");
  note.className = "load-card-note";
  note.hidden = true;
  const foot = document.createElement("div");
  foot.className = "load-card-foot";
  card.setAttribute("aria-label", tx.title);
  card.append(head, list, note, foot);
  veil.appendChild(card);
  document.body.appendChild(veil);

  let cancelled = false;
  let onCancel: (() => void) | null = null;
  let slowTimer: number | null = null;
  const self: LoadCard = {
    get cancelled() { return cancelled; },
    phase(p) {
      let past = true;
      for (const q of PHASES) {
        const li = items.get(q)!;
        if (q === p) past = false;
        li.classList.toggle("done", past);
        li.classList.toggle("now", q === p);
      }
      card.dataset.phase = p;
    },
    painted: nextPaint,
    wait<T>(p: Promise<T>, patience: number): Promise<T | null> {
      return new Promise<T | null>((resolve, reject) => {
        let over = false;
        const t0 = Date.now();
        slowTimer = window.setTimeout(() => {
          if (over) return;
          note.hidden = false;
          note.textContent = tx.slow(Math.round((Date.now() - t0) / 1000));
          const c = document.createElement("button");
          c.type = "button";
          c.dataset.a = "cancel";
          c.textContent = tx.cancel;
          c.onclick = () => onCancel?.();
          foot.replaceChildren(c);
        }, patience);
        // the wait's own marks go BEFORE the answer: what follows (a failure in
        // the card) must not be wiped by a cleanup that runs after it
        const tidy = (): void => {
          over = true;
          if (slowTimer != null) clearTimeout(slowTimer);
          slowTimer = null;
          onCancel = null;
          note.hidden = true;
          foot.replaceChildren();
        };
        onCancel = () => { if (over) return; tidy(); cancelled = true; resolve(null); };
        p.then((v) => { if (over) return; tidy(); resolve(v); },
               (e) => { if (over) return; tidy(); reject(e); });
      });
    },
    fail(message, action) {
      card.classList.add("failed");
      list.hidden = true;
      note.hidden = false;
      note.textContent = message;
      return new Promise<void>((resolve) => {
        const ok = document.createElement("button");
        ok.type = "button";
        ok.className = "primary";
        ok.dataset.a = "ok";
        ok.textContent = tx.ok;
        const done = (): void => { document.removeEventListener("keydown", key, true); self.close(); resolve(); };
        const key = (e: KeyboardEvent): void => {
          if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); done(); }
        };
        ok.onclick = done;
        foot.replaceChildren(ok);
        if (action) {
          const a = document.createElement("button");
          a.type = "button";
          a.dataset.a = "repair";
          a.textContent = action.label;
          a.onclick = () => { done(); action.run(); };
          foot.prepend(a);
        }
        document.addEventListener("keydown", key, true);
        ok.focus();
      });
    },
    close() {
      if (slowTimer != null) clearTimeout(slowTimer);
      veil.remove();
    },
  };
  self.phase("read");
  return self;
}
