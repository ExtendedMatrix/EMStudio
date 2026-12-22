#!/usr/bin/env python3
"""Provider-neutral seam for calling a language model, for em-bridge (N5).

**Why this lives here and not in s3Dgraphy.** s3Dgraphy is pure: no web
framework, no network, no optional heavy SDKs. That is what makes it embeddable
in Blender, in a notebook and in this bridge without dragging anything along.
A model call is network, so it lives in the bridge — which is already the local
access layer and already bundles s3Dgraphy.

**Provider-neutral.** :class:`LLMProvider` is the whole contract: one method.
Claude is the first adapter, not the interface — adding OpenAI, a local
llama.cpp, or a stub for tests means registering another adapter, never editing
a caller. (MICRO-AI1: ``openai-compatible`` is the second — Ollama, llama.cpp,
vLLM, LiteLLM, PSNC.)

**The key.** Read from the environment at call time, never persisted, never
logged, never returned in a response, and never sent to the frontend. If it is
missing the provider says so with a clear error instead of failing somewhere
deeper.

**What is sent.** Only the briefing built by
``s3dgraphy.api.build_narrative_generation_context`` — one activity, its units,
their epochs and the evidence already recorded for them. Not the whole graph,
not the file, not the user's paths. Documented in :func:`describe_payload`.
"""

from __future__ import annotations

import json
import os
import threading
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, List, Optional

import em_net

DEFAULT_TIMEOUT = 120


class LLMError(RuntimeError):
    """The provider could not produce a completion. Carries an HTTP-ish status
    so the bridge can answer 501 (not configured) apart from 502 (upstream
    failed) — the two mean very different things to whoever pressed the button.
    """

    def __init__(self, message: str, status: int = 502,
                 warning: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.status = status
        #: MICRO-AI3 · the node's warning in pieces (a 409 before a call that
        #: leaves the ecosystem: external, model, provider, embargo_holders)
        self.warning = warning
        #: MICRO-PT101 · the question for the PERSON (a 409 the consents of
        #: this request do not cover): what the page's window shows, and the
        #: consent it sends back after «Send» (``consent_request``)
        self.consent: Optional[Dict[str, Any]] = None


class LLMProvider:
    """One call: turn a system instruction, a prompt and a context into text.

    Implementations must not mutate the context, must not log the key, and must
    raise :class:`LLMError` rather than leaking a transport exception.
    """

    #: shown in responses and logs so a reader knows what wrote a draft
    name = "abstract"
    model = ""
    #: MICRO-AI1 · `sovereign` (ecosystem infrastructure AND validated — only a
    #: node's switchboard can say so), `unvalidated`, `external`, `local`
    sovereignty = "external"

    def generate(self, system: str, prompt: str,
                 context: Dict[str, Any]) -> str:
        raise NotImplementedError


# ── registry ──────────────────────────────────────────────────────────────────

_PROVIDERS: Dict[str, Callable[..., LLMProvider]] = {}


def register_provider(name: str):
    def _wrap(factory: Callable[..., LLMProvider]):
        _PROVIDERS[name] = factory
        return factory
    return _wrap


def available_providers() -> List[str]:
    return sorted(_PROVIDERS)


def get_provider(name: Optional[str] = None, **opts) -> LLMProvider:
    """Build the requested provider, or the one the environment selects.

    Selection order: the explicit argument, then ``EM_LLM_PROVIDER``, then
    ``claude``. Nothing is hard-wired at a call site.
    """
    key = (name or os.environ.get("EM_LLM_PROVIDER") or "claude").strip()
    factory = _PROVIDERS.get(key)
    if factory is None:
        raise LLMError(
            f"unknown LLM provider '{key}'; available: "
            f"{', '.join(available_providers()) or 'none'}", status=400)
    return factory(**opts)


# ── where the key comes from ──────────────────────────────────────────────────
#
# Two sources, and they exist because the two ways of running EMStudio have
# different places to keep a secret:
#
#   * **desktop** — the OS keychain, injected into this process's environment
#     when the Tauri shell spawns it. Persistent, and this process only ever
#     sees it as `$ANTHROPIC_API_KEY`.
#   * **browser dev** — no keychain to write to, so the user pastes the key and
#     it lives HERE, in a module variable, for as long as this process does.
#     Nothing writes it to disk, to a log, or back down the wire.
#
# The session key wins when both are set: it is the one the user just typed, so
# it is the one they meant. Neither is ever readable from outside — there is no
# endpoint that returns a key, only one that says whether there is one.

_SESSION_KEY: str = ""
#: MICRO-PL15 · the key the shell put in the environment, taken out of it at
#: start (`take_env_key`): Python run in this process (the console, a plugin)
#: must not find it by printing os.environ
_ENV_KEY: str = ""


def take_env_key() -> bool:
    """Move `$ANTHROPIC_API_KEY` from the environment into this module."""
    global _ENV_KEY
    global _OPENAI_ENV_KEY
    _ENV_KEY = (os.environ.pop("ANTHROPIC_API_KEY", "") or "").strip() or _ENV_KEY
    # MICRO-AI1 · the OpenAI-compatible endpoint's own key, the same way
    _OPENAI_ENV_KEY = (os.environ.pop("EM_LLM_OPENAI_API_KEY", "") or "").strip() or _OPENAI_ENV_KEY
    return bool(_ENV_KEY)


def _env_key() -> str:
    return _ENV_KEY or os.environ.get("ANTHROPIC_API_KEY", "").strip()


def set_session_key(key: str) -> None:
    """Hold a key in memory for this process's lifetime. Not persisted."""
    global _SESSION_KEY
    _SESSION_KEY = (key or "").strip()


def clear_session_key() -> None:
    global _SESSION_KEY
    _SESSION_KEY = ""


def api_key_source() -> str:
    """`session` | `env` | `none` — never the key."""
    if _SESSION_KEY:
        return "session"
    if _env_key():
        return "env"
    return "none"


def resolve_api_key() -> str:
    """The key to use, session first. Returns "" when there is none.

    Read at CALL time, not at construction: in dev the user can paste a key
    into a bridge that is already running, and a provider built a moment
    earlier must still see it.
    """
    return _SESSION_KEY or _env_key()


# ── Claude (Anthropic) — the first adapter ────────────────────────────────────

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
#: The default is a **Sonnet**, not an Opus (E.D., 2026-08-02). The task is
#: rule-simple — the template supplies the structure, the model supplies the
#: prose, and a named human is the final gate before anything counts as
#: endorsed. Paying Opus rates for a draft somebody must read anyway is not a
#: quality decision, it is a habit. Opus stays selectable per request via
#: `EM_LLM_MODEL` or the `model` argument, and this is the ONLY place the name
#: is written.
DEFAULT_CLAUDE_MODEL = "claude-sonnet-5"


@register_provider("claude")
class ClaudeProvider(LLMProvider):
    """Anthropic Messages API over plain urllib.

    No SDK on purpose: one POST with a JSON body does not justify a dependency
    in a bridge that has to stay installable next to Blender's Python.
    """

    name = "claude"

    def __init__(self, model: Optional[str] = None,
                 max_tokens: int = 1200, timeout: int = DEFAULT_TIMEOUT,
                 api_key: Optional[str] = None):
        self.model = model or os.environ.get("EM_LLM_MODEL",
                                             DEFAULT_CLAUDE_MODEL)
        self.max_tokens = max_tokens
        self.timeout = timeout
        # An explicit key wins; otherwise resolved at call time, so a key
        # pasted after this provider was built is still picked up.
        self._api_key = api_key or ""

    def generate(self, system: str, prompt: str,
                 context: Dict[str, Any]) -> str:
        api_key = self._api_key or resolve_api_key()
        if not api_key:
            raise LLMError(
                "no API key: paste one in EMStudio's Settings (AI provider), "
                "or export ANTHROPIC_API_KEY before starting em-bridge. "
                "It is read at call time and never written to disk.",
                status=501)
        body = json.dumps({
            "model": self.model,
            "max_tokens": self.max_tokens,
            "system": system,
            "messages": [{
                "role": "user",
                "content": f"{prompt}\n\n<context>\n"
                           f"{json.dumps(context, ensure_ascii=False, indent=2)}"
                           f"\n</context>",
            }],
        }).encode("utf-8")
        request = urllib.request.Request(
            ANTHROPIC_URL, data=body, method="POST",
            headers={
                "content-type": "application/json",
                "anthropic-version": ANTHROPIC_VERSION,
                "x-api-key": api_key,
            })
        try:
            with em_net.urlopen(request, timeout=self.timeout) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = ""
            try:
                detail = exc.read().decode("utf-8")[:400]
            except Exception:  # pragma: no cover - defensive
                pass
            # The key never appears in this message: only the status and the
            # provider's own text, which does not echo credentials.
            raise LLMError(f"Anthropic returned {exc.code}: {detail}",
                           status=502) from None
        except urllib.error.URLError as exc:
            raise LLMError(f"could not reach Anthropic: {em_net.reason(exc)}",
                           status=502) from None

        parts = [c.get("text", "") for c in payload.get("content", [])
                 if c.get("type") == "text"]
        text = "".join(parts).strip()
        if not text:
            raise LLMError("the model returned no text", status=502)
        return text


# ── an OpenAI-compatible endpoint — Ollama, llama.cpp, vLLM, LiteLLM, PSNC ─────
#
# MICRO-AI1 · the adapter that lets EMStudio WITHOUT a node use a model that
# runs locally or on a project's own infrastructure: `POST {base_url}/chat/
# completions`, the one shape those servers share. With a node, the right road
# stays the node's switchboard (`POST /v1/ask`, by role): this entry is for the
# work without one.
#
# **Sovereignty (E.D., 30 Nov 2026).** A sovereign StratiGraph model runs on
# the ecosystem's infrastructure AND is validated by whoever manages the
# models. Here, with no node, nobody validated it: so what such a model writes
# is attributed with its model, its address and «non validato» — always, even
# on localhost (running locally is not being validated). An external model is
# not forbidden, it is flagged (`sovereignty`). The Qwen family is excluded:
# naming one is refused, with a sentence that says why.

#: where the address comes from, like the key: the Settings window posts it to
#: this process (`set_endpoint`), `$EM_LLM_BASE_URL` serves a headless bridge
_ENDPOINT_URL: str = ""
#: the endpoint's OWN key, never the Anthropic one: the Anthropic key sent to
#: an arbitrary address would be a leak. Taken out of `$EM_LLM_OPENAI_API_KEY`
#: at start (`take_env_key`), never written, never logged, never returned.
_OPENAI_ENV_KEY: str = ""
OPENAI_KEY_ENV = "EM_LLM_OPENAI_API_KEY"
UNVALIDATED = "non validato"


def set_endpoint(url: str) -> str:
    """Hold the OpenAI-compatible address for this process. Returns it, as
    normalised (no trailing slash). Not a secret, so it may be shown."""
    global _ENDPOINT_URL
    _ENDPOINT_URL = (url or "").strip().rstrip("/")
    return _ENDPOINT_URL


def endpoint_url() -> str:
    return _ENDPOINT_URL or os.environ.get("EM_LLM_BASE_URL", "").strip().rstrip("/")


def _openai_key() -> str:
    return _OPENAI_ENV_KEY or os.environ.get(OPENAI_KEY_ENV, "").strip()


def is_excluded_model(model: str) -> bool:
    """The Qwen family is excluded from StratiGraph (E.D.): `qwen2.5:7b`,
    `Qwen/Qwen3-8B`, `qwq:32b`… — the name is enough to say so."""
    m = (model or "").strip().lower().rsplit("/", 1)[-1]
    return m.startswith("qwen") or m.startswith("qwq") or "/qwen" in (model or "").lower()


@register_provider("openai-compatible")
class OpenAICompatibleProvider(LLMProvider):
    """`POST {base_url}/chat/completions` over plain urllib, like Claude's.

    ``model`` — what callers read to attribute a text — is the ATTRIBUTION:
    «ministral-3:8b @ http://localhost:11434/v1 · non validato». Every caller
    already records ``provider.model`` as the author (the narrative's AI draft,
    the readings, the translations, the scouting), so the rule reaches all of
    them without touching one. The bare id sent to the server is ``model_id``.
    """

    name = "openai-compatible"
    sovereignty = "unvalidated"

    def __init__(self, model: Optional[str] = None, max_tokens: int = 1200,
                 timeout: int = DEFAULT_TIMEOUT, base_url: Optional[str] = None,
                 api_key: Optional[str] = None, **_opts):
        self.model_id = (model or os.environ.get("EM_LLM_MODEL", "")).strip()
        self.base_url = (base_url or endpoint_url() or "").strip().rstrip("/")
        self.max_tokens = max_tokens
        self.timeout = timeout
        self._api_key = api_key or ""
        if not self.base_url:
            raise LLMError(
                "no address for the OpenAI-compatible model: write it in "
                "EMStudio's Settings (AI provider), for example "
                "http://localhost:11434/v1 for Ollama.", status=501)
        if not self.base_url.startswith(("http://", "https://")):
            raise LLMError(f"the address «{self.base_url}» is not an http(s) "
                           "address", status=400)
        if not self.model_id:
            raise LLMError(
                "no model named for the OpenAI-compatible endpoint: write "
                "one in Settings (AI provider), for example ministral-3:8b.",
                status=501)
        if is_excluded_model(self.model_id):
            raise LLMError(
                f"«{self.model_id}» is a Qwen model, and the Qwen family is "
                "excluded from StratiGraph: choose another model.", status=400)
        self.model = f"{self.model_id} @ {self.base_url} · {UNVALIDATED}"

    def generate(self, system: str, prompt: str,
                 context: Dict[str, Any]) -> str:
        body = json.dumps({
            "model": self.model_id,
            "max_tokens": self.max_tokens,
            "stream": False,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user",
                 "content": f"{prompt}\n\n<context>\n"
                            f"{json.dumps(context, ensure_ascii=False, indent=2)}"
                            f"\n</context>"},
            ],
        }).encode("utf-8")
        headers = {"content-type": "application/json"}
        key = self._api_key or _openai_key()
        if key:
            headers["authorization"] = f"Bearer {key}"
        request = urllib.request.Request(
            f"{self.base_url}/chat/completions", data=body, method="POST",
            headers=headers)
        try:
            with em_net.urlopen(request, timeout=self.timeout) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = ""
            try:
                detail = exc.read().decode("utf-8")[:4000]
            except Exception:  # pragma: no cover - defensive
                pass
            low = detail.lower()
            if exc.code == 404 and "model" in low:
                raise LLMError(
                    f"the server at {self.base_url} does not have the model "
                    f"«{self.model_id}» (with Ollama: ollama pull "
                    f"{self.model_id}).", status=502) from None
            if exc.code == 404:
                raise LLMError(
                    f"{self.base_url}/chat/completions does not exist: is the "
                    "address the OpenAI-compatible one (often it ends in /v1)?",
                    status=502) from None
            if exc.code in (401, 403):
                raise LLMError(
                    f"the server at {self.base_url} refused the request "
                    f"({exc.code}): it wants a key — export {OPENAI_KEY_ENV} "
                    "before starting em-bridge.", status=502) from None
            if exc.code >= 500:
                # Ollama says «llama-server process has terminated …» when the
                # model is on disk but this server cannot load it
                try:
                    msg = json.loads(detail).get("error")
                    msg = msg.get("message") if isinstance(msg, dict) else msg
                except Exception:  # noqa: BLE001 - not JSON: the text itself
                    msg = detail
                raise LLMError(
                    f"the server at {self.base_url} could not run the model "
                    f"«{self.model_id}» ({exc.code}): "
                    f"{str(msg or '').strip()[:240]}", status=502) from None
            # the key is never in this message: status and the server's text
            raise LLMError(f"the server at {self.base_url} answered "
                           f"{exc.code}: {detail[:400]}", status=502) from None
        except urllib.error.URLError as exc:
            raise LLMError(
                f"could not reach {self.base_url} ({em_net.reason(exc)}): is "
                "the model server running?", status=502) from None
        except (TimeoutError, OSError) as exc:
            raise LLMError(f"{self.base_url} did not answer in time "
                           f"({exc})", status=502) from None
        except ValueError:
            raise LLMError(f"{self.base_url} did not answer with JSON: is it "
                           "an OpenAI-compatible server?", status=502) from None
        try:
            choice = (payload.get("choices") or [])[0]
            text = (choice.get("message") or {}).get("content") or ""
        except (IndexError, AttributeError, TypeError):
            text = ""
        if isinstance(text, list):  # some servers return content parts
            text = "".join(p.get("text", "") for p in text if isinstance(p, dict))
        text = str(text).strip()
        # small local models copy the <context> block of the user message
        # back after their answer (measured: apertus 8B, magistral 24B on a
        # translation) — it is never part of the answer, so it is cut
        cut = text.find("<context>")
        if cut > 0:
            text = text[:cut].strip()
        if not text:
            raise LLMError("the model returned no text", status=502)
        return text


# ── the models that are there — MICRO-AI2 (E.D., 22 Dec 2026) ─────────────────
#
# «Model» stops being a text to guess: given the address, EMStudio asks whoever
# answers for its list and shows it as a choice; writing by hand stays as the
# fallback. Three sources, in the order they are tried:
#
#   node    a StratiGraph node EMStudio is connected to — `GET /v1/models` with
#           the person's token: the node's manifest (id, roles, runs_at,
#           provider, licence, sovereign, note). With a node EMStudio asks by
#           ROLE (`POST /v1/ask`, the `stratigraph-node` provider below), so on
#           a field node it sees the node's local models without knowing them;
#   openai  an OpenAI-compatible provider (PSNC, vLLM, LiteLLM) — `GET
#           {base_url}/models` with the session's key; ids shown EXACTLY as they
#           arrive (PSNC tells case and `:` apart), `max_input_tokens` when there;
#   ollama  a local Ollama — `GET {base_url}/models`, else `/api/tags`.
#
# The list is asked HERE, in the bridge, never by the browser: the key does not
# leave the bridge. Qwen stays out of the list too: by name, and by what the
# server DECLARES a model derives from when it says so (LiteLLM's /model/info,
# `litellm_params.model` with `Qwen/`; Ollama's `details.family`). The excluded
# are given back apart, with the reason, to be shown last and grey — never
# dropped in silence. Each entry carries its standing: «sovereign» only when a
# node says `sovereign: true`, «signalled» for everything else.

#: the StratiGraph node this process asks (its address and the person's token),
#: handed in by the page like the endpoint's address — in memory, never written,
#: never logged, never returned
_NODE_URL: str = ""
_NODE_TOKEN: str = ""
NODE_ROLES = ("translation", "sheet_and_commands", "long_reasoning",
              "image_reading", "transcription")
LIST_TIMEOUT = 15


def set_node(url: str, token: str = "") -> str:
    """Hold the node's address and the person's token for this process."""
    global _NODE_URL, _NODE_TOKEN
    _NODE_URL = (url or "").strip().rstrip("/")
    _NODE_TOKEN = (token or "").strip()
    return _NODE_URL


def node_url() -> str:
    return _NODE_URL or os.environ.get("EM_LLM_NODE_URL", "").strip().rstrip("/")


def _node_token() -> str:
    return _NODE_TOKEN


# ── MICRO-PT101 · the person's «yes» to a third party's service ──────────────
#
# E.D., 22 Dec 2026: the yes is given by the PERSON, in a window of EMStudio,
# once per session and per service. When the node answers 409 (the role is
# covered by a service that leaves the ecosystem), the page shows the node's
# sentence — the service, where it runs, the material under embargo and who
# deposited it — with «Send» and «Cancel» (the default). A yes holds until the
# session closes, only for that node, that service and that study; when the
# list of the material under embargo changes it is asked again.
#
# The PAGE keeps the yeses (in memory) and hands them in with the request that
# needs them — on the /py/* routes, which take the bridge's secret, and on the
# AI routes only with that secret (em_bridge ``_consents_of``). Here they live
# for ONE request (a thread-local scope): no argument of em.ai, no route that
# opens one, nothing kept between requests. The match is on what the node says
# NOW: a request whose node, service, study or embargo differs is asked again.

_consent_local = threading.local()


class consent_scope:
    """The consents of one request (``given``: the page's list) and what is
    needed to match them: ``study`` (the room, else the graph's id) and
    ``material`` (what of the document is under embargo, as ids). After the
    call, ``used`` is the consent that sent it (a yes) and ``asked`` the
    question still open (the 409 nobody answered)."""

    def __init__(self, given: Any = None, study: str = "", material: Any = None):
        self.given = [g for g in (given or []) if isinstance(g, dict)]
        self.study = str(study or "")
        self.material = sorted({str(m) for m in (material or []) if str(m)})
        self.used: Optional[Dict[str, Any]] = None
        self.used_call_ref = ""
        self.asked: Optional[Dict[str, Any]] = None

    def __enter__(self) -> "consent_scope":
        self._before = getattr(_consent_local, "scope", None)
        _consent_local.scope = self
        return self

    def __exit__(self, *exc: Any) -> None:
        _consent_local.scope = self._before


def _scope() -> consent_scope:
    return getattr(_consent_local, "scope", None) or consent_scope()


def consent_request(warning: Optional[Dict[str, Any]], sentence: str) -> Dict[str, Any]:
    """What the person is asked, built from the node's 409 and this request's
    scope: ``{node, service: {model, provider, runs_at}, study, embargo:
    {holders, material}, sentence}``. The page shows it and, after «Send»,
    hands the same object back."""
    w = warning or {}
    sc = _scope()
    holders = w.get("embargo_holders") or []
    return {
        "node": node_url(),
        "service": {"model": str(w.get("model") or ""), "provider": str(w.get("provider") or ""),
                    "runs_at": str(w.get("runs_at") or w.get("provider") or "")},
        "study": str(w.get("room") or sc.study or ""),
        "embargo": {"holders": sorted({str(h) for h in holders if str(h)}),
                    "material": sorted({str(m) for m in (w.get("embargo_material") or [])} | set(sc.material))},
        "sentence": str(sentence or ""),
    }


def consent_key(c: Dict[str, Any]) -> str:
    """The identity of a yes: node, service, study, the embargo's list."""
    sv = c.get("service") or {}
    em = c.get("embargo") or {}
    return json.dumps([str(c.get("node") or "").rstrip("/"), str(sv.get("provider") or ""),
                       str(sv.get("model") or ""), str(c.get("study") or ""),
                       sorted(set(map(str, em.get("holders") or []))),
                       sorted(set(map(str, em.get("material") or [])))],
                      separators=(",", ":"), ensure_ascii=False)   # the page's JSON.stringify


def _consented(request: Dict[str, Any]) -> bool:
    key = consent_key(request)
    return any(consent_key(g) == key for g in _scope().given)


def _ask_with_consent(send: Callable[[bool], Any]) -> Any:
    """``send(accept_external)``: first without the yes; on the node's 409,
    once more WITH it only when this request carries the person's consent for
    exactly that question. Otherwise the 409 goes up with the question in
    ``LLMError.consent``."""
    try:
        return send(False)
    except LLMError as exc:
        if exc.status != 409:
            raise
        request = consent_request(exc.warning, str(exc))
        sc = _scope()
        if not _consented(request):
            sc.asked = request
            exc.consent = request
            raise
        sc.used = request
        got = send(True)
        if isinstance(got, dict):
            sc.used_call_ref = str(got.get("call_ref") or "")
        return got


def excluded_reason(model_id: str, declared: str = "", family: str = "") -> str:
    """Why an entry is out of the list, or "" when it is not. ``declared`` is
    what the server says the model is made from (LiteLLM's
    ``litellm_params.model``), ``family`` Ollama's ``details.family``."""
    if is_excluded_model(model_id):
        return "qwen-name"
    if declared and ("qwen/" in declared.lower() or is_excluded_model(declared)):
        return "qwen-declared"
    if family and family.strip().lower().startswith(("qwen", "qwq")):
        return "qwen-declared"
    return ""


def _get_json(url: str, key: str = "", timeout: int = LIST_TIMEOUT) -> Any:
    headers = {"accept": "application/json"}
    if key:
        headers["authorization"] = f"Bearer {key}"
    req = urllib.request.Request(url, method="GET", headers=headers)
    with em_net.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _list_error(exc: BaseException, address: str, url: str) -> Dict[str, Any]:
    """The sentence of a list that did not arrive — the key never in it."""
    if isinstance(exc, urllib.error.HTTPError):
        code = exc.code
        if code in (401, 403):
            return {"code": "refused", "status": code,
                    "error": f"{address} refused the list ({code}): it wants a "
                             "key or a sign-in. Write the model by hand meanwhile."}
        if code == 404:
            return {"code": "no-list", "status": code,
                    "error": f"{address} has no list of models at {url} (404). "
                             "Write the model by hand."}
        return {"code": "server", "status": code,
                "error": f"{address} answered {code} to the list of models. "
                         "Write the model by hand meanwhile."}
    if isinstance(exc, urllib.error.URLError):
        return {"code": "unreachable", "status": 0,
                "error": f"could not reach {address} ({em_net.reason(exc)}): is "
                         "the server running? Write the model by hand meanwhile."}
    if isinstance(exc, ValueError):
        return {"code": "not-json", "status": 0,
                "error": f"{address} did not answer the list with JSON. "
                         "Write the model by hand."}
    return {"code": "unreachable", "status": 0,
            "error": f"{address} did not answer in time ({type(exc).__name__}). "
                     "Write the model by hand meanwhile."}


def _entry(mid: str, **kw) -> Dict[str, Any]:
    out = {"id": mid, "roles": [], "runs_at": "", "provider": "", "licence": "",
           "sovereign": False, "standing": "signalled", "note": ""}
    out.update({k: v for k, v in kw.items() if v not in (None, "")})
    out["sovereign"] = bool(out.get("sovereign"))
    out["standing"] = "sovereign" if out["sovereign"] else "signalled"
    return out


def _split(entries: List[Dict[str, Any]]) -> Dict[str, Any]:
    keep, out = [], []
    for e in entries:
        why = excluded_reason(e["id"], e.pop("_declared", ""), e.pop("_family", ""))
        if why:
            e["excluded"] = why
            e["sovereign"] = False
            e["standing"] = "excluded"
            out.append(e)
        else:
            keep.append(e)
    return {"models": keep, "excluded": out}


def _root_of(base: str) -> str:
    """`http://h:11434/v1` → `http://h:11434` (Ollama's own API and LiteLLM's
    /model/info live beside /v1, not under it)."""
    return base[:-3] if base.endswith("/v1") else base


def _list_node(base: str) -> Dict[str, Any]:
    url = f"{base}/v1/models"
    try:
        payload = _get_json(url, _node_token())
    except Exception as exc:  # noqa: BLE001 — said with its sentence
        return {"ok": False, **_list_error(exc, base, url)}
    if not isinstance(payload, dict):
        return {"ok": False, "code": "not-json", "status": 0,
                "error": f"{base} did not answer the manifest of models."}
    entries = []
    for m in payload.get("models") or []:
        if not isinstance(m, dict) or not str(m.get("id") or "").strip():
            continue
        entries.append(_entry(
            str(m["id"]),
            roles=[str(r) for r in m.get("roles") or []],
            runs_at=str(m.get("runs_at") or ""),
            provider=str(m.get("provider") or ""),
            licence=str(m.get("licence") or m.get("license") or ""),
            sovereign=m.get("sovereign") is True,
            note=str(m.get("note") or "")))
    out = {"ok": True, **_split(entries)}
    out["roles"] = [str(r) for r in payload.get("roles") or []] or sorted(
        {r for e in out["models"] for r in e["roles"]})
    out["offered"] = bool(payload.get("offered", bool(out["models"])))
    out["problems"] = [p for p in payload.get("problems") or [] if isinstance(p, dict)]
    return out


def _list_openai(base: str, key: str) -> Dict[str, Any]:
    url = f"{base}/models"
    try:
        payload = _get_json(url, key)
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, **_list_error(exc, base, url)}
    rows = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(rows, list):
        return {"ok": False, "code": "not-json", "status": 0,
                "error": f"{base}/models is not an OpenAI-compatible list "
                         "(no `data`). Write the model by hand."}
    # what a LiteLLM says each name is made of, when it says so: best effort,
    # a server without /model/info is not an error
    declared: Dict[str, Dict[str, Any]] = {}
    for info_url in (f"{base}/model/info", f"{_root_of(base)}/model/info"):
        try:
            info = _get_json(info_url, key)
        except Exception:  # noqa: BLE001 — not a LiteLLM, or not exposed
            continue
        for row in (info.get("data") if isinstance(info, dict) else None) or []:
            if isinstance(row, dict) and row.get("model_name"):
                declared[str(row["model_name"])] = row
        break
    entries = []
    for r in rows:
        if not isinstance(r, dict) or not str(r.get("id") or "").strip():
            continue
        mid = str(r["id"])          # exactly as it arrives: case and `:` kept
        d = declared.get(mid) or {}
        params = d.get("litellm_params") or {}
        minfo = d.get("model_info") or {}
        mit = r.get("max_input_tokens") or minfo.get("max_input_tokens") \
            or r.get("max_model_len")
        e = _entry(mid, provider=str(r.get("owned_by") or ""),
                   licence=str(r.get("licence") or r.get("license") or ""))
        if isinstance(mit, (int, float)) and mit > 0:
            e["max_input_tokens"] = int(mit)
        e["_declared"] = str(params.get("model") or "")
        entries.append(e)
    return {"ok": True, **_split(entries)}


def _list_ollama(base: str) -> Dict[str, Any]:
    first = _list_openai(base, "")
    root = _root_of(base)
    url = f"{root}/api/tags"
    try:
        tags = _get_json(url)
    except Exception as exc:  # noqa: BLE001
        if first["ok"]:
            return first
        return {"ok": False, **_list_error(exc, root, url)}
    families = {}
    entries = []
    for m in (tags.get("models") if isinstance(tags, dict) else None) or []:
        if not isinstance(m, dict) or not (m.get("name") or m.get("model")):
            continue
        mid = str(m.get("name") or m.get("model"))
        det = m.get("details") or {}
        fam = " ".join([str(det.get("family") or "")] +
                       [str(f) for f in det.get("families") or []]).strip()
        families[mid] = fam
        e = _entry(mid, runs_at="local", provider="ollama")
        if det.get("parameter_size"):
            e["note"] = str(det["parameter_size"])
        e["_family"] = fam.split(" ")[0] if fam else ""
        if any(f.lower().startswith(("qwen", "qwq")) for f in fam.split()):
            e["_family"] = "qwen"
        entries.append(e)
    if first["ok"] and not entries:
        return first
    return {"ok": True, **_split(entries)}


def list_models(source: str, base_url: Optional[str] = None) -> Dict[str, Any]:
    """The models `source` offers: ``{ok, source, address, models, excluded,
    roles?, problems?}`` or ``{ok: False, source, address, code, error}``. Never
    raises for a list that does not arrive: the sentence says why, and the
    field stays writable by hand."""
    source = (source or "").strip().lower()
    if source == "node":
        base = (base_url or node_url() or "").strip().rstrip("/")
        if not base:
            return {"ok": False, "source": source, "address": "", "code": "no-node",
                    "error": "EMStudio is not connected to a StratiGraph node."}
        out = _list_node(base)
    elif source in ("openai", "ollama"):
        base = (base_url or endpoint_url() or "").strip().rstrip("/")
        if not base and source == "ollama":
            base = "http://localhost:11434/v1"
        if not base:
            return {"ok": False, "source": source, "address": "", "code": "no-address",
                    "error": "no server address: write it in Settings (AI provider)."}
        if not base.startswith(("http://", "https://")):
            return {"ok": False, "source": source, "address": base, "code": "bad-address",
                    "error": f"the address «{base}» is not an http(s) address"}
        out = _list_openai(base, _openai_key()) if source == "openai" else _list_ollama(base)
    else:
        return {"ok": False, "source": source, "address": "", "code": "bad-source",
                "error": "source is one of node, openai, ollama"}
    out.update({"source": source, "address": base})
    return out


def _role_for(context: Dict[str, Any], system: str) -> str:
    """The role a task asks the node for, read from the shape of its context
    (as echo reads it): a translation translates, a table extraction and a
    reading of a value fill a sheet, the rest is long reasoning."""
    if context.get("translation"):
        return "translation"
    if context.get("sheets") or context.get("reading"):
        return "sheet_and_commands"
    return "long_reasoning"


@register_provider("stratigraph-node")
class NodeProvider(LLMProvider):
    """`POST {node}/v1/ask` by ROLE, with the person's token: the node picks
    the model (sovereign first) and says who answered. ``model`` is either
    ``role:<role>`` (ask that role for every task), a model id the node lists
    (sent as ``model``, with the task's role), or empty (each task its role).

    ``model`` after a call is the attribution, as AI1's: «id @ node · non
    validato», «· sovrano» only when the node answers ``sovereign: true``.
    """

    name = "stratigraph-node"
    sovereignty = "node"
    model = ""

    def __init__(self, model: Optional[str] = None, timeout: int = DEFAULT_TIMEOUT,
                 base_url: Optional[str] = None, **_opts):
        self.choice = (model or "").strip()
        self.base_url = (base_url or node_url() or "").strip().rstrip("/")
        self.timeout = timeout
        if not self.base_url:
            raise LLMError("EMStudio is not connected to a StratiGraph node: "
                           "connect one (Settings ▸ Connections) or choose "
                           "another provider.", status=501)
        if not _node_token():
            raise LLMError(f"not signed in to {self.base_url}: sign in to ask "
                           "its models.", status=501)
        if self.choice and not self.choice.startswith("role:") \
                and is_excluded_model(self.choice):
            raise LLMError(
                f"«{self.choice}» is a Qwen model, and the Qwen family is "
                "excluded from StratiGraph: choose another model.", status=400)
        self.model = f"{self.choice or 'role'} @ {self.base_url} · {UNVALIDATED}"
        self.consent: Optional[str] = None

    def _send(self, body: Dict[str, Any], accept_external: bool) -> Dict[str, Any]:
        """One ``POST /v1/ask``; ``accept_external`` only from
        :func:`_ask_with_consent`, when the person said yes (MICRO-PT101)."""
        if accept_external:
            body = {**body, "accept_external": True}
        request = urllib.request.Request(
            f"{self.base_url}/v1/ask", data=json.dumps(body).encode("utf-8"),
            method="POST", headers={"content-type": "application/json",
                                    "authorization": f"Bearer {_node_token()}"})
        try:
            with em_net.urlopen(request, timeout=self.timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail: Any = ""
            try:
                detail = json.loads(exc.read().decode("utf-8")).get("detail")
            except Exception:  # noqa: BLE001
                pass
            warning = None
            if isinstance(detail, dict):
                warning = detail.get("warning") if isinstance(detail.get("warning"), dict) else None
                detail = detail.get("message") or ""
            if exc.code == 401:
                raise LLMError(f"{self.base_url} did not accept the sign-in "
                               "(401): sign in again.", status=502) from None
            # 409 is the node's question before a call that leaves the
            # ecosystem: its sentence, as it is, and its pieces
            raise LLMError(str(detail or f"{self.base_url}/v1/ask answered "
                                         f"{exc.code}"),
                           status=409 if exc.code == 409 else 502,
                           warning=warning) from None
        except urllib.error.URLError as exc:
            raise LLMError(f"could not reach {self.base_url} "
                           f"({em_net.reason(exc)})", status=502) from None
        except (TimeoutError, OSError) as exc:
            raise LLMError(f"{self.base_url} did not answer in time ({exc})",
                           status=502) from None
        except ValueError:
            raise LLMError(f"{self.base_url} did not answer with JSON",
                           status=502) from None

    def generate(self, system: str, prompt: str,
                 context: Dict[str, Any]) -> str:
        role = self.choice[5:] if self.choice.startswith("role:") \
            else _role_for(context, system)
        body: Dict[str, Any] = {"role": role, "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": f"{prompt}\n\n<context>\n"
             f"{json.dumps(context, ensure_ascii=False, indent=2)}\n</context>"}]}
        if self.choice and not self.choice.startswith("role:"):
            # MICRO-AI3 · the node reads the model chosen as `model` (AskIn,
            # stratigraph-server app/main.py): `wanted` was ignored there
            body["model"] = self.choice
        payload = _ask_with_consent(lambda accept: self._send(body, accept))
        #: MICRO-PT101 · «yes» when the person's consent sent this call
        self.consent = "yes" if _scope().used else None
        by = payload.get("answered_by") or {}
        mid = str(by.get("id") or self.choice or role)
        self.model = (f"{mid} @ {self.base_url} · "
                      f"{'sovrano' if by.get('sovereign') is True else UNVALIDATED}")
        self.answered_by = by
        text = str(payload.get("answer") or "").strip()
        cut = text.find("<context>")
        if cut > 0:
            text = text[:cut].strip()
        if not text:
            raise LLMError("the model returned no text", status=502)
        return text


# ── MICRO-AI3 · the node's doors for em.ai (ask, jobs, usage, deposit) ───────
#
# em.ai (tools/em_ai.py) is the scripting face; these are the calls. The token
# is read here, at call time, from this module's memory: it never reaches the
# caller, a result, an error sentence or a log line.

def node_connected() -> bool:
    """True when EMStudio handed this bridge a node AND a sign-in."""
    return bool(node_url() and _node_token())


def _node_call(method: str, path: str, body: Any = None, *, data: Optional[bytes] = None,
               content_type: str = "application/json",
               timeout: int = DEFAULT_TIMEOUT) -> Any:
    """One request to the node with the person's token; the parsed JSON, or
    :class:`LLMError` with the node's own sentence (and, on a 409, its
    warning in pieces)."""
    base = node_url()
    if not base:
        raise LLMError("EMStudio is not connected to a StratiGraph node.", status=501)
    if not _node_token():
        raise LLMError(f"not signed in to {base}: sign in first.", status=501)
    if data is None and body is not None:
        data = json.dumps(body).encode("utf-8")
    headers = {"accept": "application/json", "authorization": f"Bearer {_node_token()}"}
    if data is not None:
        headers["content-type"] = content_type
    request = urllib.request.Request(f"{base}{path}", data=data, method=method, headers=headers)
    try:
        with em_net.urlopen(request, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as exc:
        detail: Any = ""
        try:
            detail = json.loads(exc.read().decode("utf-8")).get("detail")
        except Exception:  # noqa: BLE001
            pass
        warning = None
        if isinstance(detail, dict):
            warning = detail.get("warning") if isinstance(detail.get("warning"), dict) else None
            detail = detail.get("message") or detail.get("sentence") or ""
        if exc.code == 401:
            raise LLMError(f"{base} did not accept the sign-in (401): sign in again.",
                           status=502) from None
        raise LLMError(str(detail or f"{base}{path} answered {exc.code}"),
                       status=exc.code if exc.code in (400, 403, 404, 409, 413, 422, 429, 503) else 502,
                       warning=warning) from None
    except urllib.error.URLError as exc:
        raise LLMError(f"could not reach {base} ({em_net.reason(exc)})", status=502) from None
    except (TimeoutError, OSError) as exc:
        raise LLMError(f"{base} did not answer in time ({exc})", status=502) from None
    except ValueError:
        raise LLMError(f"{base} did not answer with JSON", status=502) from None


def node_ask(role: str, messages: List[Dict[str, str]], *, model: str = "", room: str = "",
             job: str = "", timeout: int = DEFAULT_TIMEOUT) -> Dict[str, Any]:
    """``POST /v1/ask`` by role: the node's answer as it is (answer,
    answered_by, caveat, role, call_ref, seconds, tokens, job). Never
    ``accept_external`` of its own: the yes to a third party's service is the
    person's — sent only when the request's consent scope carries the person's
    yes for exactly the node's question (MICRO-PT101); the answer then says
    ``consent: "yes"``."""
    if model and is_excluded_model(model):
        raise LLMError(f"«{model}» is a Qwen model, and the Qwen family is "
                       "excluded from StratiGraph: choose another model.", status=400)
    body: Dict[str, Any] = {"role": role, "messages": messages}
    if model:
        body["model"] = model
    if room:
        body["room"] = room
    if job:
        body["job"] = job

    def send(accept: bool) -> Dict[str, Any]:
        return _node_call("POST", "/v1/ask", {**body, "accept_external": True} if accept else body,
                          timeout=timeout)

    got = _ask_with_consent(send)
    if _scope().used and isinstance(got, dict):
        got = {**got, "consent": "yes"}
    return got


def node_open_job(name: str, what: str = "", max_calls: int = 0,
                  max_tokens: int = 0) -> Dict[str, Any]:
    """``POST /v1/ask/jobs``: the fence of one round of work."""
    return _node_call("POST", "/v1/ask/jobs", {"name": name, "what": what,
                                               "max_calls": int(max_calls or 0),
                                               "max_tokens": int(max_tokens or 0)},
                      timeout=LIST_TIMEOUT)


def node_job(job_id: str) -> Dict[str, Any]:
    """``GET /v1/ask/jobs/{id}``: what a round has spent and what is left."""
    return _node_call("GET", f"/v1/ask/jobs/{urllib.parse.quote(job_id, safe='')}",
                      timeout=LIST_TIMEOUT)


def node_usage() -> Dict[str, Any]:
    """``GET /v1/ask/usage``: how much this person asked, of which models."""
    return _node_call("GET", "/v1/ask/usage", timeout=LIST_TIMEOUT)


def node_deposit(room: str, dtc: Dict[str, Any], name: str, payload: bytes,
                 media_type: str = "application/octet-stream") -> Dict[str, Any]:
    """``POST /v1/rooms/{room}/objects``: the record (part ``dtc``) FIRST,
    then the bytes (part ``file``), as the deposit door asks."""
    import uuid
    boundary = "em-ai-" + uuid.uuid4().hex
    safe = name.replace('"', "_").replace("\r", "_").replace("\n", "_")
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"dtc\"\r\n"
        f"Content-Type: application/json\r\n\r\n".encode("utf-8"),
        json.dumps(dtc, ensure_ascii=False).encode("utf-8"),
        f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; "
        f"filename=\"{safe}\"\r\nContent-Type: {media_type}\r\n\r\n".encode("utf-8"),
        payload,
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ]
    return _node_call("POST", f"/v1/rooms/{urllib.parse.quote(room, safe='')}/objects",
                      data=b"".join(parts),
                      content_type=f"multipart/form-data; boundary={boundary}",
                      timeout=DEFAULT_TIMEOUT)


@register_provider("echo")
class EchoProvider(LLMProvider):
    """A provider that writes a deterministic paragraph from the context.

    Not a mock hidden in the tests: a real, selectable provider
    (``EM_LLM_PROVIDER=echo``) so the whole endpoint — context building, write
    back, attribution, prompt-as-source, unendorsed state — can be exercised
    end to end with no key, no network and no cost. What it writes is obviously
    machine-made, which is the point.
    """

    name = "echo"
    model = "echo-1"
    sovereignty = "local"

    def __init__(self, **_opts):
        # Accepts and ignores whatever the caller passes (model, max_tokens…).
        # Without this, echo stops being selectable the moment an endpoint sets
        # an option — which is exactly when being able to select it matters.
        pass

    def _echo_reading(self, reading: Dict[str, Any]) -> str:
        """«Proponi con AI» with no model: the first paragraph that names the
        property (else the first with a number), quoted exactly — obviously
        machine-picked, and a real quote, so the whole path can be exercised."""
        text = str(reading.get("text") or "")
        prop = str(reading.get("property") or "").lower()
        paras = [p.strip() for p in text.split("\n") if p.strip()]
        words = [w for w in prop.replace("_", " ").split() if len(w) > 2]
        pick = next((p for p in paras if any(w in p.lower() for w in words)), None)
        pick = pick or next((p for p in paras if any(c.isdigit() for c in p)), None)
        pick = pick or (paras[0] if paras else "")
        value = ""
        for tok in pick.replace(",", ".").split():
            if any(c.isdigit() for c in tok):
                value = tok.strip(".;:")
                break
        return json.dumps({"quote": pick, "value": value, "why": "echo: first matching paragraph"})

    def generate(self, system: str, prompt: str,
                 context: Dict[str, Any]) -> str:
        # Two shapes of task reach this provider, and the context says which:
        # an extraction context carries the table's own schema (`sheets`), a
        # narrative context carries an activity. Returning prose to the
        # extraction endpoint would fail at the JSON parse and make the whole
        # Path-A wiring untestable without a key — the one thing this provider
        # exists to prevent.
        if context.get("answer_schema") is not None:
            # MICRO-AI3 · em.ai.ask(json_schema=…) with no model: a VALID
            # instance of the schema, built from the text's lines
            return json.dumps(self._echo_schema(context["answer_schema"], prompt),
                              ensure_ascii=False)
        if context.get("sheets"):
            return self._echo_table(context)
        if context.get("reading"):
            return self._echo_reading(context["reading"])
        if context.get("translation"):
            return self._echo_translation(context["translation"])
        if context.get("functional"):
            return self._echo_functional(context)
        if context.get("proxy_scouting"):
            # MICRO-LG12 · the scouting of the proxies to draw: the library's
            # own valid echo (each unit's first cited document, to_verify)
            from s3dgraphy import proxy_status
            return proxy_status.echo_reply(context)
        activity = (context.get("activity") or {}).get("name", "questa attività")
        actions = [a.get("name", "?") for a in context.get("actions") or []]
        epochs = [e.get("name", "?") for e in context.get("epochs") or []]
        bits = [f"[bozza generata] {activity}"]
        if actions:
            bits.append("comprende " + ", ".join(actions))
        if epochs:
            bits.append("collocata in " + ", ".join(epochs))
        return "; ".join(bits) + "."

    @staticmethod
    def _echo_functional(context: Dict[str, Any]) -> str:
        """MICRO-MF07 · «Proponi con l'AI» with no model: one room per activity
        (its members, by name) inside one container, every one marked «echo» —
        obviously machine-made, and a VALID reply, so the whole path (briefing
        → reply → parse → proposals → accepted with its paradata) can be
        exercised with no key. A selection with no activity: one room of the
        selected units."""
        epochs = [e.get("name") for e in context.get("epochs") or [] if e.get("name")]
        names = {u.get("name") for u in context.get("units") or []}
        rooms = []
        for i, a in enumerate(context.get("activities") or []):
            ms = [m for m in a.get("members") or [] if m in names]
            if ms:
                rooms.append({"key": f"r{i + 1}", "name": f"{a.get('name', '?')} (echo)", "scale": "room",
                              "function": "echo", "parent": "c0", "members": ms,
                              "why": f"echo: the members of the activity {a.get('name', '?')}"})
        if not rooms and names:
            rooms.append({"key": "r1", "name": "selection (echo)", "scale": "room", "function": "echo",
                          "parent": "c0", "members": sorted(n for n in names if n),
                          "why": "echo: the selected units"})
        units = [{"key": "c0", "name": "complex (echo)", "scale": "complex", "function": "echo",
                  "parent": None, "members": [], "why": "echo: one container for the rooms"}] if rooms else []
        if epochs and units:
            units[0]["epoch"] = epochs[-1] if len(epochs) > 1 else epochs[0]
        return json.dumps({"units": units + rooms})

    @staticmethod
    def _echo_schema(schema: Any, text: str, index: int = 0, name: str = "") -> Any:
        """MICRO-AI3 · an instance of a JSON Schema, obviously machine-made: an
        array takes one item per line of the text (at most 3), a string the
        enum's first value, a name-like field «echo N», any other string the
        item's line. Valid for ``em_ai.check_schema``, so a plugin's whole path
        (ask → rows → em.write) runs with no key."""
        if not isinstance(schema, dict):
            return None
        lines = [ln.strip() for ln in str(text or "").splitlines() if ln.strip()] or ["echo"]
        t = schema.get("type")
        if isinstance(t, list):
            t = next((x for x in t if x != "null"), "null")
        if "enum" in schema and schema["enum"]:
            return schema["enum"][0]
        if t == "object" or (t is None and "properties" in schema):
            props = schema.get("properties") or {}
            return {k: EchoProvider._echo_schema(v, text, index, k) for k, v in props.items()}
        if t == "array":
            n = min(3, len(lines))
            return [EchoProvider._echo_schema(schema.get("items") or {}, text, i, name) for i in range(n)]
        if t == "string":
            if any(w in name.lower() for w in ("name", "id", "label", "code")):
                return f"echo {index + 1}"
            return f"[echo] {lines[index % len(lines)][:200]}"
        if t in ("integer", "number"):
            return index
        if t == "boolean":
            return False
        return None

    @staticmethod
    def _echo_translation(job: Dict[str, Any]) -> str:
        """«Proponi con l'AI» with no model: the original, marked with the
        language it was asked into — obviously machine-made, so nobody takes
        it for a translation, and it still crosses the whole path (proposal →
        TranslationNode with ai_assisted → among the warnings → verified)."""
        return f"[{job.get('to_lang', '?')} · echo] {job.get('text', '')}"

    @staticmethod
    def _echo_table(context: Dict[str, Any]) -> str:
        """A minimal but VALID table: one unit, one epoch, and a Documents row
        per file the bridge inventoried.

        Obviously machine-made — ``ECHO_U1``, no claims invented from files it
        did not read — so nobody mistakes an echo run for an extraction, while
        still exercising every downstream step: JSON parse, ``write_em_data``,
        the importer, the graph landing in EMStudio.
        """
        documents = [
            {"ID": f"D.{index:02d}", "FILENAME": entry.get("name", ""),
             "TITLE": entry.get("name", "")}
            for index, entry in enumerate(context.get("files") or [], start=1)
        ]
        return json.dumps({
            "Units": [{"ID": "ECHO_U1", "TYPE": "US",
                       "NAME": "echo placeholder unit"}],
            "Epochs": [{"ID": "ECHO_E1", "NAME": "echo epoch",
                        "START": 0, "END": 1}],
            "Claims": [{"TARGET_ID": "ECHO_U1",
                        "PROPERTY_TYPE": "has_first_epoch",
                        "VALUE": "ECHO_E1"}],
            "Authors": [],
            "Documents": documents,
        }, ensure_ascii=False)


# ── the prompt, and what leaves the machine ───────────────────────────────────

SYSTEM_PROMPT = (
    "You are helping an archaeologist draft one chapter of a site narrative "
    "from an Extended Matrix graph. You are given a briefing: an activity, the "
    "stratigraphic units it comprises in the order they occurred, the epochs "
    "they belong to, and the evidence recorded for each. Write the chapter's "
    "opening prose in the language of the briefing. Obey the constraints "
    "given: say only what the briefing supports, keep uncertainty as "
    "uncertainty, and invent nothing. Your text will be marked as an "
    "unendorsed AI draft until a named human validates it."
)


READING_SYSTEM_PROMPT = (
    "You help an archaeologist READ a source. You are given the text of one "
    "document and the property of a stratigraphic unit they want to document. "
    "Find the ONE passage of the text that states it, copy it EXACTLY (it must "
    "be a substring of the text), and give the value it supports. Answer only "
    "with JSON: {\"quote\": \"...\", \"value\": \"...\", \"why\": \"...\"}. "
    "If the text says nothing about it, answer {\"quote\": \"\", \"value\": \"\", "
    "\"why\": \"not in this text\"}. Never invent a quote.")


TRANSLATION_SYSTEM_PROMPT = (
    "You help an archaeologist TRANSLATE one text of an Extended Matrix graph "
    "(a source, an extractor, a combiner, a description). Translate it from the "
    "language given into the language asked, faithfully: keep names, sigla "
    "(US 3014, D.04), numbers and measures as they are, keep uncertainty as "
    "uncertainty, add nothing, explain nothing. Answer with the translation "
    "only, no quotes and no preamble. It will be marked as made with AI and "
    "stay among the warnings until a named person verifies it.")


def build_translation_prompt(job: Dict[str, Any]) -> str:
    """The user message of «Proponi con l'AI» for a translation."""
    return (f"From: {job.get('from_lang', '')}\n"
            f"Into: {job.get('to_lang', '')}\n"
            f"--- TEXT ---\n{job.get('text', '')}")


def build_reading_prompt(reading: Dict[str, Any]) -> str:
    """The user message of «Proponi con AI»: the property, the unit, the text."""
    return (f"Property: {reading.get('property', '')}\n"
            f"Unit: {reading.get('unit', '')}\n"
            f"Question: {reading.get('question') or 'Which passage states it, and what value?'}\n"
            f"--- TEXT ---\n{reading.get('text', '')}")


def parse_reading_reply(text: str, source: str) -> Dict[str, Any]:
    """The model's JSON, CHECKED against the source: a quote that is not in the
    text is refused (an invented citation is worse than none). Returns
    {start, end, quote, value, why}; start = -1 when nothing was found."""
    raw = text.strip()
    if raw.startswith("```"):
        raw = raw.strip("`").split("\n", 1)[-1]
    i, j = raw.find("{"), raw.rfind("}")
    data = json.loads(raw[i:j + 1]) if i >= 0 and j > i else {}
    quote = str(data.get("quote") or "").strip()
    start = source.find(quote) if quote else -1
    if quote and start < 0:
        raise LLMError(502, "the model quoted a passage that is not in the text")
    return {"start": start, "end": start + len(quote) if start >= 0 else -1,
            "quote": quote, "value": str(data.get("value") or ""),
            "why": str(data.get("why") or "")}


def build_prompt(context: Dict[str, Any], extra: str = "") -> str:
    """The user-side prompt. Kept as a function so the exact text can be
    recorded as the prompt-source — a reader must be able to see what was
    asked, not merely that something was asked."""
    activity = (context.get("activity") or {}).get("name", "")
    lines = [f"Write the narrative opening for the activity «{activity}»."]
    constraints = context.get("constraints") or []
    if constraints:
        lines.append("Constraints:")
        lines.extend(f"- {c}" for c in constraints)
    if extra.strip():
        lines.append(f"Additional instruction from the author: {extra.strip()}")
    return "\n".join(lines)


def describe_payload(context: Dict[str, Any]) -> Dict[str, Any]:
    """What is about to be sent, in numbers — so it can be shown to the user
    before it leaves, and recorded after. Privacy is not a promise, it is an
    inventory."""
    return {
        "activity": (context.get("activity") or {}).get("id"),
        "actions": len(context.get("actions") or []),
        "epochs": len(context.get("epochs") or []),
        "sources": len(context.get("sources") or []),
        "includes": ["activity", "actions", "epochs", "evidence", "sources"],
        "excludes": ["the rest of the graph", "file paths", "credentials",
                     "anything outside the named activity"],
    }


# ── which model a task deserves ───────────────────────────────────────────────
#
# Not every call wants the same model, and the difference is not a preference:
#
#   * **narrative prose** — the template supplies the structure, the model
#     supplies sentences, and a named human reads it before it counts as
#     endorsed. A Sonnet is the right tool, and paying more for a draft somebody
#     must read anyway is a habit, not a quality decision. (This is the
#     provider's own default; no entry below.)
#   * **StratiMiner extraction** — reading unstructured excavation sources and
#     canonising them into a typed table is the opposite kind of task: long
#     inputs, a strict schema, and mistakes that are expensive to catch because
#     a plausible wrong row looks exactly like a right one. Here the frontier
#     model earns its cost.
#
#: A task with no entry gets the provider's default. Absence is the statement
#: "the default is correct for this", which is why `narrative` is not listed:
#: naming it here would fork the default into two places.
TASK_MODELS: Dict[str, str] = {
    "stratiminer": "claude-opus-5",
}


def model_for_task(task: str) -> str:
    """The model id for *task*, or ``""`` to mean "the provider's default".

    Precedence: ``EM_LLM_MODEL_<TASK>`` (an operator pinning one task), then the
    table above. Deliberately NOT falling back to the global ``EM_LLM_MODEL``:
    that variable is the provider's own default, and returning it here would
    turn "no task-specific opinion" into an explicit argument, silently
    overriding the per-task default a caller just asked for.
    """
    slug = task.strip().upper().replace("-", "_")
    pinned = os.environ.get(f"EM_LLM_MODEL_{slug}", "").strip()
    if pinned:
        return pinned
    return TASK_MODELS.get(task.strip().lower(), "")


# ── StratiMiner: extraction into the canonical table ──────────────────────────

STRATIMINER_SYSTEM_PROMPT = (
    "You are canonising archaeological source material into the Extended "
    "Matrix intermediate table. You do not build a graph and you do not decide "
    "what the stratigraphy means: you transcribe what the sources say into "
    "typed rows, keeping every claim attached to the document it came from. "
    "Invent nothing — no unit that is not described, no date that is not "
    "written, no author who is not named. When a source is unclear, leave the "
    "cell empty rather than guessing: an empty cell is a question the "
    "archaeologist can answer, a guessed one is an error they cannot see."
)


def build_stratiminer_prompt(spec: str, catalog: Dict[str, Any],
                             extra: str = "") -> str:
    """The user-side prompt for Path A: the bundled StratiMiner spec, plus the
    folder inventory, plus a JSON output contract.

    **Why the output contract is overridden here.** The spec bundled in
    s3Dgraphy (``StratiMiner_Extraction_Prompt.md``) tells the model to *save an
    em_data.xlsx*, which is right for the Cowork path — an agent with a
    filesystem writes the file itself. Over a messages API nothing can hand back
    a binary, so the same domain rules are asked for as JSON rows and em-bridge
    materialises the workbook via ``api.write_em_data``.

    The invariant is untouched by this: the model still produces only the
    **table**, never the graph. What changes is the transport of the table, not
    who is allowed to write what.
    """
    sheets = ", ".join(catalog.get("sheets") or [])
    lines = [
        "Read the sources listed below and produce the Extended Matrix "
        "intermediate table for them.",
        "",
        "OUTPUT CONTRACT — read this before the specification:",
        "Reply with a SINGLE JSON object and nothing else: no prose, no "
        "explanation, no markdown fence. Its keys are the sheet names "
        f"({sheets}); each value is an array of row objects whose keys are that "
        "sheet's column names, exactly as spelled in the specification. Use "
        "empty strings for unknown cells. Do NOT return a spreadsheet, a "
        "GraphML, or an em.json — the table is your only output; converting it "
        "into a graph is a separate, deterministic step you are not part of.",
        "",
        "COLUMN LAYOUT (authoritative — any other key is dropped):",
    ]
    for sheet, columns in (catalog.get("columns") or {}).items():
        lines.append(f"  {sheet}: {', '.join(columns)}")
    lines += [
        "",
        "SOURCES AVAILABLE:",
        f"  folder: {catalog.get('folder', '')}",
    ]
    for entry in catalog.get("files") or []:
        if entry.get("text"):
            state = " (text included below)"
        elif entry.get("note"):
            # The REASON, per file. "Not read" and "read but says nothing" lead a
            # model to opposite behaviour, and only the first justifies a
            # Documents row with no claims attached.
            state = f" (NOT read: {entry['note']})"
        else:
            state = " (not read)"
        lines.append(
            f"  - {entry.get('name', '')} "
            f"[{entry.get('kind', '?')}, {entry.get('bytes', 0)} bytes]"
            f"{state}")
    unread = [e.get("name", "") for e in (catalog.get("files") or [])
              if not e.get("text")]
    if unread:
        lines += [
            "",
            "NOTE — the following files were NOT read, so you are seeing only "
            f"their names: {', '.join(unread)}. Do not invent their contents. "
            "Record what the filenames legitimately support (a Documents row "
            "each) and leave the claims that would need their text to the "
            "archaeologist.",
        ]
    if catalog.get("pdf_text") is False:
        lines += [
            "",
            "NOTE — this build has no PDF text extractor, so no PDF in the "
            "folder has been read at all. If the folder is mostly PDFs, say so "
            "in your reply rather than producing a table built from filenames: "
            "a thin table that looks complete is worse than an explicit "
            "'the sources were not readable here'.",
        ]
    for entry in catalog.get("files") or []:
        if entry.get("text"):
            lines += ["", f"--- {entry['name']} ---", entry["text"]]
    if extra.strip():
        lines += ["", f"Additional instruction from the author: {extra.strip()}"]
    lines += ["", "SPECIFICATION:", spec]
    return "\n".join(lines)


def parse_stratiminer_reply(text: str) -> Dict[str, Any]:
    """Pull the sheets object out of a model reply.

    Tolerates the two things models do to JSON even when told not to: wrapping
    it in a ``` fence, and prefacing it with a sentence. Anything else raises
    :class:`LLMError` with the reply's opening characters attached — a parse
    failure the user cannot see the cause of is worse than no feature.
    """
    raw = (text or "").strip()
    if raw.startswith("```"):
        raw = raw.split("\n", 1)[-1]
        if raw.rstrip().endswith("```"):
            raw = raw.rstrip()[:-3]
    start, end = raw.find("{"), raw.rfind("}")
    if start == -1 or end <= start:
        raise LLMError(
            f"the model did not return a JSON object; reply began: "
            f"{raw[:200]!r}", status=502)
    try:
        parsed = json.loads(raw[start:end + 1])
    except json.JSONDecodeError as exc:
        raise LLMError(
            f"the model's JSON did not parse ({exc}); reply began: "
            f"{raw[:200]!r}", status=502) from None
    if not isinstance(parsed, dict):
        raise LLMError("the model returned JSON that is not an object",
                       status=502)
    return parsed
