/**
 * MICRO-PT147 p.5 (E.D., 28 Dec 2026) · A PAGE SERVED BY A NODE DOES NOT CALL
 * THIS COMPUTER.
 *
 * The local service (`em-bridge`, `localhost:8765`) belongs to the desktop and to
 * development. From a node's page every call to it failed — by itself at the
 * start, every 30 s, at every change of the graph — and Safari does not even let
 * the page ask. Here, once:
 *
 *  · `bridgeUrl()` (main.ts) answers `NO_LOCAL` on a node's page: an address that
 *    is no network address;
 *  · `installNoLocal` refuses a call to it BEFORE the network, with the sentence
 *    that says why (the paths that show «why it failed» then show that);
 *  · the sentences «the bridge does not answer, restart EMStudio» are wrong
 *    there: `NO_LOCAL_WORDS` says, family by family, which one takes their place.
 *
 * An address given on purpose (`?bridge=`, `window.EM_BRIDGE`) is respected, and
 * in Settings ▸ Connections the person can look for the service by hand: found,
 * it serves this tab.
 */
import { LAB } from "./features";

export const NO_LOCAL = "emstudio-nolocal://off";
export const LOCAL_SERVICE = "http://localhost:8765";
/** the person's own «use it» — sessionStorage: this tab only */
export const LOCAL_SERVICE_KEY = "emstudio.localservice";

export function isNoLocal(url: string): boolean { return url.startsWith(NO_LOCAL); }

export function localServiceChosen(): boolean {
  try { return sessionStorage.getItem(LOCAL_SERVICE_KEY) === "1"; } catch { return false; }
}
export function chooseLocalService(on: boolean): void {
  try { if (on) sessionStorage.setItem(LOCAL_SERVICE_KEY, "1"); else sessionStorage.removeItem(LOCAL_SERVICE_KEY); } catch { /* this page only */ }
}

/** …and the lab's own panels (their texts are in the lab only: MICRO-SEG30) */
const LAB_WORDS: Readonly<Record<string, string>> = LAB ? {
  "fm.off": "nolocal.compute", "fo.noBridge": "nolocal.compute", "fo.why.bridgeTitle": "nolocal.compute", "hdt.off": "nolocal.compute",
  "jar.check.noBridge": "nolocal.compute", "pt92.bandsNoBridge": "nolocal.compute", "pt93.framesNoBridge": "nolocal.compute", "wb.off": "nolocal.compute",
} : {};

/** The sentence that takes the place of «the service does not answer» on a node's page. */
export const NO_LOCAL_WORDS: Readonly<Record<string, string>> = {
  // the files of a computer
  "storage.bridgeDown": "nolocal.files", "wf.noBridge": "nolocal.files", "aux.scanFailed": "nolocal.files",
  "aux.mapFailed": "nolocal.files", "bucket.bridgeDown": "nolocal.files", "ingress.bridgeDown": "nolocal.files",
  "gcp.photoNoBridge": "nolocal.files", "room.importNoServiceWeb": "nolocal.files",
  "shelf.previewNoBridge": "nolocal.web",
  // what s3Dgraphy computes
  "insp.time.off": "nolocal.compute", "hz.bridgeOff": "nolocal.compute", "bands.bridgeOff": "nolocal.compute",
  "pxs.list.off": "nolocal.compute", "oblit.off": "nolocal.compute",
 
  "table.chronOffHow": "nolocal.compute",
  "fonte.cascadeNeedsBridge": "nolocal.compute", "sim.noBridge": "nolocal.compute",
  "rip.noBridgeWeb": "nolocal.repair", "shelf.tableNeedsBridge": "nolocal.compute", "training.bridgeDown": "nolocal.compute",
  "sheet.printNoBridge": "nolocal.compute", "bridge.whyDown": "nolocal.why", "bridge.unreachable": "nolocal.why",
  "ver.s3dNoBridge": "nolocal.version",
  // the models of AI
  "ai.bridgeDown": "nolocal.ai", "bridge.unreachableGen": "nolocal.ai", "ai.models.bridgeDown": "nolocal.ai",
  "rd.aiNoBridge": "nolocal.ai", "pxs.scout.offline": "nolocal.ai",
  // the reference systems (PROJ)
  "geo.noBridgeShort": "nolocal.geo", "gr.noBridge": "nolocal.geo", "georef.noBridge": "nolocal.geo", "geo.needBridge": "nolocal.geo",
  "frm.whyNoBridge": "nolocal.geo", "frm.noBridge": "nolocal.geo",
  // what is installed on a computer
  "vw.noBridge": "nolocal.vocab", "py.noToken": "nolocal.py", "ext.noBridge": "nolocal.ext",
  ...LAB_WORDS,
};

/** A call to `NO_LOCAL` ends here, at once, with the reason (a TypeError, as a
 *  service that does not answer: the callers already read it so). */
export function installNoLocal(why: () => string): void {
  const w = window as unknown as { fetch: typeof fetch; __emNoLocal?: boolean };
  if (w.__emNoLocal) return;
  w.__emNoLocal = true;
  const own = w.fetch.bind(window);
  w.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return isNoLocal(url) ? Promise.reject(new TypeError(why())) : own(input, init);
  }) as typeof fetch;
}
