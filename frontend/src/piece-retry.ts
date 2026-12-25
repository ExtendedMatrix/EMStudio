/**
 * MICRO-PT111 · A PIECE OF THE PAGE THAT DID NOT ARRIVE IS SAID, AND ASKED AGAIN ONCE.
 *
 * Through the node the development page is ~500 modules, and on 23 Dec 2026
 * some answered 502 (the server's cure is the server's: brain/sistema/handoff
 * 2026-12-23 «i 502 di EMStudio sul nodo»). A failed `import()` was a silent
 * no: the layout never came, the page waited. Here a lazy import is tried a
 * second time after a short wait, and the failure that remains is recognised
 * by its message (each engine words it its own way) so the page can say it.
 *
 * Pure but for the timer.
 */

/** the messages of a module that did not arrive: Chromium, WebKit, Gecko, Vite's preload */
export const MISSING_PIECE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Failed to load module script/i;

export function isMissingPiece(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name}: ${e.message}` : typeof e === "string" ? e : String((e as { message?: unknown })?.message ?? "");
  return MISSING_PIECE.test(msg);
}

/** `load()`, and once more after `wait` ms when it failed as a missing piece
 *  (`onRetry` says so first); any other failure, or the second, is thrown */
export async function importWithRetry<T>(load: () => Promise<T>, onRetry: (e: unknown) => void, wait = 600): Promise<T> {
  try {
    return await load();
  } catch (e) {
    if (!isMissingPiece(e)) throw e;
    onRetry(e);
    await new Promise((r) => setTimeout(r, wait));
    return await load();
  }
}
