//! Per-node-type box geometry, read from the s3Dgraphy visual rules.
//!
//! Until EM1 every leaf node got the same box — `default_node_w × default_node_h`
//! (90×32) — whatever its type. That was fine while every type was drawn as a
//! full-box shape, and stopped being fine when BR became a black rhombus at 0.7×
//! height: the drawing was 22×22 and the box it reserved (and the box the click
//! answered to) was still 90×32.
//!
//! # Why the table is COMPILED IN, from the vendored datamodel
//!
//! `lib.rs` promises that the EM language is not hardcoded here, and it is not:
//! this module hardcodes no type and no number, it reads
//! `frontend/src/assets/em_visual_rules.json` — the pinned vendored copy that
//! `frontend/scripts/sync-datamodels.sh` refreshes from s3Dgraphy (ADR-001), the
//! same file `palette.ts` and the renderer read — through the copy the same
//! script writes for this crate, `assets/em_visual_rules.core.json`, which is
//! that file without `2d_glyphs` (MICRO-cronologia § 6).
//!
//! Compile time rather than runtime for one reason, and it is the determinism
//! contract (invariant 7): the same document must lay out identically in the CLI,
//! in WASM and on the desktop. A table passed in by each caller would make that
//! true only as long as three callers agreed; a table baked from one file makes it
//! true by construction. The WASM delivery could not read the file at runtime
//! anyway — it is a single inlined binary with no filesystem.
//!
//! If the vendored file moves, this crate stops compiling. That is the intended
//! failure: loud, at build time, instead of a layout that silently drifts.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// The vendored visual rules. See the module docs for why this is `include_str!`.
///
/// em-core's OWN copy, written by `sync-datamodels.sh` from the vendored
/// frontend file with the `2d_glyphs` block removed: the pictograms as vector
/// paths (~62 KB) are the renderer's, and the layout reads none of them. The two
/// copies coincide apart from that block — `tests/visual_rules_core.rs`.
const VISUAL_RULES_JSON: &str =
    include_str!("../assets/em_visual_rules.core.json");

/// How one node type's box differs from the default box.
///
/// Deliberately only the two things the visual rules state about the SHAPE's
/// extent — nothing about how the shape looks, which is the renderer's business:
///
/// * `scale` ← `style.shape_scale` (BR: 0.7). A marker is punctuation, not a unit.
/// * `square` ← `style.shape_bbox == "square"` (BR). Without it a diamond in a
///   90×32 box is a flattened lozenge; with it the rhombus is equilateral.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct TypeBox {
    pub scale: f64,
    /// The box is HEIGHT-DRIVEN: its height is the node height and its width is
    /// that height times [`TypeBox::aspect`]. (Named `square` since EM1, when the
    /// only aspect was 1.0; EM3 generalised it and kept the field name because it
    /// is what the visual rules call it — `shape_bbox: "square"`.)
    pub square: bool,
    /// Width / height of the DRAWING, for a height-driven box. 1.0 = square.
    ///
    /// A STATIC number from the datamodel (`2d_render_glyph_types.aspect`), never
    /// measured from a loaded image: an aspect read off `naturalWidth` would make
    /// the layout depend on when a bitmap finished decoding, so the same document
    /// could lay out two different ways and a box would jump under the user.
    pub aspect: f64,
}

impl Default for TypeBox {
    fn default() -> Self {
        Self { scale: 1.0, square: false, aspect: 1.0 }
    }
}

impl TypeBox {
    /// Apply to a default box. Returns `(w, h)`.
    ///
    /// `square` takes the SMALLER side, never the larger: a box that grew would
    /// overlap its neighbours and claim clicks that belong to them.
    pub fn apply(&self, w: f64, h: f64) -> (f64, f64) {
        let (mut bw, mut bh) = (w * self.scale, h * self.scale);
        if self.square {
            // height-driven: the HEIGHT is the box, the width follows the aspect.
            // `min` and not `h` alone so the box can never grow past the space it
            // was given — a box that grew would overlap its neighbours and claim
            // clicks that belong to them.
            let side = bw.min(bh);
            bh = side;
            bw = side * self.aspect;
        }
        (bw, bh)
    }

    /// True when this is the default box — nothing to do.
    pub fn is_identity(&self) -> bool {
        self.scale == 1.0 && !self.square
    }

    /// Same box with a different aspect (EM3): the glyph list says WHICH types are
    /// height-driven, the aspect table says how wide each one is.
    pub fn with_aspect(self, aspect: f64) -> Self {
        Self { aspect, ..self }
    }
}

/// `node_type` → box geometry, for the types that declare one.
pub type TypeBoxes = BTreeMap<String, TypeBox>;

/// Node data key that makes a single node a glyph regardless of its type (EM2).
///
/// A DTC node picks its glyph per NODE from `data.dtc_kind` — a plain `link` is a
/// chain, a `link` with a kind is a photograph, a mesh, a laser scan. So this one
/// cannot be answered from the type table and is checked on the node itself; see
/// [`glyph_box`].
pub const GLYPH_BY_DATA_KEY: &str = "dtc_kind";

/// The box of a node that draws as a centred square glyph: square, full size.
///
/// EM2 reuses EM1's mechanism rather than adding a second one — a glyph type is
/// simply a type whose bounding box is square, exactly like BR, only without BR's
/// 0.7 shrink. The consequence is what EM2 is for: the right edge of the box lands
/// on the right edge of the glyph, so the connect handle (anchored there) touches
/// the glyph instead of floating in an empty margin.
pub const fn glyph_box() -> TypeBox {
    TypeBox { scale: 1.0, square: true, aspect: 1.0 }
}

/// SHIFT-A fase 5 (1 ott 2026) · the SHEET types: drawn with custom vector
/// geometry — not a centred icon, so absent from `2d_render_glyph_types.types` —
/// but with a box that follows EM3's rule all the same: every glyph has the same
/// HEIGHT, and the width is height × the drawing's aspect. The document sheet was
/// the last node left in the default 90 × 32 box around a 23.4 × 30 drawing, so
/// its connect handle, its ring and its neighbours' spacing all answered to 66
/// world units of empty paper.
///
/// **A FACT OF THE DATAMODEL, declared here until s3Dgraphy carries it.** The
/// aspect is read from `2d_render_glyph_types.aspect.document` when the vendored
/// rules declare it; until they do (1.6.19/1.6.20 do not), it is the measure of
/// the drawing the renderer makes — `renderer.ts`, the folded sheet in
/// `glyphRectOf(n, DOC_SHEET_ASPECT)`, 23.4 × 30 → 0.78. The day the key exists in
/// `em_visual_rules`, this table is not consulted for it and the number moves to
/// where it belongs. `(node_type, fallback aspect)`.
pub const SHEET_TYPES_PENDING: &[(&str, f64)] = &[("document", 0.78)];

/// Parse a visual-rules document into a box table.
///
/// Two sources inside the same file, both data:
///
/// * `node_styles.<abbr>.style` → `shape_scale` / `shape_bbox` (EM1, BR);
/// * `2d_render_glyph_types.types` → the node types drawn as a centred square
///   glyph (EM2), which get [`glyph_box`].
///
/// Only entries that actually say something are kept, so a lookup miss and an
/// identity entry are the same thing and callers need no special case.
///
/// NB the two blocks are keyed differently in the datamodel and that is
/// deliberate: `node_styles` uses the short abbreviation (`BR`, `EXT`), the glyph
/// list uses the runtime `node_type` (`extractor`). This engine knows node types
/// and not abbreviations, which is why the glyph list is the one it can read at
/// all — see the `_comment` on that block.
pub fn type_boxes_from_json(json: &str) -> TypeBoxes {
    let mut out = TypeBoxes::new();
    let Ok(doc) = serde_json::from_str::<serde_json::Value>(json) else {
        // A malformed vendored file is a build/vendoring problem, not a reason to
        // refuse to lay out: fall back to uniform boxes, which is the behaviour
        // this table replaces.
        return out;
    };
    if let Some(styles) = doc.get("node_styles").and_then(|v| v.as_object()) {
        for (node_type, entry) in styles {
            let Some(style) = entry.get("style") else { continue };
            let scale = style
                .get("shape_scale")
                .and_then(|v| v.as_f64())
                .filter(|s| *s > 0.0 && *s <= 1.0)
                .unwrap_or(1.0);
            let square = style.get("shape_bbox").and_then(|v| v.as_str()) == Some("square");
            let tb = TypeBox { scale, square, aspect: 1.0 };
            if !tb.is_identity() {
                out.insert(node_type.clone(), tb);
            }
        }
    }
    let glyphs = doc.get("2d_render_glyph_types");
    let aspects = glyphs.and_then(|g| g.get("aspect")).and_then(|v| v.as_object());
    if let Some(types) = glyphs.and_then(|g| g.get("types")).and_then(|v| v.as_array()) {
        for t in types.iter().filter_map(|v| v.as_str()) {
            // A type that also declares shape geometry keeps it: the explicit
            // per-style declaration is the more specific statement.
            out.entry(t.to_string())
                .or_insert_with(|| glyph_box().with_aspect(aspect_of(aspects, t)));
        }
    }
    // the sheets: the datamodel's aspect when it has one, else the declared fact
    for (t, fallback) in SHEET_TYPES_PENDING {
        let aspect = aspects
            .and_then(|m| m.get(*t))
            .map(|_| aspect_of(aspects, t))
            .unwrap_or(*fallback);
        out.entry((*t).to_string()).or_insert_with(|| glyph_box().with_aspect(aspect));
    }
    out
}

/// The declared aspect of one glyph, or 1.0 (square) when it declares none.
///
/// Guarded, because an aspect of 0 or a negative number would collapse the box to
/// nothing and a huge one would let a glyph swallow its neighbours: a malformed
/// value falls back to square rather than to a shape nobody can click.
fn aspect_of(aspects: Option<&serde_json::Map<String, serde_json::Value>>, key: &str) -> f64 {
    aspects
        .and_then(|m| m.get(key))
        .and_then(|v| v.as_f64())
        .filter(|a| *a >= 0.2 && *a <= 5.0)
        .unwrap_or(1.0)
}

/// The aspect table, for the callers that resolve a glyph per NODE (a `dtc_kind`).
pub fn glyph_aspect(kind: &str) -> f64 {
    let doc: serde_json::Value = match serde_json::from_str(VISUAL_RULES_JSON) {
        Ok(v) => v,
        Err(_) => return 1.0,
    };
    let aspects = doc
        .get("2d_render_glyph_types")
        .and_then(|g| g.get("aspect"))
        .and_then(|v| v.as_object())
        .cloned();
    aspect_of(aspects.as_ref(), kind)
}

/// The table for the vendored datamodel — what every delivery uses.
pub fn type_boxes() -> TypeBoxes {
    type_boxes_from_json(VISUAL_RULES_JSON)
}

/// The box for a node type: its own if it declares one, else the default.
pub fn box_for(boxes: &TypeBoxes, node_type: &str, w: f64, h: f64) -> (f64, f64) {
    match boxes.get(node_type) {
        Some(tb) => tb.apply(w, h),
        None => (w, h),
    }
}

/// The box for a NODE: its type's, unless the node itself carries a glyph.
///
/// `glyph_by_data` is the per-node escape hatch EM2 needs for the DTC profile
/// (`data.dtc_kind`): those nodes draw a glyph although their type does not say
/// so, and a node drawn as a glyph must get the glyph's square box or the connect
/// handle drifts away from it again.
///
/// The node's own glyph WINS over the type table, because it is the more specific
/// statement — and in practice the only types it applies to (`link`,
/// `dtc_process`) declare no box geometry at all.
pub fn box_for_node(
    boxes: &TypeBoxes,
    node_type: &str,
    glyph_kind: Option<&str>,
    w: f64,
    h: f64,
) -> (f64, f64) {
    if let Some(kind) = glyph_kind {
        // the kind names the drawing, so the kind also names its aspect (EM3);
        // every DTC glyph is square today, so this is 1.0 in practice — the
        // mechanism is here so a non-square kind does not need a code change
        return glyph_box().with_aspect(glyph_aspect(kind)).apply(w, h);
    }
    box_for(boxes, node_type, w, h)
}

/// MICRO-PT3 (E.D. 5–6 Dec 2026) · the box of a node drawn as a SYMBOL whose
/// size depends on how many things it gathers — the pattern
/// (`node_styles.FunctionalUnitNodeGroup.pattern`): a circle of radius
/// `base + per_sqrt_member · √n` clamped to `[min, max]`, `n` = the sources of
/// `members_edge` into the node, at the top centre of a box `label_band` taller
/// (its name under it) and at least `min_width` wide (room for the name).
///
/// Read from the visual rules like every other box (`canvas_box`): no type and
/// no number is written here. Until PT3 a pattern took the default 90×32 box and
/// the canvas stretched its circle into an ellipse over it, the same for every
/// pattern whatever its members.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PatternBox {
    pub members_edge: String,
    pub base: f64,
    pub per_sqrt_member: f64,
    pub min: f64,
    pub max: f64,
    pub label_band: f64,
    pub min_width: f64,
}

impl PatternBox {
    /// The radius of the circle for `n` members (+ sub-patterns).
    pub fn radius(&self, n: usize) -> f64 {
        (self.base + self.per_sqrt_member * (n as f64).sqrt()).clamp(self.min, self.max)
    }
    /// `(w, h)` of the box for `n` members.
    pub fn apply(&self, n: usize) -> (f64, f64) {
        let d = 2.0 * self.radius(n);
        (d.max(self.min_width), d + self.label_band)
    }
}

/// `node_type` → its pattern box, for the types whose style declares one.
pub type PatternBoxes = BTreeMap<String, PatternBox>;

/// Parse the pattern boxes out of a visual-rules document. A style counts only
/// when it declares BOTH `pattern.radius` and `pattern.canvas_box.members_edge`
/// (a malformed number falls back to nothing, never to a box nobody can click).
pub fn pattern_boxes_from_json(json: &str) -> PatternBoxes {
    let mut out = PatternBoxes::new();
    let Ok(doc) = serde_json::from_str::<serde_json::Value>(json) else { return out };
    let Some(styles) = doc.get("node_styles").and_then(|v| v.as_object()) else { return out };
    for (node_type, entry) in styles {
        let Some(p) = entry.get("pattern") else { continue };
        let (Some(r), Some(cb)) = (p.get("radius"), p.get("canvas_box")) else { continue };
        let Some(edge) = cb.get("members_edge").and_then(|v| v.as_str()) else { continue };
        let num = |v: &serde_json::Value, k: &str| v.get(k).and_then(|x| x.as_f64()).filter(|x| x.is_finite());
        let (Some(base), Some(per), Some(min), Some(max)) =
            (num(r, "base"), num(r, "per_sqrt_member"), num(r, "min"), num(r, "max")) else { continue };
        if !(min > 0.0 && max >= min && max <= 500.0) {
            continue;
        }
        out.insert(node_type.clone(), PatternBox {
            members_edge: edge.to_string(),
            base,
            per_sqrt_member: per,
            min,
            max,
            label_band: num(cb, "label_band").filter(|x| *x >= 0.0 && *x <= 200.0).unwrap_or(0.0),
            min_width: num(cb, "min_width").filter(|x| *x >= 0.0 && *x <= 2000.0).unwrap_or(0.0),
        });
    }
    out
}

/// The table for the vendored datamodel.
pub fn pattern_boxes() -> PatternBoxes {
    pattern_boxes_from_json(VISUAL_RULES_JSON)
}

/// Per node id, the box of every node whose type has a pattern box: its
/// members counted on the graph (every source of the members edge into it).
pub fn pattern_sizes(
    boxes: &PatternBoxes,
    graph: &crate::model::Graph,
) -> std::collections::HashMap<String, (f64, f64)> {
    let mut out = std::collections::HashMap::new();
    if boxes.is_empty() {
        return out;
    }
    let mut count: std::collections::HashMap<(&str, &str), usize> = std::collections::HashMap::new();
    for e in &graph.edges {
        *count.entry((e.edge_type.as_str(), e.target.as_str())).or_insert(0) += 1;
    }
    for n in &graph.nodes {
        if let Some(pb) = boxes.get(n.node_type.as_str()) {
            let k = count.get(&(pb.members_edge.as_str(), n.id.as_str())).copied().unwrap_or(0);
            out.insert(n.id.clone(), pb.apply(k));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pattern_box_follows_the_rules_and_its_members() {
        let boxes = pattern_boxes();
        let pb = boxes.get("FunctionalUnitNodeGroup").expect("the pattern declares its canvas box");
        assert_eq!(pb.members_edge, "is_in_functional_unit");
        // no member: the minimum circle (r 14), the name's width
        assert_eq!(pb.apply(0), (pb.min_width.max(28.0), 28.0 + pb.label_band));
        // 26 members (the stores of the castle): r = 12 + 2.4·√26 ≈ 24.2
        let (w, h) = pb.apply(26);
        assert!((h - pb.label_band - 2.0 * (12.0 + 2.4 * 26f64.sqrt())).abs() < 1e-9);
        assert!(w >= h - pb.label_band);
        // clamped: a pattern of a thousand members is not a planet
        assert_eq!(pb.apply(10_000).1, 72.0 + pb.label_band);
        // a type without a pattern has none
        assert!(boxes.get("US").is_none());
    }

    #[test]
    fn a_pattern_box_needs_radius_and_edge() {
        let j = r#"{"node_styles":{"P":{"pattern":{"radius":{"base":12,"per_sqrt_member":2,"min":14,"max":36}}},
                   "Q":{"pattern":{"radius":{"base":12,"per_sqrt_member":2,"min":14,"max":36},"canvas_box":{"members_edge":"m"}}}}}"#;
        let b = pattern_boxes_from_json(j);
        assert!(b.get("P").is_none());
        assert_eq!(b.get("Q").unwrap().apply(0), (28.0, 28.0));
    }

    #[test]
    fn the_vendored_rules_are_readable_and_declare_br() {
        let boxes = type_boxes();
        // BR is the type EM1 exists for. If this fails, either the vendored copy
        // moved or the visual rules stopped declaring the marker's geometry —
        // both are worth failing a build over, because the alternative is a
        // 90×32 click target around a 22 px rhombus.
        let br = boxes.get("BR").expect("BR must declare a box in em_visual_rules");
        assert_eq!(br.scale, 0.7);
        assert!(br.square);
    }

    #[test]
    fn a_square_box_takes_the_smaller_side() {
        let (w, h) = TypeBox { scale: 0.7, square: true, aspect: 1.0 }.apply(90.0, 32.0);
        assert_eq!((w, h), (22.4, 22.4));
        // and never grows: 32*0.7 = 22.4 < 90*0.7 = 63
        assert!(w <= 90.0 && h <= 32.0);
    }

    #[test]
    fn an_undeclared_type_keeps_the_default_box() {
        let boxes = type_boxes();
        assert_eq!(box_for(&boxes, "US", 90.0, 32.0), (90.0, 32.0));
        assert_eq!(box_for(&boxes, "not_a_type", 90.0, 32.0), (90.0, 32.0));
    }

    #[test]
    fn scale_alone_does_not_square_the_box() {
        let (w, h) = TypeBox { scale: 0.5, square: false, aspect: 1.0 }.apply(90.0, 32.0);
        assert_eq!((w, h), (45.0, 16.0));
    }

    #[test]
    fn the_glyph_types_get_a_square_box_the_same_way_br_does() {
        let boxes = type_boxes();
        // EM2: every type the renderer draws as a centred glyph must be square,
        // so the right edge of the box IS the right edge of the glyph and the
        // connect handle lands on it. `extractor` is E.D.'s reported case.
        for t in ["extractor", "combiner", "author", "license", "narrative"] {
            let tb = boxes
                .get(t)
                .unwrap_or_else(|| panic!("{t} must be a declared glyph type"));
            assert!(tb.square, "{t} must have a HEIGHT-DRIVEN box");
            assert_eq!(tb.scale, 1.0, "{t} is full size — only BR shrinks");
            // the height is the node height for all of them; the width is the
            // height × the declared aspect (EM3), which is 1.0 for the square ones
            assert_eq!(box_for(&boxes, t, 90.0, 32.0).1, 32.0);
        }
        // the two genuinely square ones still come out 32×32
        for t in ["extractor", "combiner"] {
            assert_eq!(box_for(&boxes, t, 90.0, 32.0), (32.0, 32.0));
        }
    }

    #[test]
    fn the_types_with_custom_geometry_stay_rectangular() {
        let boxes = type_boxes();
        // `property` is a bracketed text annotation: squaring it would crush the
        // text it exists to carry. US and the two voids are shapes, not glyphs.
        // (`document` left this list with SHIFT-A fase 5: see the next test.)
        for t in ["property", "US", "USN", "USNt"] {
            assert_eq!(
                box_for(&boxes, t, 90.0, 32.0),
                (90.0, 32.0),
                "{t} must keep the default rectangular box"
            );
        }
    }

    #[test]
    fn the_document_sheet_takes_the_em3_box() {
        // SHIFT-A fase 5 · the same height as every glyph, the width from the
        // sheet's aspect — no longer 90 × 32 around the drawing. Since
        // em_visual_rules 1.6.21 the datamodel declares it (`aspect.document`
        // = 0.636, from src/2D/document.svg = the yEd palette node 35 × 55), so
        // the 0.78 fallback below is not consulted: 0.636 × 32 = 20.352.
        let boxes = type_boxes();
        let (w, h) = box_for(&boxes, "document", 90.0, 32.0);
        assert_eq!(h, 32.0, "the height is the node height, as for every glyph");
        assert!((w - 20.352).abs() < 1e-9, "0.636 × 32 = 20.352, got {w}");
        // …and the datamodel wins the day it declares the aspect
        let declared = type_boxes_from_json(
            r#"{"2d_render_glyph_types":{"types":[],"aspect":{"document":0.5}}}"#,
        );
        assert_eq!(box_for(&declared, "document", 90.0, 32.0), (16.0, 32.0));
    }

    #[test]
    fn a_node_carrying_a_dtc_kind_is_a_glyph_whatever_its_type_says() {
        let boxes = type_boxes();
        // A plain `link` is a chain drawn in its box…
        assert_eq!(box_for_node(&boxes, "link", None, 90.0, 32.0), (90.0, 32.0));
        // …the same `link` with a DTC kind draws a photograph/mesh/laser-scan
        // glyph, so it takes the glyph box even though its TYPE says nothing. All
        // eleven DTC glyphs are square after the POL4 autocrop, hence 32×32.
        assert_eq!(
            box_for_node(&boxes, "link", Some("photo"), 90.0, 32.0),
            (32.0, 32.0)
        );
    }

    #[test]
    fn the_box_width_comes_from_static_geometry_never_from_an_image() {
        // The determinism requirement, generalised in EM3: the HEIGHT is the node
        // height (a number the engine already owns) and the WIDTH is that height
        // times a STATIC aspect from the datamodel. Nothing here reads a file,
        // decodes a bitmap or asks an <img> for `naturalWidth`, so the box cannot
        // change when an icon finishes loading — the layout is identical before
        // and after the image arrives, and identical across two runs.
        let square = glyph_box();
        assert_eq!(square.apply(90.0, 32.0), (32.0, 32.0));
        assert_eq!(square.apply(120.0, 40.0), (40.0, 40.0));

        // a NON-square glyph: same height, narrower box. author was 0.875 (448/512,
        // measured on the WRONG file — the Font Awesome silhouette); em_visual_rules
        // 1.6.18 corrected it to 0.984, the pictogram's 126×128 (NIGHT-GLIFI).
        let boxes = type_boxes();
        let (w, h) = box_for(&boxes, "author", 90.0, 32.0);
        assert_eq!(h, 32.0, "the height is the node height for every glyph");
        assert!((w - 31.488).abs() < 1e-9, "0.984 × 32 = 31.488 — the width follows the drawing");
        // …and every glyph keeps the SAME height, which is E.D.'s rule
        for t in ["extractor", "author", "license", "narrative"] {
            assert_eq!(box_for(&boxes, t, 90.0, 32.0).1, 32.0);
        }

        // a malformed aspect must not collapse or explode the box
        assert_eq!(glyph_box().with_aspect(0.0).apply(90.0, 32.0).0, 0.0);
        assert_eq!(aspect_of(None, "whatever"), 1.0);
        let bad: serde_json::Map<String, serde_json::Value> =
            serde_json::from_str(r#"{"x": 0, "y": 99, "z": "wide"}"#).unwrap();
        for k in ["x", "y", "z", "absent"] {
            assert_eq!(aspect_of(Some(&bad), k), 1.0, "{k} must fall back to square");
        }
    }

    #[test]
    fn the_declared_aspects_are_the_ones_the_engine_uses() {
        // The table is data; this pins the two ends together so a datamodel edit
        // that mistypes a key shows up as a failing test and not as a wrong box.
        let boxes = type_boxes();
        for (t, expect_w) in [
            ("extractor", 32.0),   // 1.000 × 32
            ("combiner", 32.0),    // 1.000 × 32
            ("author", 31.488),    // 0.984 × 32 (was 0.875 until rules 1.6.18)
            ("author_ai", 31.488), // 0.984 × 32
            ("license", 31.264),   // 0.977 × 32
            ("embargo", 31.744),   // 0.992 × 32
            ("narrative", 31.392), // 0.981 × 32
        ] {
            let (w, h) = box_for(&boxes, t, 90.0, 32.0);
            assert!((w - expect_w).abs() < 1e-9, "{t}: width {w}, expected {expect_w}");
            assert_eq!(h, 32.0);
        }
    }

    #[test]
    fn a_malformed_or_empty_rules_file_degrades_to_uniform_boxes() {
        assert!(type_boxes_from_json("not json").is_empty());
        // an empty file keeps only the declared sheet fact (SHEET_TYPES_PENDING)
        let empty = type_boxes_from_json("{}");
        assert_eq!(empty.keys().collect::<Vec<_>>(), vec!["document"]);
        // an out-of-range scale is ignored rather than trusted
        let t = type_boxes_from_json(
            r#"{"node_styles":{"X":{"style":{"shape_scale":0}}}}"#,
        );
        assert!(!t.contains_key("X"), "a zero scale would collapse the node to nothing");
    }
}

/// G1 · the class hierarchy of the node types (`node_registry.generated.json`,
/// vendored like the visual rules and for the same reason: one table, compiled in).
const NODE_REGISTRY_JSON: &str = include_str!("../assets/node_registry.generated.json");

/// node_type → its class ancestry (the class itself first), from the registry.
fn ancestry_table() -> &'static BTreeMap<String, Vec<String>> {
    static TABLE: std::sync::OnceLock<BTreeMap<String, Vec<String>>> = std::sync::OnceLock::new();
    TABLE.get_or_init(|| {
        let mut out = BTreeMap::new();
        let Ok(doc) = serde_json::from_str::<serde_json::Value>(NODE_REGISTRY_JSON) else { return out };
        let Some(types) = doc.get("node_types").and_then(|v| v.as_object()) else { return out };
        for (class, entry) in types {
            let Some(nt) = entry.get("node_type").and_then(|v| v.as_str()) else { continue };
            let mut chain = Vec::new();
            let mut cur = Some(class.clone());
            while let Some(c) = cur {
                if chain.len() > 20 {
                    break;
                }
                cur = types.get(&c).and_then(|e| e.get("parent")).and_then(|p| p.as_str()).map(String::from);
                chain.push(c);
            }
            out.insert(nt.to_string(), chain);
        }
        out
    })
}

/// B1 (#25, E.D. 9 Oct 2026) · a SPATIAL group: a `LocationNodeGroup` (or a
/// subclass of it). The swimlane layout is a projection of TIME, and a place
/// holds units of every epoch — drawn as a container it would have to cross the
/// lanes, which the Matrix does not allow. So in the Matrix a spatial group is
/// not laid out and `is_in_location` is not a membership; whether and how to
/// show places there is a later decision. Read from the class hierarchy.
pub fn is_spatial_group(node_type: &str) -> bool {
    match ancestry_table().get(node_type) {
        Some(chain) => chain.iter().any(|c| c == "LocationNodeGroup"),
        None => node_type == "LocationNodeGroup",
    }
}

/// G1 · is a node type in the OUTER ring of the Matrix — the «Links & other»
/// ring the Matrix hides by default (`filters.ts nodeCircle` → `links_other`):
/// everything that is not a stratigraphic unit, a paradata node, a group, an
/// author / licence / embargo or an epoch. An unknown type is outer, as there.
pub fn is_outer_ring(node_type: &str) -> bool {
    let Some(chain) = ancestry_table().get(node_type) else {
        return node_type != "epoch";
    };
    !chain.iter().any(|c| {
        matches!(
            c.as_str(),
            "StratigraphicNode" | "ParadataNode" | "GroupNode" | "AuthorNode" | "LicenseNode" | "EmbargoNode" | "EpochNode"
        )
    })
}
