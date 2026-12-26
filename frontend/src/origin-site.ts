/**
 * MICRO-PT127 p.4 · THE NAME OF THE SITE A MODEL COMES FROM.
 *
 * s3Dgraphy 1.6.92 (MICRO-RIP4) declares `ResourceNode.properties.origin_site`
 * (`em_json: data.origin_site`, `rdf: em:originSite`): the site of the Heritage
 * Digital Twin a resource was taken from, as that place names it — written only
 * when known, never a default, never the own site. Until then EMStudio kept the
 * name only for the session (MICRO-PT123: «Di un altro sito» when not known).
 *
 * The field is READ FROM THE DATAMODEL (invariant 1): while the vendored copy
 * (`assets/s3Dgraphy_node_datamodel.json`) does not declare it, nothing is
 * written — the Inspector still reads a `data.origin_site` another tool wrote.
 * The day `sync-datamodels.sh` brings 1.6.92 in, the writing starts by itself:
 * since MICRO-PT128 the vendored copy is 1.6.93 (s3Dgraphy 1.6.0.dev245) and it
 * is written, read by s3Dgraphy and read back (check-pt127).
 */
import nodeDatamodel from "./assets/s3Dgraphy_node_datamodel.json";

type Dm = { reference_nodes?: { ResourceNode?: { properties?: Record<string, { em_json?: string } | undefined> } } };

/** the key under `data` the datamodel declares for the site's name, or null
 *  when the datamodel given (the vendored one by default) does not know it */
export function originSiteField(dm: unknown = nodeDatamodel): string | null {
  const p = (dm as Dm)?.reference_nodes?.ResourceNode?.properties?.origin_site;
  const path = typeof p?.em_json === "string" ? p.em_json : "";
  const m = /^data\.([A-Za-z_][\w]*)$/.exec(path);
  return m ? m[1] : null;
}

/** the site's name a resource carries (`data.origin_site`), trimmed; "" when none */
export function originSiteOf(data: Record<string, unknown> | null | undefined): string {
  const v = data?.origin_site;
  return typeof v === "string" ? v.trim() : "";
}

/** what to add to a new resource's `data`: the name of the site, only when the
 *  datamodel declares the field, the name is known and the site is another one */
export function originSiteData(site: string | null | undefined, other: boolean, dm: unknown = nodeDatamodel): Record<string, string> {
  const field = originSiteField(dm);
  const name = (site ?? "").trim();
  return field && name && other ? { [field]: name } : {};
}
