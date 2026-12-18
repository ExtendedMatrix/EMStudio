# Serving EMStudio web on a node

EMStudio web is two static pages — the **editor** (`index.html`) and the
**reader** (`reader.html` plus `assets/`) — built with a relative base (`./`),
so they work under any prefix. A StratiGraph node publishes them at:

| address       | page    |
|---------------|---------|
| `/em/studio/` | editor  |
| `/em/read/`   | reader (the study comes in `?study=` / `?emjson=`) |
| `/em/*`       | StratiGraph Server (everything else under `/em/`) |

The image (`Dockerfile`, `docker/Caddyfile`) listens on `8080` and serves:

| path in the image | page | since |
|---|---|---|
| `/em/studio/`, `/em/read/` | editor, reader | MICRO-PT60 (18 Dec 2026) |
| `/`, `/read/` | editor, reader | always (kept for compatibility) |
| `/em/studio`, `/em/read`, `/read` | `308` to the same path with a slash, **relative** (`Location: studio/`) | MICRO-PT60 |
| `/health` | `ok` | always |

A missing file is a `404`, never a `200` with some HTML: there is no SPA
fallback, on purpose (see the comment in `docker/Caddyfile`).

## Do not put `handle_path` in front of the image

`handle_path /em/read/* { reverse_proxy emstudio:8080 }` strips the whole
prefix: the image receives `/`, which is the **editor**, so `/em/read/` shows
the editor. And `/em/studio`, `/em/read` without the slash match no
`handle_path` and fall through to `/em/*`, i.e. to StratiGraph Server.
Measured on the CNR node, 18 Dec 2026. `handle_path` is right only when the
host Caddy serves the **files** itself (path c below).

Pick one of the three paths. Every block below was run with Caddy 2.11 as the
host, the image as `emstudio:8080` and a stand-in server as
`stratigraph-server:8000`, and gave: `/em/studio/` = editor,
`/em/read/?study=x` = reader, `/em/studio` and `/em/read` → `308` to the
slashed address, reader assets `200`, a missing file `404`, `/em/v1/health`
answered by the server.

## (a) The image behind the host Caddy — no rewriting (images from MICRO-PT60 on)

```caddyfile
@emstudio path /em/studio /em/studio/* /em/read /em/read/*
handle @emstudio {
	reverse_proxy emstudio:8080
}
handle_path /em/* {
	reverse_proxy stratigraph-server:8000
}
```

The path is forwarded as it is; the image knows which page each address is.
The slashless redirects are answered by the image and are relative, so a
further prefix in front of the host is not lost.

## (b) The image behind the host Caddy — with rewrites (any image, also older ones)

The snippet given to the CNR node on 18 Dec 2026. It keeps working with the
new image, which still serves `/` and `/read/`.

```caddyfile
redir /em/studio /em/studio/ 308
redir /em/read /em/read/ 308
handle_path /em/studio/* {
	reverse_proxy emstudio:8080
}
handle /em/read/* {
	uri strip_prefix /em
	reverse_proxy emstudio:8080
}
handle_path /em/* {
	reverse_proxy stratigraph-server:8000
}
```

Note the reader: strip only `/em`, so the image receives `/read/…`.

## (c) The static files in a volume, served by the host Caddy

Copy the files out of the image once per release. Nothing runs inside the
image, and the copy belongs to whoever runs `docker cp`:

```sh
docker create --name emstudio-files ghcr.io/extendedmatrix/emstudio:<tag>
docker cp emstudio-files:/srv/emstudio/. /srv/emstudio
docker rm emstudio-files
```

On an orchestrator (OpenShift, Kubernetes) the same copy is an init container
with the volume on `/out`. It works with an arbitrary UID (tested as
`--user 12345:0`): the files in the image are world-readable, and the target
only has to be writable by group 0, as an OpenShift `emptyDir` is:

```yaml
initContainers:
  - name: emstudio-files
    image: ghcr.io/extendedmatrix/emstudio:<tag>
    command: ["cp", "-R", "/srv/emstudio/.", "/out/"]
    volumeMounts: [{ name: emstudio-files, mountPath: /out }]
```

Then the host Caddy serves the folder:

```caddyfile
redir /em/studio /em/studio/ 308
redir /em/read /em/read/ 308
handle_path /em/studio/* {
	root * /srv/emstudio
	file_server {
		index index.html
	}
}
handle_path /em/read/* {
	root * /srv/emstudio
	file_server {
		index reader.html
	}
}
handle_path /em/* {
	reverse_proxy stratigraph-server:8000
}
```

`index` and no `try_files … /index.html`: with a fallback a missing module
answers `200 text/html` and the browser shows a blank page.

## Checking a node

```sh
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://<node>/em/read   # 308 …/em/read/
curl -s https://<node>/em/v1/health                                                 # the server
```

`dev-stack/prova-immagine-web.sh <image>` checks the image itself, node
addresses included.
