# The list of the sources (`source_list.xlsx`)

*MICRO-PT99, 22 Dec 2026.* The list of the sources is no longer a register kept
in step with the graph by hand: it is a way **in**. The truth is in the graph.

## Who fills the sheet

Whoever works in a library or an archive, with the EM template
(`source_list_template.xlsx`): one row per source in the sheet `sources` (or in
two sheets, «Analytical Sources» and «Comparative Sources»).

- **Name** — `D.01`, `D.02`…: the document's name and its identity at every
  import. Do not renumber a list already imported.
- **Description** — what the source is.
- **Url** — the citation, the DOI or the link: the document's url as it is,
  a citation too.
- **Notes** — after the description, a blank line between («Notes: …»). A
  re-import compares the composed text: a note never enters twice, and a note
  written later shows up as a difference.
- **original id.** — the identifier in the archive or library («ASR, Fondo
  Disegni, b.12, c.34r»): a property of the document, *inventory number*.
- **Type** — read through a table of correspondences written in the mapping:
  «3D» gives the document the nature 3D and the subtype *3D model*, «engraving»
  or «Photo» the nature 2D, «Planimetry» or «Pianta» a *technical drawing*… A
  value the table does not have **does not enter**: the preview lists it under
  «Values of «Type» without a correspondence», never guessed.
- *Property that can validate* stays in the sheet (the preview says it holds
  values); *Preview* has no field: the picture of a document is its file in
  DosCo.

*MICRO-PT102, 23 Dec 2026: E.D.'s decisions on these columns.*

Delete the template's example row, or leave it: it is never imported.

## Who imports it

**File ▸ Import ▸ Source list…** (or drop the `.xlsx` on a graph that is open;
an auxiliary file of type *Source list* takes the same road). No mapping to
choose: s3Dgraphy recognises the English template, the Italian one and the old
`ID / TITLE` list, skips the README, finds the header.

The preview says:

- the sheets read (and the role of «Analytical» / «Comparative»);
- **new** documents, documents **already there and equal**, documents
  **already there and different** — field by field, the graph's value and the
  sheet's;
- the rows skipped (no identifier, written twice, the example row);
- the columns that do not enter, with an example;
- the values of *Type* without a correspondence, with the documents that carry
  them;
- when a `DosCo` folder is beside the file: which documents have their file
  there and which do not. The files are linked with *Bring in… ▸ Read as DosCo…*.

**Import** writes it as **one step of undo**, with a DTC process that names the
file.

## Importing it again

The sheet **fills the gaps**: an empty field of the graph takes the sheet's
value. Where the graph already says another thing **the graph stays**, unless
you tick «take the sheet's» on that row. The same sheet imported twice changes
nothing («Nothing changes»).
