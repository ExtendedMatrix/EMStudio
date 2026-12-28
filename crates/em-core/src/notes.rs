//! MICRO-PT145 (E.D., 28 Dec 2026) · the working notes (`CommentNode`).
//!
//! A note is a box of text laid OVER the matrix: it takes no lane, no group and
//! no room. The engine lays the graph out without the notes
//! (`without_notes`), then puts each one back (`seat`): beside the node it was
//! beside, at the same offset; a note never placed goes in the first free spot
//! around the node it is about. So the units are where they would be with no
//! notes at all, byte for byte.

use crate::model::{Graph, Layout, Rect};
use std::borrow::Cow;
use std::collections::BTreeSet;

/// s3Dgraphy `notes.NOTE_TYPE` / `notes.ABOUT`
const NOTE_TYPE: &str = "comment";
const ABOUT: &str = "is_about";
/// the box of a note nobody has sized (`frontend/src/notes.ts` NOTE_BOX)
pub const NOTE_W: f64 = 190.0;
pub const NOTE_H: f64 = 84.0;
const GAP: f64 = 18.0;

pub fn is_note(node_type: &str) -> bool {
    node_type == NOTE_TYPE
}

/// The graph the layout reads: no note, no edge of a note. The same graph when
/// it has none.
pub fn without_notes(graph: &Graph) -> Cow<'_, Graph> {
    let ids: BTreeSet<&str> =
        graph.nodes.iter().filter(|n| is_note(&n.node_type)).map(|n| n.id.as_str()).collect();
    if ids.is_empty() {
        return Cow::Borrowed(graph);
    }
    let mut g = graph.clone();
    g.nodes.retain(|n| !is_note(&n.node_type));
    g.edges.retain(|e| !ids.contains(e.source.as_str()) && !ids.contains(e.target.as_str()));
    Cow::Owned(g)
}

fn overlaps(a: &Rect, b: &Rect) -> bool {
    a.x < b.x + b.w + GAP / 2.0
        && b.x < a.x + a.w + GAP / 2.0
        && a.y < b.y + b.h + GAP / 2.0
        && b.y < a.y + a.h + GAP / 2.0
}

/// The first free spot around `at` for a box w × h: right, left, above, below,
/// then the same farther; right of it when nothing is free.
/// (`frontend/src/notes.ts` `freeBeside` is the same walk.)
fn free_beside(at: &Rect, w: f64, h: f64, taken: &[Rect]) -> Rect {
    for k in 0..12 {
        let d = GAP + k as f64 * 40.0;
        for (x, y) in [
            (at.x + at.w + d, at.y),
            (at.x - w - d, at.y),
            (at.x, at.y - h - d),
            (at.x, at.y + at.h + d),
        ] {
            let r = Rect { x, y, w, h };
            if !taken.iter().any(|t| overlaps(&r, t)) {
                return r;
            }
        }
    }
    Rect { x: at.x + at.w + GAP, y: at.y, w, h }
}

/// Put the notes of `graph` in `out`, a layout computed without them.
pub fn seat(graph: &Graph, sketch: Option<&Layout>, out: &mut Layout) {
    let notes: Vec<&crate::model::Node> =
        graph.nodes.iter().filter(|n| is_note(&n.node_type)).collect();
    if notes.is_empty() {
        return;
    }
    let ids: BTreeSet<&str> = notes.iter().map(|n| n.id.as_str()).collect();
    let mut taken: Vec<Rect> = out.positions.values().cloned().collect();
    let empty = std::collections::BTreeMap::new();
    let was = sketch.map(|s| &s.positions).unwrap_or(&empty);
    // the notes that have a place first: a new one goes around them
    let mut fresh: Vec<(&str, f64, f64)> = Vec::new();
    for n in &notes {
        let id = n.id.as_str();
        // locked by the hand: where it is, whatever moves
        if let Some(r) = was.get(id).filter(|_| sketch.is_some_and(|s| s.pinned.iter().any(|p| p == id))) {
            taken.push(r.clone());
            out.positions.insert(id.to_string(), r.clone());
            continue;
        }
        let anchor = sketch.and_then(|s| s.anchors.iter().find(|a| a.node == id));
        let known = |t: &str| !ids.contains(t) && out.positions.contains_key(t);
        // the node it stands by: the one written, else the first it is about
        let by = anchor
            .map(|a| a.to.as_str())
            .filter(|t| known(t))
            .or_else(|| {
                graph
                    .edges
                    .iter()
                    .filter(|e| e.edge_type == ABOUT && e.source == id)
                    .map(|e| e.target.as_str())
                    .find(|t| known(t))
            });
        let size = was.get(id).filter(|r| r.w > 0.0 && r.h > 0.0);
        let (w, h) = size.map(|r| (r.w, r.h)).unwrap_or((NOTE_W, NOTE_H));
        // …else the nearest one, where it was drawn
        let by = by.or_else(|| {
            let r = was.get(id)?;
            let (cx, cy) = (r.x + r.w / 2.0, r.y + r.h / 2.0);
            let d = |q: &Rect| (q.x + q.w / 2.0 - cx).powi(2) + (q.y + q.h / 2.0 - cy).powi(2);
            was.iter()
                .filter(|(k, _)| known(k))
                .min_by(|a, b| d(a.1).partial_cmp(&d(b.1)).unwrap_or(std::cmp::Ordering::Equal))
                .map(|(k, _)| k.as_str())
        });
        let at = by.map(|b| out.positions[b].clone());
        let offset = match (by, was.get(id), anchor) {
            (Some(b), Some(r), _) if was.contains_key(b) => Some((r.x - was[b].x, r.y - was[b].y)),
            (Some(b), _, Some(a)) if a.to == b => Some((a.dx, a.dy)),
            _ => None,
        };
        let r = match (at, offset, was.get(id)) {
            (Some(p), Some((dx, dy)), _) => Rect { x: p.x + dx, y: p.y + dy, w, h },
            (None, _, Some(r)) => Rect { x: r.x, y: r.y, w, h },
            _ => {
                fresh.push((id, w, h));
                continue;
            }
        };
        taken.push(r.clone());
        out.positions.insert(id.to_string(), r);
    }
    for (id, w, h) in fresh {
        let about = graph
            .edges
            .iter()
            .filter(|e| e.edge_type == ABOUT && e.source == id)
            .find_map(|e| {
                // an epoch is a lane: the note goes at the start of it
                out.positions.get(&e.target).cloned().or_else(|| {
                    out.swimlanes
                        .iter()
                        .find(|l| l.epoch_id == e.target)
                        .map(|l| Rect { x: 0.0, y: l.y + GAP, w: 0.0, h: 0.0 })
                })
            });
        // about nothing: left of the drawing, from the top
        let at = about.unwrap_or(Rect { x: -GAP, y: 0.0, w: 0.0, h: 0.0 });
        let r = free_beside(&at, w, h, &taken);
        taken.push(r.clone());
        out.positions.insert(id.to_string(), r);
    }
}

#[cfg(test)]
mod tests {
    use crate::layout::{compute_with_sketch, LayoutOptions};
    use crate::model::{Edge, Graph, Node, Rect};

    fn node(id: &str, t: &str) -> Node {
        Node { id: id.into(), node_type: t.into(), ..Default::default() }
    }
    fn edge(t: &str, s: &str, tg: &str) -> Edge {
        Edge { id: format!("{s}_{t}_{tg}"), edge_type: t.into(), source: s.into(), target: tg.into() }
    }
    fn graph(notes: bool) -> Graph {
        let mut g = Graph {
            graph_id: "g".into(),
            nodes: vec![node("E", "EpochNode"), node("a", "US"), node("b", "US"), node("act", "ActivityNodeGroup")],
            edges: vec![
                edge("has_first_epoch", "a", "E"),
                edge("has_first_epoch", "b", "E"),
                edge("is_after", "a", "b"),
                edge("is_in_activity", "a", "act"),
            ],
            ..Default::default()
        };
        if notes {
            g.nodes.insert(0, node("n1", "comment"));
            g.nodes.push(node("n2", "comment"));
            g.nodes.push(node("n3", "comment"));
            g.edges.push(edge("is_about", "n1", "a"));
            g.edges.push(edge("is_about", "n1", "act"));
            g.edges.push(edge("is_about", "n2", "E"));
        }
        g
    }

    #[test]
    fn notes_move_nothing_and_are_all_placed() {
        let opts = LayoutOptions::default();
        let bare = compute_with_sketch(&graph(false), &opts, None);
        let mut with = compute_with_sketch(&graph(true), &opts, None);
        for id in ["n1", "n2", "n3"] {
            assert!(with.positions.remove(id).is_some(), "{id} has a place");
        }
        assert_eq!(
            serde_json::to_string(&bare).unwrap(),
            serde_json::to_string(&with).unwrap(),
            "the layout is the one without notes"
        );
    }

    #[test]
    fn a_note_keeps_its_size_and_its_offset() {
        let mut opts = LayoutOptions::default();
        let g = graph(true);
        let mut sketch = compute_with_sketch(&g, &opts, None);
        let a = sketch.positions["a"].clone();
        sketch.positions.insert("n1".into(), Rect { x: a.x + 300.0, y: a.y - 50.0, w: 240.0, h: 130.0 });
        // the unit is elsewhere in the sketch: the note follows it back
        for id in ["a", "b", "act", "n1"] {
            sketch.positions.get_mut(id).unwrap().x += 1000.0;
        }
        opts.use_sketch = true;
        let out = compute_with_sketch(&g, &opts, Some(&sketch));
        let (n, a) = (&out.positions["n1"], &out.positions["a"]);
        assert_eq!((n.x - a.x, n.y - a.y, n.w, n.h), (300.0, -50.0, 240.0, 130.0));
        // …and the same again: a second run moves nothing
        let again = compute_with_sketch(&g, &opts, Some(&out));
        assert_eq!(serde_json::to_string(&again).unwrap(), serde_json::to_string(&out).unwrap());
    }

    #[test]
    fn new_notes_do_not_cover_a_unit() {
        let out = compute_with_sketch(&graph(true), &LayoutOptions::default(), None);
        for n in ["n1", "n2", "n3"] {
            let r = &out.positions[n];
            for u in ["a", "b", "act"] {
                assert!(!super::overlaps(r, &out.positions[u]), "{n} over {u}");
            }
        }
    }
}
