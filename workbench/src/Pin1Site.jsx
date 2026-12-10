import React, {useCallback, useState} from 'react';
import {useLocale} from './i18n';
import {StructureScene} from './StructureScene';
import pdb from '../science/structures/pdb/1PIN.pdb?raw';
import {contactCutoff, peptideSelection, pin1Contacts, pin1Domains} from '../science/js/pin1Site';
import './pin1-site.css';

const contacts = pin1Contacts(pdb);
const protein = {chain: 'A', hetflag: false};

export default function Pin1Site() {
  const {language, t} = useLocale();
  const zh = language === 'zh';
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const draw = useCallback(viewer => {
    viewer.removeAllShapes();
    viewer.removeAllLabels();
    viewer.setStyle({}, {});
    viewer.setStyle(protein, {cartoon: {color: '#84949f'}});
    for (const domain of pin1Domains) {
      viewer.setStyle({...protein, resi: domain.start + '-' + domain.end}, {cartoon: {color: domain.color}});
    }
    viewer.setStyle(peptideSelection, {stick: {color: '#ffbb54', radius: 0.23}});
    if (selected) {
      const {atom, ligand, distance} = selected;
      viewer.addStyle({...protein, resi: atom.resi}, {stick: {colorscheme: 'cyanCarbon', radius: 0.18}});
      viewer.addLine({start: atom, end: ligand, color: 'white', dashed: true, dashLength: 0.15, gapLength: 0.1});
      viewer.addLabel(atom.resn + ' ' + atom.resi + ' · ' + distance.toFixed(2) + ' Å',
        {position: atom, fontSize: 12, backgroundColor: '#162630', backgroundOpacity: 0.85, inFront: true});
      viewer.zoomTo({chain: 'A', resi: [atom.resi, ...peptideSelection.resi]});
    } else {
      viewer.zoomTo(protein);
    }
  }, [selected]);

  return <section className="pin1-site" aria-labelledby="pin1-title">
    <header><h2 id="pin1-title">{zh ? '人类 PIN1 结合位点' : 'Human PIN1 binding site'}</h2>
      <p>{zh ? 'A 链 · Ala–Pro 二肽（ALA 201 + PRO 202）· X 射线晶体结构，1.35 Å' :
        'Chain A · Ala–Pro dipeptide (ALA 201 + PRO 202) · X-ray crystal structure, 1.35 Å'}</p>
      <nav aria-label={zh ? '结构与编号来源' : 'Structure and numbering sources'}>
        <a href="https://www.rcsb.org/structure/1PIN" target="_blank" rel="noreferrer">RCSB PDB · 1PIN</a>
        <a href="https://www.uniprot.org/uniprotkb/Q13526/entry" target="_blank" rel="noreferrer">UniProt · Q13526</a>
        <a href="https://www.ebi.ac.uk/pdbe/api/mappings/uniprot/1pin" target="_blank" rel="noreferrer">{zh ? 'SIFTS 编号映射' : 'SIFTS residue mapping'}</a>
      </nav>
    </header>
    <div className="pin1-grid">
      <section className="pin1-contacts"><h3>{zh ? '配体附近的残基' : 'Residues near the ligand'} ({contacts.length})</h3>
        <p>{zh ? '点击残基，查看它与二肽之间最近的一对重原子。' : 'Select a residue to see its closest heavy-atom pair with the dipeptide.'}</p>
        <table><thead><tr><th scope="col">PDB · A</th><th scope="col">UniProt</th>
          <th scope="col">{zh ? '最近距离' : 'Distance'}</th></tr></thead>
          <tbody>{contacts.map(contact => <tr key={contact.uniprot} className={selected === contact ? 'selected' : ''}>
            <td><button type="button" aria-pressed={selected === contact} onClick={() => setSelected(contact)}>
              {contact.atom.resn} {contact.atom.resi}</button></td><td>{contact.uniprot}</td><td>{contact.distance.toFixed(2)} Å</td>
          </tr>)}</tbody></table>
        <p>{zh ? `按 A 链已建模的重原子坐标计算，距离阈值 ≤ ${contactCutoff} Å。表中距离不能单独确定化学键或亲和力。` :
          `Calculated from modeled heavy atoms in chain A, using a cutoff of ≤ ${contactCutoff} Å. Distance alone does not establish a bond or binding affinity.`}</p>
      </section>
      <section className="pin1-view"><div className="pin1-legend">
        {pin1Domains.map(domain => <span key={domain.name}><i style={{background: domain.color}}/>
          {domain.name} {domain.start}–{domain.end}</span>)}<span><i style={{background: '#ffbb54'}}/>Ala–Pro</span>
      </div>
      <div className="pin1-canvas"><StructureScene data={pdb} format="pdb" draw={draw} onError={setError}/>
        {error && <p role="alert">{t(error)}</p>}</div>
      <footer><span aria-live="polite">{selected ? `${selected.atom.resn} ${selected.atom.resi} (${selected.atom.name}) ↔ ${selected.ligand.resn} ${selected.ligand.resi} (${selected.ligand.name}) · ${selected.distance.toFixed(2)} Å` :
        (zh ? '全蛋白视图' : 'Whole protein view')}</span>
        <button type="button" disabled={!selected} onClick={() => setSelected(null)}>{zh ? '返回全蛋白视图' : 'Show whole protein'}</button>
      </footer>
      {selected?.uniprot === 130 && <p className="pin1-quality">{zh ?
        '1PIN 的 REMARK 500 将这对原子列为异常近接触（1.44 Å）。' :
        'REMARK 500 in 1PIN flags this atom pair as an unusually close contact (1.44 Å).'}{' '}
        <a href="https://files.rcsb.org/validation/view/1pin_full_validation.pdf" target="_blank" rel="noreferrer">
          {zh ? '查看结构验证报告' : 'View structure validation report'}</a></p>}
      </section>
    </div>
  </section>;
}
