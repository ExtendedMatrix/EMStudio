/**
 * MICRO-PT133 p.7 · the words of a placement's component and of its origin,
 * AGREEING: a sentence made of two labels must agree in gender and number
 * («Orientamento: non noto», «Messa in piano: non nota» — never «Orizzontamento:
 * non nota»). A language whose adjective changes with the component carries the
 * variant `gcp.origin.<origin>.<component>` (`mc.place.prior.<component>` for
 * «measured: …»); without it, the general word. One place for the bar of the
 * Space, the identity card and the control points' desk.
 */
type T = (key: string, vars?: Record<string, string>) => string;

/** the variant of `key` for `comp` when the language has one, else `key` itself */
export function agreeing(t: T, key: string, comp: string, vars?: Record<string, string>): string {
  const k = `${key}.${comp}`;
  const v = t(k, vars);
  return v && v !== k ? v : t(key, vars);
}

/** the origin of a component, in words that agree with it */
export function originWord(t: T, origin: string | null, comp: string): string {
  return agreeing(t, `gcp.origin.${origin ?? "none"}`, comp);
}

/** «measured: <sensor>», agreeing with the component */
export function measuredWord(t: T, sensor: string, comp: string): string {
  return agreeing(t, "mc.place.prior", comp, { sensor: t(`gcp.sensor.${sensor}`) });
}

/** a component's chip: «Scale: control points», a prior's sensor in brackets */
export function componentChip(t: T, comp: string, origin: string | null, sensor?: string | null): string {
  const base = `${t(`gcp.comp.${comp}`)}: ${originWord(t, origin, comp)}`;
  return sensor ? `${base} (${t(`gcp.sensor.${sensor}`)})` : base;
}
