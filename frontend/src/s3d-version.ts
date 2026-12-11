/**
 * MICRO-PT38 · which s3Dgraphy is behind this EMStudio.
 *
 * Two numbers, and they are not the same thing:
 *   · LOADED — the `s3dgraphy.__version__` the bridge imported, read from its
 *     `/health` (`s3dgraphy.version`). It is the library that actually runs:
 *     in dev the working tree on PYTHONPATH, in a packaged app the wheel.
 *   · PINNED — the `s3dgraphy[...]==X` line of `tools/requirements.txt`,
 *     inlined at build time by vite.config.ts (`__S3DGRAPHY_PIN__`). It is
 *     what this build SAYS it wants.
 * When both are known and differ, the line says so (orange in the version
 * box): a bridge on another library than the one pinned is the first thing to
 * know when a behaviour does not match the release notes.
 *
 * Pure: the bundles of the checks (esbuild without the define) get `null`.
 */

/** the pin written in tools/requirements.txt when this build was made */
export const S3D_PINNED: string | null =
  typeof __S3DGRAPHY_PIN__ !== "undefined" && typeof __S3DGRAPHY_PIN__ === "string" && __S3DGRAPHY_PIN__
    ? __S3DGRAPHY_PIN__ : null;

/** the `==` version of the s3dgraphy line of a requirements.txt (extras allowed) */
export function pinOf(requirements: string): string | null {
  const m = /^\s*s3dgraphy(?:\[[^\]]*\])?\s*==\s*([^\s;#]+)/im.exec(requirements);
  return m ? m[1] : null;
}

/** PEP 440-ish normal form, enough for `1.6.0.dev189` vs `1.6.0-dev.189` */
export function normVersion(v: string): string {
  return v.trim().toLowerCase().replace(/[-_]/g, ".").replace(/\.?dev\.?/, ".dev");
}

export interface S3dVersionState {
  /** the version the bridge imported; null = no bridge answered (yet) */
  loaded: string | null;
  pinned: string | null;
  /** both known and different */
  differs: boolean;
}

export function s3dVersionState(loaded: string | null | undefined, pinned: string | null = S3D_PINNED): S3dVersionState {
  const l = loaded && loaded.trim() ? loaded.trim() : null;
  return { loaded: l, pinned, differs: !!(l && pinned && normVersion(l) !== normVersion(pinned)) };
}

/** the words of the status bar after «EMStudio lab 1.6.0-dev.189»: empty when no bridge said it */
export function s3dFooterText(s: S3dVersionState): string {
  return s.loaded ? `· s3Dgraphy ${s.loaded}` : "";
}
