# Parlare con i modelli da EM Python (`em.ai`)

*MICRO-AI3 e MICRO-PT101, 22 dicembre 2026. Fonte in inglese: [em-ai.md](em-ai.md).*

`em.ai` fa parte di `em` **1.3.0** (`em.API_VERSION`): è un nome pubblico nuovo.

`em.ai` permette a uno script della console Python di EMStudio, o a un plugin,
di chiedere a un modello linguistico **senza un client proprio, senza una
chiave e senza scrivere nel grafo per conto suo**. È nato perché StratiMiner
(Luca Dini, CNR-ILC) possa nascere come estensione di EMStudio. Qualunque altra
estensione lo usa allo stesso modo.

Cinque regole valgono sempre:

- **Il plugin chiede, il bridge chiama.** Il token del nodo e le chiavi dei
  fornitori restano nel bridge di EMStudio. Nessun risultato, errore o `repr`
  li porta. Un plugin che usa `em.ai` non dichiara **nessun permesso
  `network`**.
- **Un plugin dichiara `models`.** `em.ai.ask`, `em.ai.job` ed
  `em.ai.deposit` chiedono il permesso `models` nei `[code.permissions]` del
  manifesto; la finestra di fiducia lo dice: «può mandare testo ai modelli
  linguistici». Senza, la chiamata è rifiutata con una frase
  (`code: "no_models_permission"`). `em.ai.sources()` ed `em.ai.models()`
  restano liberi, e il codice della persona (la console, lo Script Editor)
  non ha bisogno di permessi. A un plugin che aggiunge `models` più tardi la
  fiducia si richiede, come per ogni altro permesso.
- **Il «sì» a un servizio di terzi è della persona** (vedi sotto): nessun
  argomento di `em.ai`, niente che un plugin o uno script possa chiamare lo
  dà.
- **La famiglia Qwen non si chiede mai.** Compare in `em.ai.models()` con
  `standing: "excluded"` e la sua ragione. Se uno script nomina un modello
  Qwen, `em.ai.ask` lo rifiuta.
- **Da `em.ai` non si scrive niente.** Ciò che un modello produce arriva nel
  grafo come un `em.write` dello script o del plugin: un passo di annulla,
  oppure una **proposta** quando la sessione è legata a una stanza del nodo. Il
  DTC di quell'atto nomina il modello, dove ha girato e la sua ricevuta, senza
  codice in più: l'ospite tiene le chiamate del giro. **Quello che un modello
  scrive in una stanza resta una proposta**, fuori dal file salvato, finché
  una persona non l'accetta.

s3Dgraphy resta puro. Si limita a *dichiarare* l'interfaccia
(`s3dgraphy.em.host.AI`, ed `em.ai` inoltra all'ospite corrente). EMStudio la
fornisce attraverso il suo bridge. Un notebook o un nodo potrebbero fornirne
una loro. Dove nessuno la fornisce, `em.ai.available` vale `False` e ogni
chiamata solleva `em.NotAvailable`.

## Le chiamate

| Chiamata | Restituisce |
|---|---|
| `em.ai.sources()` | Le sorgenti (nodo, server compatibile OpenAI, Ollama, il fornitore locale scelto in Impostazioni) e quale usa ora `ask` (`asks`). |
| `em.ai.models(role=None)` | I modelli disponibili: `id`, `roles`, `standing` (`sovereign` · `signalled` · `excluded`), `licence`, `max_input_tokens`… Con `role`, solo i modelli che coprono quel ruolo. |
| `em.ai.ask(text, role=None, model=None, system=None, context=None, job=None, json_schema=None)` | `{answer, text, answered_by, attribution, call_ref, seconds, tokens, warning, where, role, job}`. Con `json_schema`, `answer` è il JSON già letto e controllato contro lo schema. |
| `em.ai.job(name, max_calls=0, max_tokens=0)` | Il recinto di un giro di lavoro. Lo si passa (o il suo `id`) come `job=` a ogni domanda del giro. Raggiunto il tetto, la domanda successiva è rifiutata con una frase. |
| `em.ai.usage()` | Quanto si è chiesto, e a quali modelli. |
| `em.ai.deposit(path, dtc, call_ref)` | Deposita sul nodo un file prodotto da un modello (profilo `em-bucket-dtc/1`, la ricevuta in `transformation.model_call`). |
| `em.ai.where`, `em.ai.room`, `em.ai.calls` | `"node"` o `"local"`; la stanza a cui la sessione è legata; le chiamate di questo giro. |

`warning` è la frase da mostrare prima che una risposta vada oltre. Riguarda
due casi:

- un modello che nessuno ha validato;
- un servizio di terzi.

La frase è più forte quando il documento contiene materiale ancora sotto
embargo: nomina chi l'ha depositato. Per un modello sovrano `warning` vale
`None`.

## Che cosa passa dal nodo e che cosa resta locale

Quando EMStudio è collegato a un nodo StratiGraph e l'accesso è fatto, ogni
chiamata passa dal nodo. Altrimenti passa dal fornitore scelto in
**Impostazioni ▸ Avanzate ▸ Fornitore AI** (`echo` non chiede nessun modello).

| | Collegato a un nodo | Non collegato (locale) |
|---|---|---|
| `ask` | `POST /v1/ask` per **ruolo** (a nome della stanza, se la sessione è legata a una); il nodo sceglie il modello, prima i sovrani, e conta la chiamata | il fornitore di Impostazioni (`llm_provider`): Claude, compatibile OpenAI, Ollama, `echo` |
| chi ha risposto | `answered_by` dal nodo (`id`, `runs_at`, `sovereign`, `provider`) | il fornitore e il modello, `sovereign: false` |
| ricevuta (`call_ref`) | quella del nodo (`2026-11-30:9f2c…`): la porta del deposito ne scrive la provenienza | una locale (`local:<giorno>:<hex>`) in `~/.s3dgraphy/ai/receipts.jsonl` (il modello, chi ha chiamato, i token, lo sha256 del prompt, mai il prompt) |
| token | contati dal nodo | **stimati** (4 caratteri ≈ 1 token), segnati `estimated` |
| `warning` | il `caveat` del nodo (un modello che gira di qua ma non è validato) | non validato (compatibile OpenAI) o di terzi (Claude); nessuno per `echo` |
| un servizio di terzi | il nodo risponde 409. Senza il sì della persona `em.ai` solleva un errore con la frase del nodo ed EMStudio apre la sua finestra (sotto); con il sì, la chiamata parte | va, con l'avviso detto **prima della prima chiamata della sessione**: la persona ha scelto quel fornitore, con la sua chiave |
| `job` | `POST /v1/ask/jobs`; il nodo rifiuta la chiamata che supererebbe il tetto | lo stesso recinto, tenuto dal bridge finché gira |
| `usage` | `GET /v1/ask/usage` (quello della persona) | il conto di questo bridge da quando è partito, e i suoi job |
| `deposit` | `POST /v1/rooms/{room}/objects`: prima la scheda, poi il file | rifiutato: per depositare servono un nodo, una stanza e una ricevuta del nodo |
| scrittura nel grafo | un `em.write(..., volatile=True)`: una **proposta** nella stanza | un `em.write`: **un passo di annulla** |

## Il «sì» della persona a un servizio di terzi

*MICRO-PT101 (E.D., 22 dicembre 2026).* Quando il modello che copre un ruolo è
un servizio di terzi, il nodo risponde 409 prima di chiamarlo. EMStudio mostra
allora la frase del nodo in una sua finestra: il servizio, dove gira, il
materiale dello studio sotto embargo e chi l'ha depositato. Due scelte:
**Manda** e **Annulla** (la predefinita: Invio ed Esc annullano).

- Il sì si dà **una volta per sessione e per servizio**. Vale fino alla
  chiusura della sessione (la memoria di EMStudio: un ricaricamento, un altro
  nodo o un altro accesso la chiudono), solo per **quel nodo, quel servizio e
  quello studio**. Se cambia l'elenco del materiale sotto embargo, si
  richiede.
- Vale per le azioni AI di EMStudio (la bozza del racconto, la lettura di un
  valore, la traduzione, l'estrazione di StratiMiner, lo scouting AI dei
  proxy) e per `em.ai`.
- **Un plugin o uno script non può darlo.** `em.ai` non ha un argomento per
  farlo; nessuna rotta del bridge lo apre; la pagina passa i suoi sì al bridge
  solo con il segreto del bridge. `em.ai.ask` senza il sì resta un errore con
  la frase del nodo (`code: "external"`), e la pagina apre la finestra: dopo
  «Manda», si esegue di nuovo lo script o il comando.
- Il sì (o il no) si scrive nella ricevuta o nel DTC, senza dati in più:
  `consent: "yes"` fra i `model_calls` dell'atto, e una riga `kind: "consent"`
  in `~/.s3dgraphy/ai/receipts.jsonl` (il nodo, il servizio, lo studio,
  l'elenco dell'embargo, chi ha chiesto, quando).
- Su questa macchina (Claude, un server compatibile OpenAI) non si chiede
  niente: l'avviso di oggi è detto prima della prima chiamata della sessione.

Le chiavi restano nel processo del bridge, dove girano anche la console e i
plugin: separarli è il passo successivo, prima di aprire le estensioni a terzi
(una nota di progetto di MICRO-PT101).

## L'esempio: `stratiminer-skeleton`

`examples/stratiminer-skeleton` è un pacchetto d'estensione completo, ma non è
StratiMiner. È la più piccola estensione che percorre tutta la strada:

1. legge una fonte, un file di testo scelto dalla persona (slot `path`; il
   permesso `files` dice perché; `models` dice che manda testo a un modello);
2. apre un giro con `em.ai.job`;
3. chiede con uno schema JSON. I tipi di unità ammessi sono letti dal
   datamodel (`em.catalogs.node_types()`), mai scritti a mano;
4. porta le righe nel grafo con un solo `em.write`.

Lo scheletro è **GPL-3.0-or-later**, come EMStudio e s3Dgraphy (il suo
`LICENSE`, la `license` del manifesto, l'intestazione del modulo).

**Per provarlo:**

1. Accendi **Impostazioni ▸ Funzioni sperimentali**.
2. Nella finestra **Estensioni**, indica come cartella di sviluppo dei plugin
   `examples/` di questo repository.
3. Lancia **Strumenti ▸ Plugin ▸ Scheletro StratiMiner** su
   `testdata/scheda-esempio.txt`.

Con il fornitore `echo` la strada si percorre senza modello e senza chiave.
`echo` scrive un'unità per ogni riga del testo, con l'aspetto evidente di
qualcosa fatto da una macchina.

Per depositare sul nodo un file prodotto dal giro, la sessione deve essere
legata a una stanza: `em.ai.deposit(percorso, dtc, got["call_ref"])`.

## Verificato da

`frontend/scripts/check-em-ai.mjs` usa un bridge vero, il fornitore `echo` e
un nodo finto, senza nessun fornitore vero:

- fuori linea;
- passando dal nodo: il ruolo, la stanza, il job, il 409, il deposito;
- il sì della persona: un plugin che prova a darselo, un plugin senza
  `models`, un sì che non passa a un altro servizio o studio, il no, la
  sessione chiusa;
- lo scheletro, come passo e come proposta;
- il token assente da ogni risposta e dal log del bridge.
