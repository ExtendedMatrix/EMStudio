//! MICRO-PT96 (E.D., 22 Dec 2026: «la cornice chiusa diventa un nodo e la
//! Matrix si ricompatta») · A CLOSED GROUP in the layout: a set of nodes (a
//! work's members, their parts, their paradata) leaves the drawing and ONE
//! node takes its place — the closed work — and the lanes close up around it.
//!
//! The engine is the same (`layout::compute_with_sketch`), fed the graph with
//! the group contracted, and the CURRENT arrangement as its sketch: the units
//! that stay keep their left-to-right order, the closed node stands at the
//! centre of the place its members took (in the lane of its epoch), and the
//! lanes lose the height the members needed. Nothing here is written in a
//! document: the caller keeps this layout beside the view's.
//!
//! The relations: every edge between a member and a node outside becomes an
//! edge between the closed node and that node (one per pair and direction,
//! the type of the first met); edges inside a group are gone. A node that
//! stays drawn (`keep`: a unit shared with a work still open) and is a member
//! of a closed group keeps its own edges, and the closed group takes them too
//! («ogni work tiene le proprie frecce, come se lo si leggesse da solo»),
//! but never an edge between the group and one of its own members.
//!
//! Pure and deterministic: groups in id order, edges in the graph's order.

use crate::layout::{compute_with_sketch, LayoutOptions};
use crate::model::{Edge, Graph, Layout, Node, Rect};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// One closed group: `id` is the node it becomes (a work's id), `members` the
/// nodes it takes away, `epoch` the lane it stands in (its birth), `w`×`h`
/// its box.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Collapse {
    pub id: String,
    #[serde(default)]
    pub members: Vec<String>,
    #[serde(default)]
    pub epoch: Option<String>,
    #[serde(default)]
    pub w: f64,
    #[serde(default)]
    pub h: f64,
    /// the node type the closed node is laid out as (never a pattern: its box
    /// is `w`×`h`); default «closed_group»
    #[serde(default)]
    pub node_type: Option<String>,
}

/// the relation that keeps a unit in between beside its closed group (one of
/// the engine's side-by-side relations)
pub const BESIDE_TYPE: &str = "has_same_time";

/// the node type of a closed group when the caller names none
pub const CLOSED_TYPE: &str = "closed_group";

const EPOCH_EDGES: [&str; 2] = ["has_first_epoch", "survive_in_epoch"];
const MEMBERSHIP: [&str; 5] = [
    "is_in_activity",
    "is_in_paradata_nodegroup",
    "is_in_location",
    "is_in_timebranch",
    "is_part_of",
];

/// The graph with the groups contracted, and the sketch with each closed
/// node at the centre of its members' place. `keep`: members that stay drawn.
pub fn contract(
    graph: &Graph,
    sketch: Option<&Layout>,
    groups: &[Collapse],
    keep: &BTreeSet<String>,
) -> (Graph, Option<Layout>) {
    let mut groups: Vec<&Collapse> = groups.iter().filter(|g| !g.id.is_empty()).collect();
    groups.sort_by(|a, b| a.id.cmp(&b.id));
    groups.dedup_by(|a, b| a.id == b.id);
    // member → the closed groups it is in (in id order)
    let mut of: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for g in &groups {
        for m in &g.members {
            if m != &g.id {
                of.entry(m.as_str()).or_default().push(g.id.as_str());
            }
        }
    }
    let closed_ids: BTreeSet<&str> = groups.iter().map(|g| g.id.as_str()).collect();
    let removed = |id: &str| -> bool { of.contains_key(id) && !keep.contains(id) };
    let in_group = |m: &str, g: &str| -> bool { of.get(m).map_or(false, |v| v.contains(&g)) };

    // a container (activity, paradata group, location, time branch) all of whose
    // members went into closed groups goes too: no empty box left behind
    let mut emptied: BTreeSet<&str> = BTreeSet::new();
    loop {
        let mut holds: BTreeMap<&str, (usize, usize)> = BTreeMap::new();
        for e in &graph.edges {
            let et = e.edge_type.as_str();
            if et == "is_part_of" || !MEMBERSHIP.contains(&et) || closed_ids.contains(e.target.as_str()) {
                continue;
            }
            let c = holds.entry(e.target.as_str()).or_default();
            c.0 += 1;
            if removed(&e.source) || emptied.contains(e.source.as_str()) || closed_ids.contains(e.source.as_str()) {
                c.1 += 1;
            }
        }
        let more: Vec<&str> = holds.into_iter().filter(|(k, (n, gone))| *n > 0 && n == gone && !emptied.contains(k) && !removed(k)).map(|(k, _)| k).collect();
        if more.is_empty() { break; }
        emptied.extend(more);
    }
    let mut nodes: Vec<Node> = graph
        .nodes
        .iter()
        .filter(|n| !removed(&n.id) && !closed_ids.contains(n.id.as_str()) && !emptied.contains(n.id.as_str()))
        .cloned()
        .collect();
    for g in &groups {
        nodes.push(Node {
            id: g.id.clone(),
            node_type: g.node_type.clone().unwrap_or_else(|| CLOSED_TYPE.into()),
            name: graph.nodes.iter().find(|n| n.id == g.id).and_then(|n| n.name.clone()),
            description: None,
            data: BTreeMap::new(),
        });
    }
    let alive: BTreeSet<&str> = nodes.iter().map(|n| n.id.as_str()).collect();

    // the edges: kept as they are between kept nodes; a member's relation goes
    // to its group(s); one edge per (source, target, direction) once rewired
    let mut edges: Vec<Edge> = Vec::new();
    let mut seen: BTreeSet<(String, String)> = BTreeSet::new();
    for e in &graph.edges {
        let et = e.edge_type.as_str();
        if EPOCH_EDGES.contains(&et) || MEMBERSHIP.contains(&et) {
            // a kept node keeps its epoch and its memberships; a removed one's go
            if !removed(&e.source) && !removed(&e.target)
                && alive.contains(e.source.as_str()) && alive.contains(e.target.as_str())
                && !closed_ids.contains(e.source.as_str())
            {
                edges.push(e.clone());
            }
            continue;
        }
        let reps = |id: &str| -> Vec<String> {
            let mut r: Vec<String> = Vec::new();
            if !removed(id) {
                r.push(id.to_string());
            }
            if let Some(gs) = of.get(id) {
                r.extend(gs.iter().map(|g| g.to_string()));
            }
            r
        };
        let (rs, rt) = (reps(&e.source), reps(&e.target));
        let touched = rs.len() != 1 || rt.len() != 1 || rs[0] != e.source || rt[0] != e.target;
        for s in &rs {
            for t in &rt {
                if s == t || !alive.contains(s.as_str()) || !alive.contains(t.as_str()) {
                    continue;
                }
                // a group and one of its own members: inside, not a relation
                if (closed_ids.contains(s.as_str()) && in_group(t, s))
                    || (closed_ids.contains(t.as_str()) && in_group(s, t))
                {
                    continue;
                }
                if !touched {
                    edges.push(e.clone());
                    continue;
                }
                if !seen.insert((s.clone(), t.clone())) {
                    continue;
                }
                edges.push(Edge {
                    id: format!("collapse:{s}>{t}"),
                    edge_type: e.edge_type.clone(),
                    source: s.clone(),
                    target: t.clone(),
                });
            }
        }
    }
    // a node with relations both ways to a closed group (a unit IN BETWEEN:
    // after some members, before others) stands BESIDE it: the two directed
    // edges become one side-by-side relation (no cycle through the group)
    let pair = |e: &Edge| (e.source.clone(), e.target.clone());
    let rewired: BTreeSet<(String, String)> = edges.iter().filter(|e| e.id.starts_with("collapse:")).map(pair).collect();
    let mut beside: BTreeSet<(String, String)> = BTreeSet::new();
    for (s, t) in &rewired {
        if closed_ids.contains(s.as_str()) && rewired.contains(&(t.clone(), s.clone())) {
            beside.insert((s.clone(), t.clone()));
        }
    }
    if !beside.is_empty() {
        edges.retain(|e| {
            let (s, t) = pair(e);
            !(e.id.starts_with("collapse:") && (beside.contains(&(s.clone(), t.clone())) || beside.contains(&(t, s))))
        });
        for (g, x) in &beside {
            edges.push(Edge { id: format!("collapse:{g}~{x}"), edge_type: BESIDE_TYPE.into(), source: g.clone(), target: x.clone() });
        }
    }
    for g in &groups {
        if let Some(ep) = &g.epoch {
            if alive.contains(ep.as_str()) {
                edges.push(Edge {
                    id: format!("collapse:{}@{}", g.id, ep),
                    edge_type: "has_first_epoch".into(),
                    source: g.id.clone(),
                    target: ep.clone(),
                });
            }
        }
    }

    // the sketch: the closed node at the centre of its members' boxes (those
    // in its lane, when the sketch has that lane; else all of them)
    let sketch2 = sketch.map(|s| {
        let mut l = s.clone();
        let lane = |id: &str| -> Option<(f64, f64)> {
            s.swimlanes.iter().find(|x| x.epoch_id == id).map(|x| (x.y, x.y + x.height))
        };
        for g in &groups {
            let rects: Vec<&Rect> = g.members.iter().filter_map(|m| s.positions.get(m)).collect();
            if rects.is_empty() {
                l.positions.remove(&g.id);
                continue;
            }
            let band = g.epoch.as_deref().and_then(lane);
            let inside: Vec<&Rect> = match band {
                Some((y0, y1)) => {
                    let v: Vec<&Rect> = rects.iter().copied().filter(|r| {
                        let cy = r.y + r.h / 2.0;
                        cy >= y0 && cy <= y1
                    }).collect();
                    if v.is_empty() { rects.clone() } else { v }
                }
                None => rects.clone(),
            };
            let x0 = inside.iter().map(|r| r.x).fold(f64::INFINITY, f64::min);
            let x1 = inside.iter().map(|r| r.x + r.w).fold(f64::NEG_INFINITY, f64::max);
            let y0 = inside.iter().map(|r| r.y).fold(f64::INFINITY, f64::min);
            let y1 = inside.iter().map(|r| r.y + r.h).fold(f64::NEG_INFINITY, f64::max);
            let (cx, cy) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
            l.positions.insert(g.id.clone(), Rect { x: cx - g.w / 2.0, y: cy - g.h / 2.0, w: g.w, h: g.h });
        }
        l.positions.retain(|k, _| alive.contains(k.as_str()));
        l.pinned.retain(|k| alive.contains(k.as_str()));
        l.folded_groups.retain(|k| alive.contains(k.as_str()));
        l
    });
    let g2 = Graph { nodes, edges, ..graph.clone() };
    (g2, sketch2)
}

/// The layout with the groups closed: em-core's own engine on the contracted
/// graph, the current arrangement as sketch. Every removed member is parked
/// at its (first) group's box, so a reader of positions finds it there.
pub fn compute_collapsed(
    graph: &Graph,
    opts: &LayoutOptions,
    sketch: Option<&Layout>,
    groups: &[Collapse],
    keep: &BTreeSet<String>,
) -> Layout {
    let whole = graph;
    let bare = crate::notes::without_notes(graph);   // MICRO-PT145
    let (g2, s2) = contract(&bare, sketch, groups, keep);
    let mut o = opts.clone();
    o.use_sketch = s2.is_some();
    for g in groups {
        let (w, h) = (if g.w > 0.0 { g.w } else { 150.0 }, if g.h > 0.0 { g.h } else { 40.0 });
        o.box_override.insert(g.id.clone(), (w, h));
    }
    let mut out = compute_with_sketch(&g2, &o, s2.as_ref());
    let mut sorted: Vec<&Collapse> = groups.iter().collect();
    sorted.sort_by(|a, b| a.id.cmp(&b.id));
    // the node at the centre of the place the work occupied: the layered engine
    // packs a row from its left, so a closed node alone in its row would sit at
    // the lane's left end; it slides, along its row, to where its members were
    // (in proportion to the lane's width, which closed up), never over another box
    if let Some(sk) = sketch {
        for g in &sorted {
            slide_to_place(&mut out, sk, g, keep);
        }
    }
    for g in sorted {
        let Some(r) = out.positions.get(&g.id).cloned() else { continue };
        for m in &g.members {
            if !keep.contains(m) && !out.positions.contains_key(m) {
                out.positions.insert(m.clone(), r.clone());
            }
        }
    }
    crate::notes::seat(whole, sketch, &mut out);
    out
}

/// the closed node `g` slid along its row toward the place its members took in
/// the sketch (the same fraction of the lane's width); the nearest free place
/// to that, between the boxes its row already holds
fn slide_to_place(out: &mut Layout, sketch: &Layout, g: &Collapse, keep: &BTreeSet<String>) {
    let Some(me) = out.positions.get(&g.id).cloned() else { return };
    let members: BTreeSet<&str> = g.members.iter().filter(|m| !keep.contains(*m)).map(|m| m.as_str()).collect();
    let rects: Vec<&Rect> = members.iter().filter_map(|m| sketch.positions.get(*m)).collect();
    if rects.is_empty() { return; }
    let band = |l: &Layout| -> Option<(f64, f64)> {
        g.epoch.as_deref().and_then(|e| l.swimlanes.iter().find(|x| x.epoch_id == e)).map(|x| (x.y, x.y + x.height))
    };
    let within = |r: &Rect, b: Option<(f64, f64)>| b.map_or(true, |(y0, y1)| { let c = r.y + r.h / 2.0; c >= y0 && c <= y1 });
    let (sb, ob) = (band(sketch), band(out));
    // the lane's extent before (all boxes of the lane) and after (without the node)
    let span = |it: &mut dyn Iterator<Item = &Rect>| -> Option<(f64, f64)> {
        let mut lo = f64::INFINITY;
        let mut hi = f64::NEG_INFINITY;
        for r in it { lo = lo.min(r.x); hi = hi.max(r.x + r.w); }
        if lo.is_finite() && hi > lo { Some((lo, hi)) } else { None }
    };
    let Some((s0, s1)) = span(&mut sketch.positions.values().filter(|r| within(r, sb))) else { return };
    let Some((o0, o1)) = span(&mut out.positions.iter().filter(|(k, r)| k.as_str() != g.id && within(r, ob)).map(|(_, r)| r)) else { return };
    let inside: Vec<&&Rect> = rects.iter().filter(|r| within(r, sb)).collect();
    let pool: Vec<&Rect> = if inside.is_empty() { rects.clone() } else { inside.into_iter().copied().collect() };
    let cx = (pool.iter().map(|r| r.x).fold(f64::INFINITY, f64::min) + pool.iter().map(|r| r.x + r.w).fold(f64::NEG_INFINITY, f64::max)) / 2.0;
    let f = ((cx - s0) / (s1 - s0)).clamp(0.0, 1.0);
    let want = o0 + f * (o1 - o0) - me.w / 2.0;
    // the boxes of its row: the free gaps along x
    let gap = 24.0;
    let mut busy: Vec<(f64, f64)> = out.positions.iter()
        .filter(|(k, r)| k.as_str() != g.id && !members.contains(k.as_str()) && r.y < me.y + me.h + gap / 2.0 && r.y + r.h > me.y - gap / 2.0)
        .map(|(_, r)| (r.x - gap, r.x + r.w + gap))
        .collect();
    busy.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    let free = |x: f64| busy.iter().all(|&(a, b)| x + me.w <= a || x >= b);
    let mut best = me.x;
    if free(want) {
        best = want;
    } else {
        // candidates: the edges of every busy box, the nearest to `want` that is free
        let mut cands: Vec<f64> = busy.iter().flat_map(|&(a, b)| [a - me.w, b]).filter(|&x| free(x)).collect();
        cands.push(me.x);
        cands.sort_by(|a, b| (a - want).abs().partial_cmp(&(b - want).abs()).unwrap_or(std::cmp::Ordering::Equal));
        if let Some(&x) = cands.first() { best = x; }
    }
    if let Some(r) = out.positions.get_mut(&g.id) { r.x = best; }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::layout::compute;

    fn node(id: &str, t: &str) -> Node {
        Node { id: id.into(), node_type: t.into(), name: Some(id.into()), description: None, data: BTreeMap::new() }
    }
    fn epoch(id: &str, start: f64) -> Node {
        let mut n = node(id, "EpochNode");
        n.data.insert("start_time".into(), serde_json::json!(start));
        n
    }
    fn edge(t: &str, s: &str, tg: &str) -> Edge {
        Edge { id: format!("{s}-{t}-{tg}"), edge_type: t.into(), source: s.into(), target: tg.into() }
    }
    /// two lanes; in the older one a work W of six units (W1..W6, a part P1 of
    /// W1), two units left of it (L1, L2) and two right (R1, R2); a unit TOP
    /// in the newer lane after two members, a unit MID after W1 and before W6
    fn graph() -> Graph {
        let mut nodes = vec![epoch("EP_new", 200.0), epoch("EP_old", 100.0)];
        let mut edges = Vec::new();
        for id in ["L1", "L2", "W1", "W2", "W3", "W4", "W5", "W6", "P1", "R1", "R2", "MID", "BOT"] {
            nodes.push(node(id, "US"));
            edges.push(edge("has_first_epoch", id, "EP_old"));
        }
        nodes.push(node("TOP", "US"));
        edges.push(edge("has_first_epoch", "TOP", "EP_new"));
        nodes.push(node("W", "FunctionalUnitNodeGroup"));
        for (s, t) in [("W1", "W2"), ("W2", "W3"), ("W4", "W5"), ("W5", "W6"), ("L1", "L2"), ("R1", "R2"),
                       ("TOP", "W1"), ("TOP", "W4"), ("W1", "MID"), ("MID", "W6"), ("W3", "BOT"), ("W6", "BOT")] {
            edges.push(edge("is_after", s, t));
        }
        edges.push(edge("is_part_of", "P1", "W1"));
        // an activity that holds two members only (it goes with them), one that holds L1 too (it stays)
        nodes.push(node("ACT_W", "ActivityNodeGroup"));
        nodes.push(node("ACT_MIX", "ActivityNodeGroup"));
        edges.push(edge("is_in_activity", "W2", "ACT_W"));
        edges.push(edge("is_in_activity", "W3", "ACT_W"));
        edges.push(edge("is_in_activity", "W4", "ACT_MIX"));
        edges.push(edge("is_in_activity", "L1", "ACT_MIX"));
        Graph { graph_id: "g".into(), nodes, edges, ..Default::default() }
    }
    fn closed() -> Vec<Collapse> {
        vec![Collapse {
            id: "W".into(),
            members: ["W1", "W2", "W3", "W4", "W5", "W6", "P1"].iter().map(|s| s.to_string()).collect(),
            epoch: Some("EP_old".into()),
            w: 180.0,
            h: 48.0,
            node_type: None,
        }]
    }
    fn lane_h(l: &Layout, id: &str) -> f64 {
        l.swimlanes.iter().find(|x| x.epoch_id == id).map(|x| x.height).unwrap()
    }

    #[test]
    fn a_closed_group_is_one_node_and_the_lane_closes_up() {
        let g = graph();
        let opts = LayoutOptions::default();
        let open = compute(&g, &opts);
        let shut = compute_collapsed(&g, &opts, Some(&open), &closed(), &BTreeSet::new());
        let w = &shut.positions["W"];
        assert_eq!((w.w, w.h), (180.0, 48.0), "the closed node has the caller's box");
        assert!(lane_h(&shut, "EP_old") < lane_h(&open, "EP_old"),
                "the lane is lower: {} vs {}", lane_h(&shut, "EP_old"), lane_h(&open, "EP_old"));
        // the members are parked on the closed node
        for m in ["W1", "W6", "P1"] {
            assert_eq!((shut.positions[m].x, shut.positions[m].y), (w.x, w.y));
        }
        // the closed node stands in its epoch's lane
        let ln = shut.swimlanes.iter().find(|x| x.epoch_id == "EP_old").unwrap();
        assert!(w.y >= ln.y && w.y + w.h <= ln.y + ln.height + 1e-6);
    }

    #[test]
    fn the_order_left_to_right_survives() {
        let g = graph();
        let opts = LayoutOptions::default();
        let open = compute(&g, &opts);
        let shut = compute_collapsed(&g, &opts, Some(&open), &closed(), &BTreeSet::new());
        let cx = |l: &Layout, id: &str| l.positions[id].x + l.positions[id].w / 2.0;
        // the units that stay keep their order among themselves
        let mut kept: Vec<&str> = vec!["L1", "L2", "R1", "R2", "MID", "BOT"];
        kept.sort_by(|a, b| cx(&open, a).partial_cmp(&cx(&open, b)).unwrap());
        let before: Vec<&str> = kept.clone();
        kept.sort_by(|a, b| cx(&shut, a).partial_cmp(&cx(&shut, b)).unwrap());
        // units on the same row may trade only when they are not on the same row
        let row = |l: &Layout, id: &str| (l.positions[id].y / 10.0).round() as i64;
        for (i, a) in before.iter().enumerate() {
            for b in &before[i + 1..] {
                if row(&open, a) == row(&open, b) && row(&shut, a) == row(&shut, b) {
                    assert!(cx(&shut, a) <= cx(&shut, b), "{a} stays left of {b}");
                }
            }
        }
    }

    #[test]
    fn the_node_sits_where_its_members_were() {
        let g = graph();
        let opts = LayoutOptions::default();
        let open = compute(&g, &opts);
        let shut = compute_collapsed(&g, &opts, Some(&open), &closed(), &BTreeSet::new());
        // the members' place, as a fraction of the lane's width, before and after
        let lane = |l: &Layout| l.swimlanes.iter().find(|x| x.epoch_id == "EP_old").map(|x| (x.y, x.y + x.height)).unwrap();
        let frac = |l: &Layout, ids: &[&str], skip: &str| {
            let (y0, y1) = lane(l);
            let all: Vec<&Rect> = l.positions.iter().filter(|(k, r)| k.as_str() != skip && r.y + r.h / 2.0 >= y0 && r.y + r.h / 2.0 <= y1).map(|(_, r)| r).collect();
            let (lo, hi) = (all.iter().map(|r| r.x).fold(f64::INFINITY, f64::min), all.iter().map(|r| r.x + r.w).fold(f64::NEG_INFINITY, f64::max));
            let m: Vec<&Rect> = ids.iter().map(|i| &l.positions[*i]).collect();
            let c = (m.iter().map(|r| r.x).fold(f64::INFINITY, f64::min) + m.iter().map(|r| r.x + r.w).fold(f64::NEG_INFINITY, f64::max)) / 2.0;
            (c - lo) / (hi - lo)
        };
        let before = frac(&open, &["W1", "W2", "W3", "W4", "W5", "W6"], "");
        let after = frac(&shut, &["W"], "W");
        assert!((before - after).abs() < 0.25, "the node at the place of its members: {before:.2} → {after:.2}");
        // and over no other box of its row
        let w = &shut.positions["W"];
        for (k, r) in &shut.positions {
            if k == "W" || closed()[0].members.contains(k) { continue; }
            let overlap = r.x < w.x + w.w && r.x + r.w > w.x && r.y < w.y + w.h && r.y + r.h > w.y;
            assert!(!overlap, "W over {k}");
        }
    }

    #[test]
    fn relations_are_rewired_once_per_unit_and_direction() {
        let g = graph();
        let (g2, _) = contract(&g, None, &closed(), &BTreeSet::new());
        let ids: BTreeSet<&str> = g2.nodes.iter().map(|n| n.id.as_str()).collect();
        assert!(!ids.contains("W1") && !ids.contains("P1") && ids.contains("W"));
        assert!(!ids.contains("ACT_W") && ids.contains("ACT_MIX"), "an activity emptied by the closing goes, a mixed one stays");
        let rel = |s: &str, t: &str| g2.edges.iter().filter(|e| e.source == s && e.target == t && e.edge_type == "is_after").count();
        assert_eq!(rel("TOP", "W"), 1, "two relations TOP → members: one line");
        assert_eq!(rel("W", "MID") + rel("MID", "W"), 0, "a unit in between: no arrow through the group");
        assert!(g2.edges.iter().any(|e| e.source == "W" && e.target == "MID" && e.edge_type == BESIDE_TYPE),
                "it stands beside the closed node");
        assert_eq!(rel("W", "BOT"), 1);
        assert!(g2.edges.iter().all(|e| e.source != e.target));
        assert!(g2.edges.iter().any(|e| e.source == "W" && e.target == "EP_old" && e.edge_type == "has_first_epoch"));
    }

    #[test]
    fn a_shared_member_stays_and_the_group_keeps_its_relations() {
        let g = graph();
        let keep: BTreeSet<String> = ["W1".to_string()].into_iter().collect();
        let (g2, _) = contract(&g, None, &closed(), &keep);
        let has = |s: &str, t: &str| g2.edges.iter().any(|e| e.source == s && e.target == t && e.edge_type == "is_after");
        assert!(g2.nodes.iter().any(|n| n.id == "W1"), "a unit of an open work too stays drawn");
        assert!(has("TOP", "W1") && has("TOP", "W"), "both keep the relation");
        assert!(has("W1", "MID"), "the kept unit keeps its own relation");
        assert!(g2.edges.iter().any(|e| e.source == "W" && e.target == "MID" && e.edge_type == BESIDE_TYPE));
        assert!(!has("W1", "W") && !has("W", "W1"), "never between a group and its member");
    }

    #[test]
    fn closing_is_deterministic() {
        let g = graph();
        let opts = LayoutOptions::default();
        let open = compute(&g, &opts);
        let a = serde_json::to_string(&compute_collapsed(&g, &opts, Some(&open), &closed(), &BTreeSet::new())).unwrap();
        for _ in 0..5 {
            let b = serde_json::to_string(&compute_collapsed(&g, &opts, Some(&open), &closed(), &BTreeSet::new())).unwrap();
            assert_eq!(a, b);
        }
        // and the order of the groups given does not matter
        let mut two = closed();
        two.push(Collapse { id: "Z".into(), members: vec!["R1".into(), "R2".into()], epoch: Some("EP_old".into()), w: 120.0, h: 40.0, node_type: None });
        let x = serde_json::to_string(&compute_collapsed(&g, &opts, Some(&open), &two, &BTreeSet::new())).unwrap();
        two.reverse();
        let y = serde_json::to_string(&compute_collapsed(&g, &opts, Some(&open), &two, &BTreeSet::new())).unwrap();
        assert_eq!(x, y);
    }

    #[test]
    fn reopening_is_the_sketch_itself() {
        // nothing is collapsed: the caller keeps the open layout (the view's)
        // and re-opening shows it unchanged — the closed layout is a copy
        let g = graph();
        let opts = LayoutOptions::default();
        let open = compute(&g, &opts);
        let before = serde_json::to_string(&open).unwrap();
        let _ = compute_collapsed(&g, &opts, Some(&open), &closed(), &BTreeSet::new());
        assert_eq!(before, serde_json::to_string(&open).unwrap());
    }
}
