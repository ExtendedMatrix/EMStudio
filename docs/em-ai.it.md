# Parlare con i modelli da EM Python (`em.ai`)

*MICRO-AI3, 22 dicembre 2026. Fonte in inglese: [em-ai.md](em-ai.md).*

`em.ai` permette a uno script della console Python di EMStudio, o a un plugin,
di chiedere a un modello linguistico **senza un client proprio, senza una
chiave e senza scrivere nel grafo per conto suo**. È nato perché StratiMiner
(Luca Dini, CNR-ILC) possa nascere come estensione di EMStudio. Qualunque altra
estensione lo usa allo stesso modo.

Tre regole valgono sempre:

- **Il plugin chiede, il bridge chiama.** Il token del nodo e le chiavi dei
  fornitori restano nel bridge di EMStudio. Nessun risultato, errore o `repr`
  li porta. Un plugin che usa `em.ai` non dichiara **nessun permesso
  `network`**.
- **La famiglia Qwen non si chiede mai.** Compare in `em.ai.models()` con
  `standing: "excluded"` e la sua ragione. Se uno script nomina un modello
  Qwen, `em.ai.ask` lo rifiuta.
- **Da `em.ai` non si scrive niente.** Ciò che un modello produce arriva nel
  grafo come un `em.write` dello script o del plugin: un passo di annulla,
  oppure una **proposta** quando la sessione è legata a una stanza del nodo. Il
  DTC di quell'atto nomina il modello, dove ha girato e la sua ricevuta, senza
  codice in più: l'ospite tiene le chiamate del giro.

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
| un servizio di terzi | il nodo risponde 409. `em.ai` solleva un errore con la frase del nodo: **il «sì» è della persona**, e uno script non lo dà mai al suo posto | va, con l'avviso: la persona ha scelto quel fornitore, con la sua chiave |
| `job` | `POST /v1/ask/jobs`; il nodo rifiuta la chiamata che supererebbe il tetto | lo stesso recinto, tenuto dal bridge finché gira |
| `usage` | `GET /v1/ask/usage` (quello della persona) | il conto di questo bridge da quando è partito, e i suoi job |
| `deposit` | `POST /v1/rooms/{room}/objects`: prima la scheda, poi il file | rifiutato: per depositare servono un nodo, una stanza e una ricevuta del nodo |
| scrittura nel grafo | un `em.write(..., volatile=True)`: una **proposta** nella stanza | un `em.write`: **un passo di annulla** |

## L'esempio: `stratiminer-skeleton`

`examples/stratiminer-skeleton` è un pacchetto d'estensione completo, ma non è
StratiMiner. È la più piccola estensione che percorre tutta la strada:

1. legge una fonte, un file di testo scelto dalla persona (slot `path`; il
   permesso `files` dice perché);
2. apre un giro con `em.ai.job`;
3. chiede con uno schema JSON. I tipi di unità ammessi sono letti dal
   datamodel (`em.catalogs.node_types()`), mai scritti a mano;
4. porta le righe nel grafo con un solo `em.write`.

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
- lo scheletro, come passo e come proposta;
- il token assente da ogni risposta e dal log del bridge.
