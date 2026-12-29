// A FAKE node with a FAKE realm, for the checks of the page a node serves: its card, its
// auth-config, its rooms, a room's door and socket; the realm answers prompt=none from a
// session switch. No real credential, no real room. Not a check itself.
// (MICRO-PT142, check-node-start; its own file since MICRO-PT147, for check-node-page.)
// The state `st` the check turns: { alive, enforcing, auth, tokens, logouts, roomLists,
// sockets, who?: what /v1/whoami says, role?: this session's in the room }.
import fs from "node:fs";
import path from "node:path";
import { container } from "./pt109-fixture.mjs";

export const newState = (o = {}) => ({ alive: true, enforcing: true, auth: [], tokens: 0, logouts: 0, roomLists: 0, sockets: [], ...o });
export const ORIGIN = "https://nodo.test";
export const NODE = `${ORIGIN}/em`;
export const APP = `${NODE}/studio/`;
const REALM = `${ORIGIN}/realms/em-dev/protocol/openid-connect`;
export const ROOMS = [
  { room_id: "scavo-1", title: "Scavo 1", owner: "0000-0002-0000-0001", your_role: "owner" },
  { room_id: "rilievo-portico", title: "Rilievo del portico", owner: "0000-0002-0000-0009", your_role: "editor" },
];
const graph = { graph_id: "scavo-1", name: "Scavo 1", nodes: [{ id: "US1", node_type: "US", name: "US1", description: "" }], edges: [] };
const fakeJwt = (o) => `x.${Buffer.from(JSON.stringify(o)).toString("base64url")}.y`;

/** a redirect as a page that leaves (a 302 fulfilled to a navigation ends in
 *  chrome-error in the headless shell) */
const goTo = (r, url) => r.fulfill({ status: 200, headers: { "content-type": "text/html" },
  body: `<!doctype html><script>location.replace(${JSON.stringify(url)})</script>` });
/** the node and its realm; `st` is the state the check turns: session alive, enforcing */
export function fakeNode(dist, st) {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
  return async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    if (u.pathname.startsWith("/em/studio")) {
      let p = u.pathname.replace(/^\/em\/studio\/?/, "/");
      if (p === "/") p = "/index.html";
      const f = path.join(dist, path.normalize(p));
      if (!f.startsWith(dist) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
      return r.fulfill({ status: 200, headers: { "content-type": f.endsWith(".html") ? "text/html" : "text/javascript" }, body: fs.readFileSync(f) });
    }
    if (u.pathname.startsWith("/realms/")) {
      if (u.pathname.endsWith("/auth")) {
        const prompt = u.searchParams.get("prompt") || "";
        st.auth.push(prompt || "interactive");
        const back = new URL(u.searchParams.get("redirect_uri"));
        back.searchParams.set("state", u.searchParams.get("state"));
        if (prompt === "none" || st.alive) {
          if (st.alive) back.searchParams.set("code", `C-${st.auth.length}`); else back.searchParams.set("error", "login_required");
          return goTo(r, back.toString());
        }
        return r.fulfill({ status: 200, headers: { "content-type": "text/html" }, body: "<!doctype html><title>realm</title><h1>REALM LOGIN FORM</h1>" });
      }
      if (u.pathname.endsWith("/token")) {
        st.tokens++;
        return r.fulfill({ status: 200, headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({
          access_token: "AT-good", refresh_token: "RT-good", expires_in: 900, token_type: "Bearer",
          id_token: fakeJwt({ sub: "p1", name: "Prova Persona" }) }) });
      }
      if (u.pathname.endsWith("/logout")) {
        st.logouts++;
        // the WORST case: the realm keeps its session — the tab's own flag must hold
        return goTo(r, u.searchParams.get("post_logout_redirect_uri"));
      }
      return r.fulfill({ status: 404, body: "" });
    }
    const p = u.pathname.replace(/^\/em/, "");
    const auth = req.headers().authorization ?? "";
    const good = !st.enforcing || auth === "Bearer AT-good";
    const json = (status, body) => r.fulfill({ status, headers: { ...h, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (p === "/v1/health") return json(200, { service: "stratigraph-server", version: "1.6.0.dev300", auth: st.enforcing ? "keycloak" : "dev-no-auth" });
    if (p === "/v1/node") return json(200, { service: "stratigraph-server", name: "nodo-di-prova", kind: "field", profile: "node", auth: st.enforcing ? "keycloak" : "dev-no-auth" });
    if (p === "/v1/auth-config") return json(200, st.enforcing
      ? { issuer: `${ORIGIN}/realms/em-dev`, client_id: "em-console", authorization_endpoint: `${REALM}/auth`, token_endpoint: `${REALM}/token`, end_session_endpoint: `${REALM}/logout`, enforcing: true }
      : { issuer: "", client_id: "", authorization_endpoint: "", token_endpoint: "", end_session_endpoint: "", enforcing: false });
    if (p === "/v1/whoami") return good ? json(200, { ...(st.who ?? { orcid: "0000-0002-0000-0001", name: "Prova Persona" }), enforcing: st.enforcing }) : json(401, { detail: "no token" });
    if (p === "/v1/rooms") { st.roomLists++; return good ? json(200, ROOMS) : json(401, { detail: "no token" }); }
    const mOpen = /^\/v1\/rooms\/([^/]+)\/open$/.exec(p);
    if (mOpen) {
      const room = decodeURIComponent(mOpen[1]);
      const link = `stratigraph://open?server=${encodeURIComponent(NODE)}&room=${encodeURIComponent(room)}`;
      return good ? json(200, { room, server: NODE, scheme: link, web: `${NODE}/open?room=${room}`, your_role: "owner",
        tools: { emstudio: { label: "EMStudio", scheme: link, web: `${NODE}/open?room=${room}` }, blender: { label: "EMtools (Blender)", paste: link, web: `${NODE}/open?room=${room}` } } })
        : json(401, { detail: "no token" });
    }
    if (/^\/v1\/rooms\/[^/]+\/(document|members|people)$/.test(p)) return json(404, {});
    return json(404, {});
  };
}
export function relay(st) {
  return (ws) => {
    st.sockets.push(ws.url());
    const host = { tool: "stratigraph-server", file: "scavo-1", room: "scavo-1", connection_id: "c1", role: st.role ?? "owner", can_write: true };
    ws.onMessage((raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.type === "client_info") ws.send(JSON.stringify({ v: 2, type: "host_info", source: "em-server", payload: host }));
      if (m.type === "request_snapshot") ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(graph), host } }));
    });
    ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(graph), host } }));
  };
}
