/**
 * MICRO-ME4 · three.js and its loaders, loaded once for the page — moved out of
 * `embed3d-native.ts` (which re-exports them) so that `tiles3d.ts`, imported by
 * the tiles' worker (`space-tiles-worker.ts`), does not drag the viewer and the
 * page's texts into the worker's bundle.
 */

/** Loaded once per session, on the first 3D embed a reader actually looks at. */
let enginePromise: Promise<any> | null = null;

/** The engine, loaded once: also the Scena 3D's (`scene3d.ts`). */
export async function engine(): Promise<any> {
  if (!enginePromise) {
    // RIFINITURE · the web build fetches the engine beside the page, once, on
    // the first model opened. A CONSTANT condition, so the other arm — three
    // inline — is dropped from that build by rollup and esbuild alike.
    enginePromise = __EM_LAZY_3D__
      ? import(/* @vite-ignore */ new URL("./engine3d.js", document.baseURI).href)
      : (async () => {
          const [THREE, loaderMod, controlsMod, convexMod, objMod, mtlMod, gizmoMod, exportMod] = await Promise.all([
            import("three"),
            import("three/examples/jsm/loaders/GLTFLoader.js"),
            import("three/examples/jsm/controls/OrbitControls.js"),
            import("three/examples/jsm/geometries/ConvexGeometry.js"),
            import("three/examples/jsm/loaders/OBJLoader.js"),
            import("three/examples/jsm/loaders/MTLLoader.js"),
            // MICRO-SPAZIO-3D · the sketches' gizmo and their glb
            import("three/examples/jsm/controls/TransformControls.js"),
            import("three/examples/jsm/exporters/GLTFExporter.js"),
          ]);
          return { THREE, GLTFLoader: loaderMod.GLTFLoader,
                   OrbitControls: controlsMod.OrbitControls, ConvexGeometry: convexMod.ConvexGeometry,
                   OBJLoader: objMod.OBJLoader, MTLLoader: mtlMod.MTLLoader,
                   TransformControls: gizmoMod.TransformControls, GLTFExporter: exportMod.GLTFExporter };
        })();
    enginePromise.then(() => { engineLoaded = true; }, () => { /* said by the caller */ });
  }
  return enginePromise;
}
let engineLoaded = false;
/** MICRO-SEG25 · whether the 3D engine is already in hand (one for the page:
 *  the Space, the Viewer, the embeds) — the Viewer's «preparing» says it. */
export function engineReady(): boolean { return engineLoaded; }
