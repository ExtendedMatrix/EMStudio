// MICRO valore-proprietà (E.D., 28 Oct 2026) · the value of a property in two
// places, from now on. EM's historical place is `description` (yEd/GraphML,
// the old readers); `data.value` (s3Dgraphy's `PropertyNode.value`) mirrors it.
// Every property written carries the same value in both. Exceptions: the
// `geometry` property (its `data.value` is its shape's id, the description
// stays what it is) and a `data.value` that is a bare uuid (a pointer).
//
// The same rule as s3Dgraphy's `PropertyNode` (nodes/property_node.py): at
// birth the missing place copies the other, two different → `data.value` wins;
// a later write of one rewrites the other; emptying one empties the other when
// they were aligned. `DocumentStore` applies it in `addNode`, `updateNode` and
// on opening a document (in memory: the file changes only when it is saved).
// Remote operations are not touched: their writer aligned them.
//
// MICRO-K-DEFINIZIONE-E-PASSI (E.D., 17 Nov 2026): the PropertyNode
// `definition` holds the DEFINITION in its value and the INTERPRETATION in its
// description, once the two differ — the rule bends there as in s3Dgraphy
// (`PropertyNode.interpreted`): two different texts survive birth (and the
// opening of a document); a new value carries the description only while the
// two are one; writing the description never moves the value, unless there is
// no value (the EM writer that keeps it in the description alone).
//
// MICRO-PT153 · THE VALUE AND ITS REASON (s3Dgraphy MICRO-LOS1, E.D. 29 Dec 2026:
// opening and saving takes away no word). A description that says something else
// than the value («1400 — Set by the office: to be checked.») is the reason of
// the value, on every property, and stays:
//
//   in the file                                    1400 · «1400 — a reason»
//   the value becomes 1450                         1450 · «1450 — a reason»
//   the description becomes another text           1450 · the new text
//   the description is a bare number, 1500         1500 · the reason stays
//
// Only a dash «—» parts the value at the head from its reason. A bare number
// that disagrees with the value when the file is opened is an old copy: the
// value wins. A patch that writes the same value in BOTH places is a new value,
// not a new text. check-valore-proprieta.mjs compares this file with the library.
import type { EmDocument, EmNode } from "./types";
import { hasRangeKey } from "./value-range";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** a bare uuid: a pointer to a node, not a datum */
export function isUuidPointer(v: unknown): boolean {
  return typeof v === "string" && UUID_RE.test(v.trim());
}

/** the text a value mirrors to: "" for nothing, the string of a scalar,
 *  `null` for what has no single text (an object, a list) and is not mirrored */
function asText(v: unknown): string | null {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return null;
}

const NUMBER_RE = /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i;
const number = (t: string): number | null => (NUMBER_RE.test(t) ? Number(t) : null);
/** `_same`: the two texts say the same value — equal, or one number (200, 200.0) */
function same(a: string, b: string): boolean {
  if (a.trim() === b.trim()) return true;
  const x = number(a);
  return x !== null && x === number(b);
}
/** `_reason_after`: what follows the value at the head of a text («1400 — a reason» → « — a reason»), or null */
function reasonAfter(text: string, value: string): string | null {
  if (!value || !text.startsWith(value)) return null;
  const rest = text.slice(value.length);
  return rest.trimStart().startsWith("—") ? rest : null;
}

const dataOf = (n: Partial<EmNode> | undefined): Record<string, unknown> =>
  ((n?.data ?? {}) as Record<string, unknown>);

export function isProperty(n: Partial<EmNode> | undefined): boolean {
  return n?.node_type === "property";
}

/** the geometry property keeps its two places apart; so does a property with
 *  a range (MICRO-PT144, s3Dgraphy MICRO-COL10): its value is the range, and a
 *  description copied into `data.value` would read as a second value beside it */
export function mirrorExempt(n: Partial<EmNode> | undefined): boolean {
  const t = String(dataOf(n).property_type || n?.name || "").trim().toLowerCase();
  return t === "geometry" || hasRangeKey(n as never);
}

function withValue(data: Record<string, unknown>, v: string): Record<string, unknown> {
  const d = { ...data };
  if (v === "") delete d.value;
  else d.value = v;
  return d;
}

/** the definition property: its description is its interpretation */
export function isInterpreted(n: Partial<EmNode> | undefined): boolean {
  if (!isProperty(n)) return false;
  return [String(dataOf(n).property_type ?? ""), String(n?.name ?? "")]
    .some((x) => x.trim().toLowerCase() === "definition");
}

/** `own_text`: the description when it says something of its own (why this value,
 *  an interpretation), "" when it only repeats the value */
export function ownText(n: Partial<EmNode> | undefined): string {
  const tv = asText(dataOf(n).value), td = asText(n?.description);
  if (!td || tv === "") return "";
  return tv !== null && same(tv, td) ? "" : td;
}

/** Align a property being born, in place. Returns true when it changed. */
export function alignPropertyAtBirth(n: EmNode): boolean {
  if (!isProperty(n) || mirrorExempt(n)) return false;
  const v = dataOf(n).value, d = n.description;
  if (isUuidPointer(v) || isUuidPointer(d)) return false;
  const tv = asText(v), td = asText(d);
  if (tv === null || td === null) return false;
  if (tv && td && isInterpreted(n)) return false; // a definition and its interpretation
  if (tv && td && !same(tv, td) && number(td) === null) return false; // the value, and its reason beside it
  if (tv && tv !== td) { n.description = tv; return true; }
  if (td && !tv) { n.data = withValue(dataOf(n), td); return true; }
  return false;
}

/** The patch `updateNode` must apply so the two places stay one: the patch
 *  given, completed with the other place. `before` is the node as it is. */
export function alignPropertyPatch(before: EmNode, patch: Partial<EmNode>): Partial<EmNode> {
  if (!isProperty(before)) return patch;
  const after = { ...before, ...patch } as EmNode;
  if (mirrorExempt(after)) return patch;
  const oldV = dataOf(before).value;
  const tvOld = asText(oldV), tdOld = asText(before.description);
  const wasAligned = tvOld !== null && same(tvOld, tdOld ?? "");
  const valueIn = "data" in patch, newText = asText(patch.description), newValue = asText(dataOf(patch).value);
  const valChanged = valueIn && dataOf(patch).value !== oldV;
  let descChanged = "description" in patch && patch.description !== before.description;
  if (isInterpreted(after)) {
    if (valChanged && !descChanged) {
      const nv = dataOf(after).value;
      const t = asText(nv);
      if (t === null || isUuidPointer(nv)) return patch;
      return wasAligned || !tdOld ? { ...patch, description: t } : patch;
    }
    if (descChanged && !valChanged) {
      const t = asText(patch.description);
      return t && !tvOld ? { ...patch, data: withValue(dataOf(after), t) } : patch;
    }
    return patch;
  }
  const reasoned = !!tvOld && !!tdOld && !wasAligned && !isUuidPointer(oldV);
  // the value written in both places: a value, never the end of its reason
  if (reasoned && valueIn && descChanged && newText !== null && newText === newValue) {
    const { description: _twice, ...rest } = patch;
    void _twice;
    patch = rest;
    descChanged = false;
  }
  if (valChanged) {
    const nv = dataOf(after).value;
    if (isUuidPointer(nv)) return patch;
    const t = asText(nv);
    if (t === null) return patch;
    if (descChanged && newText && number(newText) === null && !same(newText, t)) return patch; // a value and its reason, written together
    if (reasoned) {
      const reason = reasonAfter(tdOld!, tvOld!);
      return reason === null ? patch : { ...patch, description: t ? t + reason : reason.replace(/^[ —]+/, "") };
    }
    if (t) return { ...patch, description: t };
    return wasAligned ? { ...patch, description: "" } : patch;
  }
  if (descChanged) {
    // a pointer in data.value stays: the description is its own text
    if (tvOld === null || isUuidPointer(oldV) || isUuidPointer(patch.description)) return patch;
    const t = newText;
    if (t === null) return patch;
    if (t && tvOld && !same(tvOld, t)) {
      if (reasonAfter(t, tvOld) !== null) return patch;      // the same value, and now its reason
      if (reasoned) {
        if (number(t) === null || number(tvOld) === null) return patch;   // one text of its own for another
        // a bare number written where EM keeps the value: a new value, its reason stays
        const reason = reasonAfter(tdOld!, tvOld);
        return { ...patch, description: reason === null ? before.description : t + reason, data: withValue(dataOf(after), t) };
      }
    }
    if (t) return tvOld === t ? patch : { ...patch, data: withValue(dataOf(after), t) };
    return wasAligned ? { ...patch, data: withValue(dataOf(after), "") } : patch;
  }
  return patch;
}

/** Align every property of a document, in place (on opening it). The count. */
export function alignPropertyValues(doc: EmDocument): number {
  let n = 0;
  for (const node of doc.graph?.nodes ?? []) if (alignPropertyAtBirth(node)) n++;
  return n;
}

/** The properties whose two places disagree on the VALUE (geometry, pointers and
 *  reasons excluded): a bare number that is not the value. */
export function divergentProperties(doc: EmDocument): EmNode[] {
  return (doc.graph?.nodes ?? []).filter((n) => {
    if (!isProperty(n) || mirrorExempt(n) || isInterpreted(n)) return false;
    const v = dataOf(n).value;
    if (isUuidPointer(v) || isUuidPointer(n.description)) return false;
    const tv = asText(v), td = asText(n.description);
    if (tv === null || td === null) return false;
    return !same(tv, td) && (!tv || !td || number(td) !== null);
  });
}
