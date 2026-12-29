/**
 * MICRO-PT149 · the day of a person's act (a note, a proposal, a source given, a
 * record): the day HERE, `YYYY-MM-DD`. `toISOString()` gives the day in Greenwich:
 * between midnight and one (two in summer) in Italy, what was done was dated
 * yesterday. A leaf module: it imports nothing.
 */
export function localDay(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
