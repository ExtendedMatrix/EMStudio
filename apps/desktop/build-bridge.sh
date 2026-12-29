#!/usr/bin/env bash
# Build the GraphML transformer sidecar (tools/em_bridge.py + s3Dgraphy)
# into a standalone binary that the Tauri desktop shell spawns at launch.
#
# Output: src-tauri/binaries/em-bridge-<target-triple>  (Tauri externalBin
# naming). The binary is gitignored — CI / packagers run this before
# `cargo tauri build`. On a dev machine it makes desktop GraphML
# import/export work with no external Python.
#
# Needs s3Dgraphy importable (its venv has pyinstaller + pandas + lxml):
#   (cd ../../s3Dgraphy && python3 -m venv .venv \
#      && .venv/bin/pip install -e '.[sync,s3,geo,docx]' pandas lxml pyinstaller)
# The [s3] extra (boto3) enables the /ingest-s3 + /presign endpoints in the
# sidecar; without it those endpoints 501 gracefully (like TTL without rdflib).
# The [geo] extra (pyproj) enables /reproject + /georeference-scene, i.e. the map
# for projected coordinates. The [docx] extra (python-docx) enables the Word
# export — pure Python, so there is nothing native to find and no reason to leave
# it out of a packaged app. For image previews and the narrative FIGURES add,
# optionally:
#   .venv/bin/pip install Pillow cairosvg
# cairosvg turns the client-rendered SVG of a matrix into the PNG a .docx needs
# and the PDF a .tex needs. It binds the NATIVE libcairo, which a wheel does not
# carry (macOS: `brew install cairo`; Debian/Ubuntu: `apt-get install
# libcairo2`), so it is bundled only when the build machine has it and the
# figures fall back to placeholders when it does not.
# pyproj and Pillow are bundled if present in the build venv; PyMuPDF is
# EXCLUDED on purpose (22 MB for a PDF cover — dev-only, see below). Each of them
# degrades to the previous behaviour when absent.
#
# Full packaging instructions for the three OSes, including how the PROJ data
# directory gets into the binary and how to VERIFY it afterwards, live in
# ../../docs/DEVELOPMENT.md § "Packaging the desktop app". Keep them there, not
# duplicated here.
#
# Usage:
#   ./build-bridge.sh                 # uses ../../s3Dgraphy
#   S3DGRAPHY=/path/to/s3Dgraphy ./build-bridge.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EMSTUDIO="$(cd "$HERE/../.." && pwd)"
S3="${S3DGRAPHY:-$EMSTUDIO/../s3Dgraphy}"
SRC="$S3/src/s3dgraphy"
PY="${PYTHON:-$S3/.venv/bin/python}"
TRIPLE="$(rustc -vV | sed -n 's/host: //p')"
OUT="$HERE/src-tauri/binaries"

# WINDOWS, in two places and both of them silent failures if missed (added when
# the release workflow started building on windows-latest):
#   · PyInstaller writes `em-bridge.exe`, and Tauri looks for
#     `binaries/em-bridge-<triple>.exe` — the suffix is part of the name it
#     resolves, so a copy without it produces an app that starts and then cannot
#     find its sidecar;
#   · `--add-data SRC<sep>DEST` uses os.pathsep, i.e. `;` on Windows. With `:`
#     PyInstaller reads `C` as the source path and bundles nothing, which shows up
#     only at run time as a missing JSON_config.
case "$TRIPLE" in
  *windows*) EXE=".exe"; SEP=";" ;;
  *)         EXE="";     SEP=":" ;;
esac

[[ -x "$PY" ]] || { echo "python not found at $PY (set PYTHON=…)"; exit 1; }
[[ -d "$SRC" ]] || { echo "s3Dgraphy src not found at $SRC (set S3DGRAPHY=…)"; exit 1; }
"$PY" -c "import PyInstaller" 2>/dev/null || { echo "pyinstaller missing: $PY -m pip install pyinstaller"; exit 1; }
# MICRO-BRIDGE-CERTIFICATI · certifi is what the frozen bridge verifies HTTPS
# with (tools/em_net.py): a python.org/CI interpreter, frozen, finds no CA of
# its own on the person's machine, and every tile is CERTIFICATE_VERIFY_FAILED.
# It came in until now only because pyproj depends on it; it is REQUIRED here,
# and the binary is asked afterwards (`--tls-check`) whether the bundle is inside.
"$PY" -c "import certifi" 2>/dev/null || { echo "certifi missing: $PY -m pip install certifi (the bridge's HTTPS needs it)"; exit 1; }

WORK="$(mktemp -d)"
echo "Building em-bridge sidecar for $TRIPLE …"

# MICRO-I-STAMPA-NEL-DESKTOP (17 Nov 2026) · «Stampa A4…» of a recording sheet.
# POST /sheet/render prints with stratigraph-templates' own renderer
# (tools/em_sheet.py → render.sheet_html), and without it the packaged app
# answered 501. The package is PURE PYTHON + PyYAML and is VENDORED in
# tools/vendor (frontend/scripts/sync-schede.sh, the same commit as the compiled
# definitions the page sends), so the freeze needs no checkout of
# stratigraph-templates — the release runner has none. em_sheet finds it by a
# runtime sys.path, which the analysis cannot follow: hence `--paths` and the
# hidden imports. REQUIRED, like certifi: a print button that answers 501 is not
# shipped (check-bridge.sh asks /sheet/render of the binary). WeasyPrint is
# EXCLUDED on purpose (pango + cairo, native and heavy): the desktop's PDF is the
# system print dialog's «Save as PDF», and the page offers «Save PDF…» only when
# a bridge has WeasyPrint (the dev bridge may).
VENDOR="$EMSTUDIO/tools/vendor"
[[ -f "$VENDOR/stratigraph_templates/render.py" ]] || { echo "no vendored stratigraph_templates in $VENDOR (run frontend/scripts/sync-schede.sh)"; exit 1; }
"$PY" -c "import yaml" 2>/dev/null || { echo "PyYAML missing: $PY -m pip install pyyaml (the sheet's printer reads its definitions with it)"; exit 1; }
SHEET_ARGS=(--paths "$VENDOR" --hidden-import stratigraph_templates
            --hidden-import stratigraph_templates.loader --hidden-import stratigraph_templates.model
            --hidden-import stratigraph_templates.render --hidden-import yaml
            --hidden-import stratigraph_templates.packages --hidden-import stratigraph_templates.compile
            --hidden-import stratigraph_templates.vocab --hidden-import stratigraph_templates.registry
            --hidden-import stratigraph_templates.validate
            --exclude-module weasyprint)
echo "  · bundling 'stratigraph_templates' @ $("$PY" -c 'import json,sys; print(json.load(open(sys.argv[1]))["stratigraph_templates"]["commit"])' "$VENDOR/VENDORED.json") (Stampa A4 of a sheet, the verifier of a package's sheets; no WeasyPrint)"


# Bundle the S3 SDK (boto3) only if it is installed in the build venv, so the
# shared object-store endpoints (/ingest-s3, /presign) work offline in the desktop
# sidecar. If [s3] wasn't installed, skip it — those endpoints then 501
# gracefully (like TTL without rdflib), and the build still succeeds. botocore's
# service models are DATA files (JSON), hence `--collect-data botocore`.
S3_ARGS=()
if "$PY" -c "import boto3" 2>/dev/null; then
  S3_ARGS=(--collect-submodules boto3 --collect-submodules botocore
           --collect-data botocore --copy-metadata boto3 --copy-metadata botocore)
  echo "  · bundling the 'boto3' SDK (shared S3 endpoints enabled)"
else
  echo "  · 'boto3' SDK not in build venv — /ingest-s3 + /presign will 501"
fi

# The optional engines added by the geo + preview work.
#
# WHAT THESE FLAGS ACTUALLY DO — measured, because the obvious reading is wrong.
# PyInstaller's analysis follows imports inside FUNCTION BODIES, so a library that
# the bridge imports lazily (pyproj inside api.reproject_many, PIL inside
# _thumbnail) is bundled whenever it is installed in the build venv, flags or no
# flags: builds with and without these `--collect-submodules` came out the same
# size to the megabyte. What the flags add is the part the analysis CANNOT infer —
# the PROJ data directory and the package metadata. And the only way to keep a
# library OUT is `--exclude-module` (see PyMuPDF below, verified: 47 MB → 26 MB).
#
#   pyproj   (G1/G3) — EPSG → WGS84. Wheels BUNDLE PROJ, so no system GDAL is
#                      needed; the PROJ data directory must travel or the frozen
#                      binary finds no datum grids.
#   Pillow   (G2)    — server-side image thumbnails. Pays for itself: a 2 MB
#                      orthophoto travels as ~40 kB instead of 2.9 MB of base64.
# Together they measure +8 MB (18 MB → 26 MB) on this machine.
GEO_ARGS=()
# `${ARR[@]+"${ARR[@]}"}` below, not `"${ARR[@]}"`: macOS ships bash 3.2, where
# expanding an EMPTY array under `set -u` aborts with "unbound variable". That bit
# for real — the build failed on any machine without the S3 SDK.
if "$PY" -c "import pyproj" 2>/dev/null; then
  PROJ_DATA_DIR="$("$PY" -c 'import pyproj, os; print(os.path.join(os.path.dirname(pyproj.__file__), "proj_dir", "share", "proj"))')"
  GEO_ARGS=(--collect-submodules pyproj --copy-metadata pyproj)
  if [[ -d "$PROJ_DATA_DIR" ]]; then
    GEO_ARGS+=(--add-data "$PROJ_DATA_DIR${SEP}pyproj/proj_dir/share/proj")
  fi
  echo "  · bundling 'pyproj' (/reproject + /georeference-scene enabled)"
else
  echo "  · 'pyproj' not in build venv — /reproject will 501, the map refuses"
fi

PREVIEW_ARGS=()
if "$PY" -c "import PIL" 2>/dev/null; then
  PREVIEW_ARGS+=(--collect-submodules PIL)
  echo "  · bundling 'Pillow' (server-side thumbnails: less bandwidth, not more)"
else
  echo "  · 'Pillow' not in build venv — big images get no thumbnail"
fi
# Word export. python-docx is PURE PYTHON, so PyInstaller's analysis finds it
# wherever it is installed — but not its DATA: the package ships
# `docx/templates/default.docx`, the empty document every `Document()` starts
# from, and without it the frozen sidecar raises `PackageNotFoundError` on the
# first export. That file is exactly the kind of thing the analysis cannot infer,
# which is what `--collect-data` is for.
DOCX_ARGS=()
if "$PY" -c "import docx" 2>/dev/null; then
  DOCX_ARGS=(--collect-data docx --copy-metadata python-docx)
  echo "  · bundling 'python-docx' (Esporta ▸ Word works in the packaged app)"
else
  echo "  · 'python-docx' not in build venv — Word export will 501 (install the"
  echo "    [docx] extra: it is pure Python, there is no reason to ship without it)"
fi

# The narrative FIGURES (a matrix drawn by the client, arriving as SVG). cairosvg
# converts it to the PNG a .docx embeds and the PDF a .tex includes. It binds the
# native libcairo through cffi, and a wheel does NOT carry that library — so this
# is a bundle-if-present, degrade-if-absent dependency, exactly like pyproj's PROJ
# data and Pillow:
#
#   present  → figures land in the exports as images
#   absent   → the bridge tries `rsvg-convert`/`inkscape` on the user's machine,
#              and failing that leaves the placeholder it always had. The export
#              still happens; only the picture is missing, per figure.
#
# `--collect-binaries cairocffi` is the part that matters and the part that can
# quietly not work: it copies the dylib/so cffi resolved AT BUILD TIME. If the
# packaged app is run on a machine without libcairo and the copy did not happen,
# the import fails and the fallback above takes over — which is why nothing here
# is fatal.
FIGURE_ARGS=()
if "$PY" -c "import cairosvg" 2>/dev/null; then
  FIGURE_ARGS=(--collect-submodules cairosvg --copy-metadata cairosvg
               --collect-submodules cairocffi --copy-metadata cairocffi
               --collect-binaries cairocffi)
  echo "  · bundling 'cairosvg' (+ libcairo, if cffi resolved it) — figures in exports"
elif "$PY" -c "import importlib.util as u, sys; sys.exit(0 if u.find_spec('cairosvg') else 1)" 2>/dev/null; then
  # INSTALLED BUT NOT USABLE, and the difference matters to whoever reads this
  # log: `import cairosvg` raises OSError when the wheel is there and the native
  # libcairo is not on the loader's path. Measured on this machine — Homebrew's
  # cairo installed, a non-Homebrew python looking elsewhere. Saying "not in the
  # venv" would send somebody to re-install a package they already have.
  echo "  · 'cairosvg' IS installed but cannot load libcairo — not bundled."
  echo "    Exports fall back to rsvg-convert/inkscape on the user's machine, or"
  echo "    to figure placeholders. Fix: install libcairo where this python looks"
  echo "    (macOS: brew install cairo, then run the bridge from a Homebrew python"
  echo "    or set DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib)."
else
  echo "  · 'cairosvg' not in build venv — the exports keep their figure"
  echo "    placeholders (needs libcairo: brew install cairo / apt install libcairo2)"
fi

# PyMuPDF is deliberately NOT bundled (C2): 22 MB for a PDF cover page, on a
# binary that is otherwise ~15 MB. `/resource-preview` then falls back to the
# typed document icon, which is what it did before G2.
#
# The exclusion has to be EXPLICIT. PyInstaller's analysis follows imports inside
# function bodies too, so `import fitz` in `_pdf_first_page` would pull the whole
# library in on any machine whose build venv happens to have it — silently, and
# only visible as a suddenly-doubled binary. Same reason pandas/numpy are excluded
# below. Developers who want PDF covers install PyMuPDF next to the DEV bridge
# (./dev.sh reads the venv directly, no freezing involved).
#
# numpy stays OUT (MICRO-ANTEPRIMA-AGGANCIATA, 7 Nov 2026): the one thing of the
# bridge that needed it — the affine fit of /geo/tileset-frame — is computed
# without it (s3Dgraphy's `geometry.frame._fit_affine`, pure Python since
# MICRO-FIT-AFFINE-SENZA-NUMPY, 11 Nov 2026; s3Dgraphy's tests guard it).
# Whatever needs numpy next is caught by check-bridge.sh below, not by a person.

# MICRO-PL09 (W6) · /extensions/* and /profiles/* (em_extensions over
# s3dgraphy.extensions and s3dgraphy.profiles): the profiles' JSON schemas are
# data, not modules (--collect-submodules does not bring them), and the
# envelope em-extension.toml is read with tomli on this Python (3.9: no tomllib).
# MICRO-PL10 (W7) · /pose/* (em_pose over s3dgraphy.annotation.extractors and
# combiners: already in --collect-submodules s3dgraphy).
# MICRO-PL15 (W12) · /py/* (em_py over s3dgraphy.em, already in
# --collect-submodules s3dgraphy; rlcompleter for the console's completion,
# imported only when asked).
# MICRO-TIL03 (T2) · em_graphwork: /geometry-summary in a worker process; the
# frozen binary runs itself again for it (multiprocessing.freeze_support in
# em_bridge's __main__).
# MICRO-SEG30 · EMBARGO: `em_py_lab` (the em.app APIs of the functions under
# embargo) goes into the LAB sidecar only (`EM_LAB=1`, `./em.sh build --lab`).
# The analysis follows the import inside em_py's function, so the community
# sidecar must EXCLUDE it explicitly; the release guard
# (frontend/scripts/embargo-guard.mjs) looks for its name in the binary.
if [[ "${EM_LAB:-0}" == "1" ]]; then
  LAB_ARGS=(--hidden-import em_py_lab)
else
  LAB_ARGS=(--exclude-module em_py_lab)
fi
"$PY" -m PyInstaller --onefile --name em-bridge \
  --paths "$S3/src" --collect-submodules s3dgraphy \
  --add-data "$SRC/JSON_config${SEP}s3dgraphy/JSON_config" \
  --add-data "$SRC/templates${SEP}s3dgraphy/templates" \
  --add-data "$SRC/mappings${SEP}s3dgraphy/mappings" \
  --add-data "$SRC/profiles/schema${SEP}s3dgraphy/profiles/schema" \
  --hidden-import lxml --hidden-import lxml.etree --hidden-import lxml._elementpath \
  --collect-submodules rdflib --copy-metadata rdflib \
  --hidden-import em_net --hidden-import em_optimize --hidden-import em_blender --hidden-import em_geotiles --hidden-import em_gis --hidden-import em_sheet --hidden-import em_vocab --hidden-import em_extensions --hidden-import em_pose --hidden-import em_tiles_ktx2 --hidden-import em_py --hidden-import em_graphwork --hidden-import em_repair --hidden-import em_places --hidden-import em_notes --hidden-import em_simulation --hidden-import em_undeclared --hidden-import llm_provider --hidden-import rlcompleter --hidden-import tomli --hidden-import certifi --collect-data certifi \
  ${S3_ARGS[@]+"${S3_ARGS[@]}"} \
  ${GEO_ARGS[@]+"${GEO_ARGS[@]}"} \
  ${PREVIEW_ARGS[@]+"${PREVIEW_ARGS[@]}"} \
  ${DOCX_ARGS[@]+"${DOCX_ARGS[@]}"} \
  ${FIGURE_ARGS[@]+"${FIGURE_ARGS[@]}"} \
  "${SHEET_ARGS[@]}" \
  "${LAB_ARGS[@]}" \
  --exclude-module pandas --exclude-module numpy --exclude-module openpyxl \
  --exclude-module fitz --exclude-module pymupdf --exclude-module pymupdf.mupdf \
  --distpath "$WORK/dist" --workpath "$WORK/build" --specpath "$WORK" \
  --noconfirm --log-level WARN \
  "$EMSTUDIO/tools/em_bridge.py"

mkdir -p "$OUT"
cp "$WORK/dist/em-bridge$EXE" "$OUT/em-bridge-$TRIPLE$EXE"
# ad-hoc sign so macOS lets the sidecar's child process run (real releases
# get Developer ID + notarization at the .app level). A no-op elsewhere.
codesign -s - --force "$OUT/em-bridge-$TRIPLE$EXE" 2>/dev/null || true
rm -rf "$WORK"
# the frozen binary itself says where its certificates are (macOS, Windows, Linux)
"$OUT/em-bridge-$TRIPLE$EXE" --tls-check || { echo "✗ the frozen bridge has no certifi bundle: its HTTPS would verify nothing"; exit 1; }
# MICRO-ANTEPRIMA-AGGANCIATA · …and it is ASKED the geo routes, over HTTP: a
# library a route imports lazily and the freeze left out (numpy, dev.111: every
# /geo/tileset-frame 501, no tileset in true ECEF placed) is found only by a call
PYTHON="$PY" "$HERE/check-bridge.sh" "$OUT/em-bridge-$TRIPLE$EXE" || exit 1
echo "✓ $OUT/em-bridge-$TRIPLE$EXE"
