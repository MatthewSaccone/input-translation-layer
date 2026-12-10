# Built-in structure data

This offline snapshot contains 1,017 distinct small-molecule graphs, 23 protein entries and 20 molecular complexes. Sources were retrieved on 2026-10-08. The catalog is a research convenience collection, not an exhaustive database or a statement of current drug approval, activity, safety or suitability.

## PubChem (NCBI)

42 selected compound records were retrieved with PUG REST using the `Title`, `SMILES` and `MolecularFormula` properties. `SMILES` retains the supplied stereochemistry and isotopes. Each catalog entry links to its original PubChem CID. Chinese aliases are curated discovery labels; English source names and scientific identifiers remain available.

API documentation: https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest

## ChEMBL (EMBL-EBI) — CC BY-SA 3.0

Source: ChEMBL, EMBL-EBI, https://www.ebi.ac.uk/chembl/
Data license: Creative Commons Attribution-ShareAlike 3.0 Unported, https://creativecommons.org/licenses/by-sa/3.0/
License information: https://chembl.github.io/chembl-licensing/

Query: https://www.ebi.ac.uk/chembl/api/data/molecule.json?max_phase=4&molecule_type=Small%20molecule&limit=1000

The first 1,000 returned records were considered. Seven records lacking a name or structure were excluded. Names, synonyms and source SMILES were retained. Molecular formula and molecular weight were calculated using RDKit. Exact canonical isomeric SMILES duplicates were merged with all source identifiers preserved; salts, tautomers and distinct stereoisomers were not collapsed. `max_phase=4` is a selection criterion, not a claim that a drug remains approved or marketed.

The adapted small-molecule collection in `catalog.json` is distributed under CC BY-SA 3.0. This notice applies to the dataset, not the application's independently authored source code.

## wwPDB / RCSB Protein Data Bank — CC0

PDB coordinate data: https://www.rcsb.org/pages/usage-policy
Downloads: https://www.rcsb.org/docs/programmatic-access/file-download-services
Metadata: https://data.rcsb.org/

43 PDB coordinate files are included unchanged in `pdb/`. Individual entries retain their original PDB identifier, deposition title, experimental method, reported resolution where available, original-source URL and SHA-256. Coordinates are those of the deposited entry; the viewer displays the first model with blank/A alternate locations (the catalog atom count follows this selection) and does not build a biological assembly, repair missing residues or perform energy minimization. Protein entries can contain cofactors and ions; complexes include protein–ligand, protein–protein and protein–DNA structures. Non-water hetero residues include ions and cofactors and must not be interpreted as a count of drug ligands.

## Validation and refresh

All 1,017 molecular records pass parsing and sanitization with the bundled RDKit. This does not imply that every stereocenter is specified. Molecules have SMILES and computed 2D depictions; this snapshot does not include generated 3D conformers for them.

Run `science/scripts/fetch-structure-sources.py` explicitly to retrieve the official sources, then `node science/scripts/build-structure-catalog.mjs` to validate and build. Downloads are cached under `science/.structure-source-cache/` and are not executed during application startup or normal builds. To intentionally refresh, remove that cache before running the script. Upstream updates can change the resulting snapshot and counts. The seed list is in `science/scripts/data/structure-seeds.json`; `build-report.json` records excluded entries. The application fetches bundled files from its own origin only; selecting a source link opens the public original database separately.
