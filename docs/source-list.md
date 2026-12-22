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
- **Url** — the citation, the DOI or the link.
- *Property that can validate*, *original id.*, *Type*, *Preview*, *Notes* stay
  in the sheet: the preview says they hold values and do not enter (yet).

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
- when a `DosCo` folder is beside the file: which documents have their file
  there and which do not. The files are linked with *Bring in… ▸ Read as DosCo…*.

**Import** writes it as **one step of undo**, with a DTC process that names the
file.

## Importing it again

The sheet **fills the gaps**: an empty field of the graph takes the sheet's
value. Where the graph already says another thing **the graph stays**, unless
you tick «take the sheet's» on that row. The same sheet imported twice changes
nothing («Nothing changes»).
