# L'elenco delle fonti (`source_list.xlsx`)

*MICRO-PT99, 22 dic 2026.* L'elenco delle fonti non è più il registro che si
tiene allineato a mano col grafo: è un formato di **ingresso**. La verità sta
nel grafo.

## Chi compila il foglio

Chi lavora in biblioteca o in archivio, col template EM
(`source_list_template.xlsx`): una riga per fonte nel foglio `sources` (o in due
fogli, «Analytical Sources» e «Comparative Sources»).

- **Name** — `D.01`, `D.02`…: il nome del documento e la sua identità a ogni
  importazione. Non si rinumera un elenco già importato.
- **Description** — che cos'è la fonte.
- **Url** — la citazione, il DOI o il link: l'url del documento così com'è,
  anche quando è una citazione.
- **Notes** — in coda alla descrizione, dopo una riga vuota («Notes: …»; «Note:
  …» nel template italiano). Reimportando si confronta il testo composto: una
  nota non entra mai due volte, e una nota scritta dopo compare come differenza.
- **original id.** («id. originario») — l'identificativo in archivio o in
  biblioteca («ASR, Fondo Disegni, b.12, c.34r»): una proprietà del documento,
  *numero d'inventario*.
- **Type** («Tipo») — letta con una tabella di corrispondenze scritta nella
  mappatura: «3D» dà al documento la natura 3D e il sottotipo *modello 3D*,
  «incisione» o «Photo» la natura 2D, «Pianta» o «Planimetria» un *disegno
  tecnico*… Un valore che la tabella non ha **non entra**: l'anteprima lo elenca
  sotto «Valori di «Tipo» senza corrispondenza», senza indovinare.
- *Property that can validate* resta nel foglio (l'anteprima dice che ha
  valori); *Preview* non ha campo: l'immagine di un documento è il suo file in
  DosCo.

*MICRO-PT102, 23 dic 2026: le decisioni di E.D. su queste colonne.*

La riga d'esempio del template si cancella o si lascia: non entra mai.

## Chi lo importa

**File ▸ Importa ▸ Elenco delle fonti…** (oppure si trascina l'`.xlsx` su un
grafo aperto; un file ausiliario di tipo *Elenco delle fonti* fa la stessa
strada). Nessuna mappatura da scegliere: s3Dgraphy riconosce il template
inglese, quello italiano e il vecchio elenco `ID / TITLE`, salta il README,
trova l'intestazione.

L'anteprima dice:

- i fogli letti (e il ruolo di «Analytical» / «Comparative»);
- i documenti **nuovi**, quelli **già presenti e uguali**, quelli **già presenti
  e diversi** — campo per campo, il valore del grafo e quello del foglio;
- le righe saltate (senza identificativo, scritte due volte, la riga d'esempio);
- le colonne che non entrano, con un esempio;
- i valori di *Tipo* senza corrispondenza, con i documenti che li portano;
- se accanto al file c'è la cartella `DosCo`: quali documenti hanno il loro
  file e quali no. I file si collegano con *Porta dentro… ▸ Leggi come DosCo…*.

**Importa** lo scrive come **un solo passo di annulla**, con un processo DTC che
nomina il file.

## Reimportarlo

Il foglio **riempie i vuoti**: un campo vuoto del grafo prende il valore del
foglio. Dove il grafo dice già un'altra cosa **resta il grafo**, salvo che tu
spunti «prendi quello del foglio» su quella riga. Lo stesso foglio importato due
volte non cambia niente («Non cambia niente»).
