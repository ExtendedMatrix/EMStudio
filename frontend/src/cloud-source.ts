// MICRO-UX4 p.52–53, 58 (E.D., dev.163: «download? ma non sono connesso a
// nulla», «ma da dove?») · a file «in the cloud» is a placeholder of a CLOUD
// CLIENT of this computer (OneDrive, iCloud Drive, Dropbox, Google Drive, Box:
// «online only», «Files On-Demand»): the bridge never reads it, the client
// downloads it when asked — no node, no bucket. Which client is read from the
// file's path, the only fact the page has; the words name it.

export type CloudKind = "onedrive" | "icloud" | "dropbox" | "gdrive" | "box" | "other";

export interface CloudSource {
  kind: CloudKind;
  /** the short name for a badge: «OneDrive», «iCloud Drive» */
  short: string;
  /** with its account when the path says it: «OneDrive (CNR)» */
  label: string;
}

const SHORT: Record<CloudKind, string> = {
  onedrive: "OneDrive", icloud: "iCloud Drive", dropbox: "Dropbox", gdrive: "Google Drive", box: "Box", other: "",
};

/** The cloud client a path belongs to (macOS CloudStorage, iCloud's Mobile
 *  Documents, Windows' «OneDrive - Org» and iCloudDrive folders); `other`
 *  when the path names none (the label then is empty: the caller says «the
 *  cloud client of this computer»). */
export function cloudSourceOf(path: string): CloudSource {
  const p = String(path || "").replace(/\\/g, "/");
  const mk = (kind: CloudKind, account = ""): CloudSource =>
    ({ kind, short: SHORT[kind], label: account ? `${SHORT[kind]} (${account})` : SHORT[kind] });
  let m = /\/Library\/CloudStorage\/([^/]+)\//.exec(p);
  if (m) {
    const dir = m[1];
    let x = /^OneDrive-?(.*)$/i.exec(dir);
    if (x) return mk("onedrive", x[1] && !/^personal$/i.test(x[1]) ? x[1] : "");
    x = /^GoogleDrive-?(.*)$/i.exec(dir);
    if (x) return mk("gdrive", x[1] ?? "");
    if (/^Dropbox/i.test(dir)) return mk("dropbox", (/^Dropbox-?(.+)$/i.exec(dir)?.[1]) ?? "");
    if (/^Box/i.test(dir)) return mk("box");
    return { kind: "other", short: dir, label: dir };
  }
  if (/\/Library\/Mobile Documents\//.test(p) || /\/iCloud ?Drive\//i.test(p)) return mk("icloud");
  m = /\/OneDrive(?: - ([^/]+))?\//i.exec(p);
  if (m) return mk("onedrive", m[1] ?? "");
  if (/\/Dropbox(?: \([^/]+\))?\//i.test(p)) return mk("dropbox");
  if (/\/Google ?Drive\//i.test(p)) return mk("gdrive");
  return { kind: "other", short: "", label: "" };
}

/** The clients of a list of paths, each once, in the order met. */
export function cloudSourcesOf(paths: readonly string[]): CloudSource[] {
  const out: CloudSource[] = [];
  for (const p of paths) {
    const s = cloudSourceOf(p);
    if (!out.some((x) => x.label === s.label)) out.push(s);
  }
  return out;
}
