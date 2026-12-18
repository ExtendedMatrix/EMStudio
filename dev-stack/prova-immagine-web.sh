#!/bin/sh
# prova-immagine-web · l'immagine web di EMStudio serve DAVVERO le due pagine
#
# La forma del guasto che questa prova esiste per prendere non è «il container
# non parte»: è la PAGINA BIANCA. Una SPA servita con la `base` sbagliata
# risponde 200 con una shell che poi chiede i suoi moduli a un indirizzo che
# non esiste, e il browser non dice niente a nessuno tranne che a chi guarda.
# Un `curl /` che vede 200 lo dichiarerebbe a posto.
#
# Quindi la prova non guarda il codice di stato della shell: legge la shell,
# ESTRAE ogni riferimento che ci sta dentro, e chiede QUELLI.
#
#   1. parte con --user 12345:0 (un UID che non è nel suo /etc/passwd)
#   2. /health risponde dall'esterno
#   3. / è l'EDITOR, e /read/ è il LETTORE — due pagine, non due volte la stessa
#   4. ogni assets/… che il lettore nomina risponde 200
#   5. il testo della licenza è dentro l'immagine
#   6. (MICRO-PT60) gli indirizzi del nodo: /em/studio/ è l'EDITOR, /em/read/ è
#      il LETTORE con i suoi assets, e /em/studio, /em/read senza barra danno un
#      308 RELATIVO — così l'host fa un reverse_proxy senza riscrivere niente
#      (docs/deploy-node.md)
#
# LA MUTAZIONE: costruisci con `base: "/em/studio/"` invece che `./` e il
# punto 4 deve diventare rosso mentre 2 e 3 restano verdi — cioè la prova deve
# distinguere «serve» da «serve qualcosa che funziona».
#
set -eu
IMG="${1:-emstudio:uidtest}"
PORTA=18404
UID_FINTO=12345
QUI="$(cd "$(dirname "$0")" && pwd)"
RADICE="$(cd "$QUI/.." && pwd)"

rosse=0; verdi=0
ok()   { verdi=$((verdi+1)); printf "  \033[32m✓\033[0m %s\n" "$*"; }
male() { rosse=$((rosse+1)); printf "  \033[31m✗\033[0m %s\n" "$*"; }

printf "▶ %s  (--user %s:0)\n" "$IMG" "$UID_FINTO"

if docker run --rm --entrypoint sh "$IMG" -c "getent passwd $UID_FINTO" >/dev/null 2>&1; then
  male "$UID_FINTO esiste nel /etc/passwd dell'immagine: la prova è vuota"; exit 1
fi
ok "$UID_FINTO non esiste nel /etc/passwd dell'immagine"

u="$(docker image inspect --format '{{.Config.User}}' "$IMG")"
case "$u" in ''|*[!0-9]*) male "USER dell'immagine è «$u», non un numero";; *) ok "USER dell'immagine è il numero $u";; esac

SHA="$(shasum -a 256 "$RADICE/LICENSE" 2>/dev/null | cut -d' ' -f1 || sha256sum "$RADICE/LICENSE" | cut -d' ' -f1)"
dentro="$(docker run --rm --user "$UID_FINTO:0" --entrypoint sh "$IMG" -c 'sha256sum /licenses/LICENSE 2>/dev/null | cut -d" " -f1' || true)"
[ "$dentro" = "$SHA" ] && ok "/licenses/LICENSE c'è ed è lo stesso file del repo" \
                       || male "/licenses/LICENSE assente o diverso (dentro: ${dentro:-niente})"

c="$(docker run -d --rm --user "$UID_FINTO:0" -p "$PORTA:8080" "$IMG")"
trap 'docker rm -f "$c" >/dev/null 2>&1 || true' EXIT

i=0; vivo=no
while [ $i -lt 40 ]; do
  curl -fsS -m 2 "http://127.0.0.1:$PORTA/health" >/dev/null 2>&1 && { vivo=sì; break; }
  [ -z "$(docker ps -q -f id="$c")" ] && break
  i=$((i+1)); sleep 0.5
done
if [ "$vivo" = "sì" ]; then ok "parte e /health risponde 200 (porta $PORTA)"
else male "non risponde su /health"; docker logs "$c" 2>&1 | tail -10 | sed 's/^/      /'; exit 1; fi

# 3 · due pagine DIVERSE, riconosciute dal loro contenuto e non dallo stato
editor="$(curl -fsS -m 5 "http://127.0.0.1:$PORTA/" || true)"
lettore="$(curl -fsS -m 5 "http://127.0.0.1:$PORTA/read/" || true)"
#: e la sonda: il CORPO, non il codice. Un /health che serve l'editor con un 200
#: è una sonda che non può diventare rossa — misurato sulla prima stesura del
#: Caddyfile di questa immagine, dove l'ordine dei direttivi faceva vincere il
#: catch-all.
corpo="$(curl -fsS -m 5 "http://127.0.0.1:$PORTA/health" || true)"
[ "$corpo" = "ok" ] && ok "/health risponde col suo corpo («ok»), non con una pagina" \
                    || male "/health risponde «$(printf %s "$corpo" | head -c 40)…», non «ok»"

[ -n "$editor" ]  && ok "/ risponde con una pagina ($(printf %s "$editor" | wc -c | tr -d ' ') byte)" || male "/ non risponde"
[ -n "$lettore" ] && ok "/read/ risponde con una pagina ($(printf %s "$lettore" | wc -c | tr -d ' ') byte)" || male "/read/ non risponde"
if [ -n "$editor" ] && [ -n "$lettore" ] && [ "$editor" != "$lettore" ]; then
  ok "sono due pagine diverse (l'editor e il lettore, non due volte la stessa)"
else
  male "/ e /read/ servono la STESSA pagina"
fi

# 4 · IL PUNTO. Ogni riferimento scritto nella shell del lettore, chiesto
# davvero, con l'indirizzo che un browser userebbe: relativo alla directory da
# cui la shell è arrivata, cioè /read/.
rif="$(printf '%s' "$lettore" \
       | grep -oE '(src|href)="[^"]+"' \
       | sed -E 's/^(src|href)="//; s/"$//' \
       | grep -vE '^(https?:|data:|#|mailto:)' | sort -u)"
if [ -z "$rif" ]; then
  male "la shell del lettore non nomina nessun asset: o è inlinata o non è la shell"
else
  n=0; persi=0
  for r in $rif; do
    n=$((n+1))
    url="http://127.0.0.1:$PORTA/read/${r#./}"
    #: NON basta il codice di stato, e l'ho misurato: con un `try_files` che
    #: ricade sulla shell, un modulo mancante risponde 200 con dentro l'HTML
    #: della pagina. Il browser lo rifiuta per il MIME type e resta bianco;
    #: `curl -f` lo dichiara a posto. Quindi si guarda anche COSA è arrivato.
    ct="$(curl -s -m 5 -o /dev/null -w '%{http_code} %{content_type}' "$url")"
    case "$ct" in
      200*text/html*) persi=$((persi+1)); printf "      %s → %s  (è la SHELL, non l'asset)\n" "$ct" "$url" ;;
      200*)           : ;;
      *)              persi=$((persi+1)); printf "      %s → %s\n" "$ct" "$url" ;;
    esac
  done
  [ "$persi" -eq 0 ] && ok "tutti i $n riferimenti del lettore rispondono 200" \
                     || male "$persi riferimenti su $n NON rispondono (pagina bianca)"
fi

# 6 · gli indirizzi del NODO (MICRO-PT60). Prima di questo l'immagine serviva
# solo / e /read/, e un `handle_path /em/read/*` sull'host consegnava `/`, cioè
# l'EDITOR al posto del lettore. Qui le pagine si riconoscono dal CORPO,
# confrontato con quelle delle porte di compatibilità.
nstudio="$(curl -fsS -m 5 "http://127.0.0.1:$PORTA/em/studio/" || true)"
nread="$(curl -fsS -m 5 "http://127.0.0.1:$PORTA/em/read/?study=x" || true)"
[ -n "$nstudio" ] && [ "$nstudio" = "$editor" ] && ok "/em/studio/ è l'EDITOR" || male "/em/studio/ non è l'editor"
[ -n "$nread" ] && [ "$nread" = "$lettore" ] && ok "/em/read/?study=x è il LETTORE" || male "/em/read/?study=x non è il lettore"
for porta in studio read; do
  r="$(curl -s -m 5 -o /dev/null -D - "http://127.0.0.1:$PORTA/em/$porta" | tr -d '\r' | grep -i -E '^(HTTP|location)' | tr '\n' ' ')"
  case "$r" in
    *" 308 "*"ocation: $porta/ "*) ok "/em/$porta → 308 relativo ($porta/), il prefisso dell'host non si perde" ;;
    *) male "/em/$porta non dà il 308 relativo: $r" ;;
  esac
done
nrif="$(printf '%s' "$nread" | grep -oE '(src|href)="[^"]+"' | sed -E 's/^(src|href)="//; s/"$//' \
        | grep -vE '^(https?:|data:|#|mailto:)' | sort -u)"
np=0; nn=0
for r in $nrif; do
  nn=$((nn+1))
  ct="$(curl -s -m 5 -o /dev/null -w '%{http_code} %{content_type}' "http://127.0.0.1:$PORTA/em/read/${r#./}")"
  case "$ct" in 200*text/html*|[!2]*) np=$((np+1)); printf "      %s → /em/read/%s\n" "$ct" "${r#./}" ;; esac
done
[ "$nn" -gt 0 ] && [ "$np" -eq 0 ] && ok "tutti i $nn riferimenti del lettore rispondono 200 sotto /em/read/" \
                                   || male "$np riferimenti su $nn non rispondono sotto /em/read/"
c404="$(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORTA/em/read/assets/non-esiste.js")"
[ "$c404" = "404" ] && ok "un file che non c'è sotto /em/read/ risponde 404, non una pagina" \
                   || male "/em/read/assets/non-esiste.js risponde $c404"

printf "\n── %d verdi · %d rosse ──\n" "$verdi" "$rosse"
[ "$rosse" -eq 0 ]
