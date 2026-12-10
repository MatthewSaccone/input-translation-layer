// Reviewed reference: 1PIN chain A maps without gaps in sequence numbering to
// Q13526 (PDB DBREF, PDBe SIFTS). Only residues with coordinates are measured.
export const pin1Domains = [
  {name: 'WW', start: 5, end: 39, color: '#829ddc'},
  {name: 'PPIase', start: 52, end: 163, color: '#61ab9f'},
];
export const contactCutoff = 4;
export const peptideSelection = {chain: 'A', hetflag: true, resi: [201, 202]};

export function pin1Contacts(pdb) {
  const peptide = [], protein = [];
  for (const line of pdb.split('\n')) {
    const record = line.slice(0, 6);
    if (record !== 'ATOM  ' && record !== 'HETATM') continue;
    if (line[21] !== 'A' || line[26] !== ' ' || ![' ', 'A'].includes(line[16])) continue;
    if (['H', 'D'].includes(line.slice(76, 78).trim())) continue;
    const atom = {
      resi: Number(line.slice(22, 26)), resn: line.slice(17, 20).trim(), name: line.slice(12, 16).trim(),
      x: Number(line.slice(30, 38)), y: Number(line.slice(38, 46)), z: Number(line.slice(46, 54)),
    };
    if (record === 'ATOM  ' && atom.resi >= 1 && atom.resi <= 163) protein.push(atom);
    if (record === 'HETATM' && ((atom.resi === 201 && atom.resn === 'ALA') ||
        (atom.resi === 202 && atom.resn === 'PRO'))) peptide.push(atom);
  }
  const contacts = new Map();
  for (const atom of protein) {
    for (const ligand of peptide) {
      const distance = Math.hypot(atom.x - ligand.x, atom.y - ligand.y, atom.z - ligand.z);
      if (distance <= contactCutoff && distance < (contacts.get(atom.resi)?.distance ?? Infinity)) {
        contacts.set(atom.resi, {atom, ligand, distance, uniprot: atom.resi});
      }
    }
  }
  return [...contacts.values()].sort((a, b) => a.distance - b.distance);
}
