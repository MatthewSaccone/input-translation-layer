import {StructurePage, StructureLibrary} from './StructurePage';
import { useLocale } from "./i18n";
import { compounds, modelRows } from '../science/js/data';
import React, { useState } from 'react';
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar, Legend } from 'recharts';
import { useApp, Icon, IconButton, Button, Badge, Field, Tabs, Table, Empty } from './App';
import { Viewer, Inspector, CandidateTable, RunTable, Artifacts } from './Workspace';
const Pin1Site = React.lazy(() => import('./Pin1Site'));

export function PageContent() {
  const {
    t
  } = useLocale();
  const {
    page
  } = useApp();
  return {
    structures: location.hash === '#structures/pin1' ? <React.Suspense fallback={<p role="status">{t('Loading…')}</p>}><Pin1Site/></React.Suspense> : <StructurePage key={location.hash} />,
    experiments: <Experiments />,
    compounds: <Compounds />,
    models: <Models />,
    representations: <Representations />,
    screening: <Screening />,
    prediction: <Prediction />,
    design: <Design />,
    mosa: <Mosa />,
    help: <Help />
  }[page];
}
function Experiments() {
  const {
    t
  } = useLocale();
  const [tab, setTab] = useState('All runs');
  const {
    runs
  } = useApp();
  return <><Tabs items={['All runs', 'Artifacts', 'Reproducibility']} active={tab} onChange={setTab} /><div className="page-pad">{t(tab === 'All runs' ? <><div className="inline-stats"><span><strong>{t(runs.length)}</strong>{t(" Total runs")}</span><span><i className="status-dot" /><strong>{t(runs.filter(r => r.status === 'Running').length)}</strong>{t(" Running")}</span><span><strong>{t(runs.filter(r => r.status === 'Completed').length)}</strong>{t(" Completed")}</span><span className="muted">{t("Current project · Kinase discovery")}</span></div><RunTable /></> : tab === 'Artifacts' ? <Artifacts /> : <><div className="section-title"><h2>{t("Every run carries its context")}</h2><Badge tone="success">{t("Manifest schema")}</Badge></div><Table heads={['Recorded field', 'Example', 'Purpose']}>{t([['Input collection', 'kinase-library / revision 3', 'Trace the source data'], ['Model version', 'adapter@v0.1 · checkpoint hash', 'Reproduce the selected method'], ['Configuration', 'parameters.json · seed 42', 'Preserve experiment settings'], ['Environment', 'container digest · GPU / CPU', 'Record the execution environment'], ['Outputs & logs', 'artifact manifest · execution log', 'Inspect the resulting evidence']].map(r => <tr key={r[0]}>{t(r.map(c => <td key={c}>{t(c)}</td>))}</tr>))}</Table><div className="callout"><Icon name="InfoCircle" />{t("This schema is a proposed implementation contract for the student project.")}</div></>)}</div></>;
}
function Compounds() {
  const {
    t
  } = useLocale();
  const [tab, setTab] = useState('Saved structures');
  return <><Tabs items={['Saved structures', 'Illustrative candidates', 'Collections', 'Import history']} active={tab} onChange={setTab} /><div className="page-pad">{t(tab === 'Saved structures' ? <StructureLibrary /> : tab === 'Illustrative candidates' ? <CandidateTable /> : tab === 'Collections' ? <><div className="collection-grid">{t([['Kinase library', '12,480', 'Imported dataset'], ['Screening shortlist', '128', 'From VS-024'], ['Design round 03', '24', 'Generated candidates']].map(([n, c, d]) => <button className="collection-card" key={n} onClick={() => setTab('Illustrative candidates')}><Icon name="Folder" size={28} /><h3>{t(n)}</h3><strong>{t(c)}<span>{t(" compounds")}</span></strong><p>{t(d)}</p><span className="accent">{t("Open collection ")}<Icon name="ArrowRight" size={16} /></span></button>))}</div></> : <Table heads={['File', 'Format', 'Records', 'Status', 'Imported']}>{t([['kinase_library.csv', 'CSV', '12,480'], ['round_02_shortlist.sdf', 'SDF', '128']].map(r => <tr key={r[0]}>{t(r.map(x => <td key={x}>{t(x)}</td>))}<td><Badge tone="success">{t("Validated · demo")}</Badge></td><td>{t("Oct 8, 2026")}</td></tr>))}</Table>)}</div></>;
}
function Models() {
  const {
    t
  } = useLocale();
  const {
    notify,
    setModal
  } = useApp();
  const [filter, setFilter] = useState('All modules'),
    [selected, setSelected] = useState(modelRows[0]);
  return <div className="registry-layout"><section className="page-pad"><div className="filter-toolbar"><select aria-label={t("Filter research models")} value={filter} onChange={e => setFilter(e.target.value)}>{t(['All modules', 'Representations', 'Virtual screening', 'Property prediction', 'Molecule design'].map(v => <option key={v} value={v}>{t(v)}</option>))}</select><span className="muted">{modelRows.length} {t("model entries")}</span></div><Table heads={['Model', 'Source', 'Module', 'Adapter status', '']}>{t(modelRows.filter(r => filter === 'All modules' || r[3] === filter).map(r => <tr key={r[0]} className={selected[0] === r[0] ? 'selected' : ''}><td><button className="text-button" onClick={() => setSelected(r)}>{t(r[0])}</button></td><td>{t(r[1])}<small className="table-meta">{t(r[2])}</small></td><td>{t(r[3])}</td><td><Badge tone={r[4] === 'Ready' ? 'success' : 'warning'}>{t(r[4])}{t(" · demo")}</Badge></td><td><IconButton name="ChevronRight" label={'Inspect ' + r[0]} onClick={() => setSelected(r)} /></td></tr>))}</Table><p className="footnote">{t("Model names, repositories and input/output come from each paper and its code. Demos preview the interface; download available files to run research models on your own machine.")}</p></section><aside className="detail-panel"><div className="eyebrow">{t("MODEL DETAILS")}</div><Icon name="Cube" size={38} /><h2>{t(selected[0])}</h2><p>{t(selected[1])}{t(" · ")}{t(selected[2])}</p><Badge tone={selected[4] === 'Ready' ? 'success' : 'warning'}>{t(selected[4])}{t(" · demo")}</Badge><div className="inspector-section"><h3>{t("Integration contract")}</h3><dl className="property-list"><div><dt>{t("Module")}</dt><dd>{t(selected[3])}</dd></div><div><dt>{t("Adapter version")}</dt><dd>{t("Proposed v0.1")}</dd></div><div><dt>{t("Model checkpoint")}</dt><dd>{t("Author-provided")}</dd></div><div><dt>{t("Verification")}</dt><dd>{t("Pending")}</dd></div></dl></div><Button icon="FileCode" onClick={() => notify('Adapter contract: input manifest → model configuration → output artifacts and logs.')}>{t("View adapter contract")}</Button><Button onClick={() => setModal('model')}>{t("Edit registration")}</Button></aside></div>;
}
const scatterData = Array.from({
  length: 105
}, (_, i) => ({
  x: Math.sin(i * 2.17) * 18 + i % 3 * 36,
  y: Math.cos(i * 1.71) * 22 + i % 3 * 12,
  group: i % 3,
  id: compounds[i % 6].id
}));
const colors = ['#49d5ee', '#a498e5', '#719bb2'];
function Representations() {
  const {
    t
  } = useLocale();
  const {
    openRun,
    navigate,
    setSelected
  } = useApp();
  const [model, setModel] = useState('Zihao · ICLR 2025'),
    [modality, setModality] = useState(['SMILES', '2D graph']),
    [point, setPoint] = useState('CMP-0042');
  return <><Tabs items={['Embedding explorer', 'Dataset preview']} active={modality.includes('preview') ? 'Dataset preview' : 'Embedding explorer'} onChange={v => setModality(a => v === 'Dataset preview' ? [...a, 'preview'] : a.filter(x => x !== 'preview'))} /><div className="module-layout"><section className="configuration"><div className="eyebrow">{t("INPUT & CONFIGURATION")}</div><Field label="Compound collection" options={['Kinase library · 12,480', 'Screening shortlist · 128']} /><Field label="Representation model" options={['Zihao · ICLR 2025', 'Gen · ICLR 2025']} value={model} onChange={e => setModel(e.target.value)} /><div className="field"><span>{t("Molecular views")}</span><div className="choice-group">{t(['SMILES', '2D graph', '3D conformer'].map(m => <button key={m} className={modality.includes(m) ? 'active' : ''} aria-pressed={modality.includes(m)} onClick={() => setModality(a => a.includes(m) ? a.filter(x => x !== m) : [...a, m])}>{t(m)}</button>))}</div></div><Field label="Projection" options={['UMAP · 2D', 't-SNE · 2D']} /><Field label="Color by" options={['Scaffold cluster', 'Compound collection']} /><Button primary icon="PlayerPlay" onClick={() => openRun('Generate embeddings')}>{t("Generate embeddings")}</Button><p className="footnote">{t("Available modalities depend on the selected adapter. Projection and clusters shown here are synthetic.")}</p><div className="config-summary"><Icon name="Database" /><div>{t("12,480 compounds")}<small>{t("Dataset revision 03")}</small></div><Badge tone="success">{t("Ready")}</Badge></div></section><section className="analysis-content">{t(modality.includes('preview') ? <CandidateTable compact /> : <><div className="section-title"><h2>{t("Representation space")}</h2><Badge>{t("Illustrative projection")}</Badge></div><div className="chart-container scatter-chart"><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{
                top: 20,
                right: 24,
                bottom: 24,
                left: 0
              }}><CartesianGrid stroke="#203541" strokeDasharray="3 6" /><XAxis type="number" dataKey="x" name={t("Projection 1")} tick={{
                  fill: '#849dac',
                  fontSize: 11
                }} axisLine={false} tickLine={false} /><YAxis type="number" dataKey="y" name={t("Projection 2")} tick={{
                  fill: '#849dac',
                  fontSize: 11
                }} axisLine={false} tickLine={false} /><Tooltip cursor={{
                  stroke: '#516c79'
                }} contentStyle={{
                  background: '#172b38',
                  border: '1px solid #35515e',
                  borderRadius: 5
                }} />{t(colors.map((c, i) => <Scatter isAnimationActive={false} key={c} name={t('Scaffold ' + String.fromCharCode(65 + i))} data={scatterData.filter(d => d.group === i)} fill={c} fillOpacity={.75} onClick={p => {
                  setPoint(p.id);
                  setSelected(compounds.find(c => c.id === p.id));
                }} />))}</ScatterChart></ResponsiveContainer></div><div className="chart-legend">{t(colors.map((c, i) => <span key={c}><i style={{
                background: c
              }} />{t("Scaffold ")}{t(String.fromCharCode(65 + i))}</span>))}</div><div className="selection-strip"><Icon name="Focus2" /><div><strong>{t(point)}</strong><p>{t("Selected compound · 24 nearest neighbors · illustrative similarity 0.92")}</p></div><Button icon="ArrowRight" onClick={() => navigate('screening')}>{t("Use in screening")}</Button></div><Table heads={['Embedding artifact', 'Model', 'Input views', 'Status']}><tr><td>{t("embeddings_round03.npz")}</td><td>{t(model)}</td><td>{t(modality.filter(x => x !== 'preview').join(', ') || 'None selected')}</td><td><Badge tone="success">{t("Demo ready")}</Badge></td></tr></Table></>)}</section></div></>;
}
function Screening() {
  const {
    t
  } = useLocale();
  const {
    navigate,
    openRun
  } = useApp();
  const [tab, setTab] = useState('Ranked candidates');
  return <><Tabs items={['Ranked candidates', 'Structure analysis', 'Pipeline setup']} active={tab} onChange={setTab} />{t(tab === 'Structure analysis' ? <div className="workspace-split"><div className="workspace-left"><Viewer /></div><Inspector /></div> : tab === 'Pipeline setup' ? <div className="module-layout"><section className="configuration"><div className="eyebrow">{t("SCREENING CONFIGURATION")}</div><Field label="Pipeline adapter" options={['Yan · 2026+', 'Sugit · 2026+']} /><Field label="Target structure" options={['kinase_target.pdb', 'Choose project structure']} /><Field label="Compound collection" options={['Kinase library · 12,480', 'Embedding neighbors · 24']} /><Field label="Shortlist size" type="number" placeholder={t("128")} /><Button primary onClick={() => openRun('Virtual screening')}>{t("Start screening")}</Button></section><section className="analysis-content"><h2>{t("From library to shortlist")}</h2><div className="screening-stages">{t([['Prepare inputs', 'Validate compounds and the target structure.'], ['Run selected adapter', 'Execute the author-provided pipeline.'], ['Rank candidates', 'Preserve method-specific scores and artifacts.'], ['Review & advance', 'Send a selected collection to property prediction.']].map(([h, p], i) => <div key={h}><span>{t(String(i + 1).padStart(2, '0'))}</span><div><h3>{t(h)}</h3><p>{t(p)}</p></div><Icon name="CircleCheck" /></div>))}</div><div className="callout"><Icon name="InfoCircle" />{t("Scoring units and direction are defined by each adapter.")}</div></section></div> : <div className="page-pad"><div className="result-summary"><Badge tone="success">{t("VS-024 · Completed")}</Badge><span>{t("128 candidates from 12,480 compounds")}</span><Button primary icon="ChartBar" onClick={() => navigate('prediction')}>{t("Predict properties")}</Button></div><CandidateTable /></div>)}</>;
}
const profiles = [{
  name: 'Activity',
  A: .88,
  B: .74,
  C: .68
}, {
  name: 'Solubility',
  A: .62,
  B: .81,
  C: .52
}, {
  name: 'Permeability',
  A: .76,
  B: .64,
  C: .85
}];
function Prediction() {
  const {
    t
  } = useLocale();
  const {
    openRun,
    navigate
  } = useApp();
  const [tab, setTab] = useState('Compare profiles'),
    [metrics, setMetrics] = useState(['Activity', 'Solubility', 'Permeability']);
  return <><Tabs items={['Compare profiles', 'Prediction table']} active={tab} onChange={setTab} /><div className="module-layout"><section className="configuration"><div className="eyebrow">{t("PREDICTION SETUP")}</div><Field label="Input collection" options={['Screening shortlist · 128', 'Design round 03 · 24']} /><Field label="Prediction model" options={['Yan · 2025', 'Yan · 2026']} /><div className="field"><span>{t("Example endpoints")}</span>{t(profiles.map(p => <label className="checkbox-row" key={p.name}><input type="checkbox" checked={metrics.includes(p.name)} onChange={() => setMetrics(a => a.includes(p.name) ? a.filter(x => x !== p.name) : [...a, p.name])} />{t(p.name)}</label>))}</div><Button primary icon="PlayerPlay" disabled={!metrics.length} onClick={() => openRun('Molecular property prediction')}>{t("Run prediction")}</Button><p className="footnote">{t("Endpoints and uncertainty definitions depend on the model. Displayed profiles are normalized demo scores.")}</p></section><section className="analysis-content"><div className="section-title"><h2>{t("Candidate comparison")}</h2><Badge tone="info">{t("3 candidates selected")}</Badge></div>{t(tab === 'Compare profiles' ? <><div className="chart-container"><ResponsiveContainer width="100%" height="100%"><BarChart data={profiles.filter(p => metrics.includes(p.name)).map(p=>({...p,name:t(p.name)}))} margin={{
                top: 28,
                right: 20,
                bottom: 8,
                left: -15
              }}><CartesianGrid vertical={false} stroke="#203541" /><XAxis dataKey="name" tick={{
                  fill: '#a4bac7'
                }} tickLine={false} axisLine={false} /><YAxis domain={[0, 1]} tick={{
                  fill: '#849dac',
                  fontSize: 11
                }} tickLine={false} axisLine={false} /><Tooltip contentStyle={{
                  background: '#172b38',
                  border: '1px solid #35515e',
                  borderRadius: 5
                }} /><Legend /><Bar isAnimationActive={false} dataKey="A" name="CMP-0042" fill="#49d5ee" radius={[3, 3, 0, 0]} maxBarSize={38} /><Bar isAnimationActive={false} dataKey="B" name="CMP-0108" fill="#a498e5" radius={[3, 3, 0, 0]} maxBarSize={38} /><Bar isAnimationActive={false} dataKey="C" name="CMP-0186" fill="#719bb2" radius={[3, 3, 0, 0]} maxBarSize={38} /></BarChart></ResponsiveContainer></div><small className="muted">{t("Normalized illustrative score · higher is preferred in this mock comparison")}</small></> : null)}<Table heads={['Compound', 'Activity', 'Solubility', 'Permeability', 'Uncertainty']}>{t(compounds.slice(0, 3).map((c, i) => <tr key={c.id}><td>{t(c.id)}</td><td>{t(profiles[0][['A', 'B', 'C'][i]])}</td><td>{t(profiles[1][['A', 'B', 'C'][i]])}</td><td>{t(profiles[2][['A', 'B', 'C'][i]])}</td><td><Badge tone={i === 2 ? 'warning' : 'success'}>{t(['Low', 'Medium', 'High'][i])}{t(" · demo")}</Badge></td></tr>))}</Table><div className="table-footer"><span>{t("Preserve model versions and endpoint definitions with exports.")}</span><Button primary icon="Flask" onClick={() => navigate('design')}>{t("Use as design seeds")}</Button></div></section></div></>;
}
function Design() {
  const {
    t
  } = useLocale();
  const {
    selected,
    openRun,
    navigate
  } = useApp();
  const [tab, setTab] = useState('Candidate gallery'),
    [chosen, setChosen] = useState(['GEN-001', 'GEN-002', 'GEN-003']);
  return <><Tabs items={['Candidate gallery', 'Design objectives', 'Lineage']} active={tab} onChange={setTab} /><div className="module-layout"><section className="configuration"><div className="eyebrow">{t("GENERATION CONFIGURATION")}</div><Field label="Seed compound" options={[selected.id, '3 selected candidates', 'Screening shortlist']} /><Field label="Generation model" options={['Gen · ICLR 2026', 'Gen · 2026+', 'Kyle · NeurIPS 2025', 'Kyle · NeurIPS 2026']} /><Field label="Design objective" options={['Activity + solubility', 'Activity + seed similarity', 'Custom objective set']} /><Field label="Candidates per round" options={['24', '48', '96']} /><Button primary icon="Sparkles" onClick={() => openRun('Molecule generation')}>{t("Generate candidates")}</Button><p className="footnote">{t("Constraints and objectives require author validation. All six cards reuse an illustrative scaffold asset.")}</p></section><section className="analysis-content">{t(tab === 'Candidate gallery' ? <><div className="section-title"><h2>{t("Round 03")}</h2><Badge>{t("24 candidates")}</Badge><div className="toolbar-spacer" /><span className="muted">{t(chosen.length)}{t(" selected")}</span></div><div className="molecule-gallery">{t(Array.from({
              length: 6
            }, (_, i) => 'GEN-00' + (i + 1)).map((id, i) => <button key={id} className={'molecule-card ' + (chosen.includes(id) ? 'selected' : '')} aria-pressed={chosen.includes(id)} onClick={() => setChosen(a => a.includes(id) ? a.filter(x => x !== id) : [...a, id])}><div><strong>{t(id)}</strong><Icon name={chosen.includes(id) ? 'SquareCheck' : 'Square'} size={17} /></div><img src="/assets/compound-structure.png" alt={t("Illustrative generated scaffold")} /><dl><div><dt>{t("Objective")}</dt><dd>{t((.87 - i * .035).toFixed(2))}</dd></div><div><dt>{t("Novelty")}</dt><dd>{t((.76 + i * .023).toFixed(2))}</dd></div></dl><small>{t("Demo candidate")}</small></button>))}</div><div className="table-footer"><span>{t("Review validity and trade-offs before advancing.")}</span><Button primary icon="ArrowRight" disabled={!chosen.length} onClick={() => navigate('prediction')}>{t("Evaluate ")}{t(chosen.length)}{t(" candidates")}</Button></div></> : tab === 'Design objectives' ? <><h2>{t("Balance the design objectives")}</h2>{t(['Activity', 'Solubility', 'Seed similarity'].map((l, i) => <label className="range-field" key={l}>{t(l)}<input type="range" aria-label={t(l + ' weight')} defaultValue={[75, 60, 40][i]} /><small>{t("Relative objective weight · proposed control")}</small></label>))}<div className="callout"><Icon name="InfoCircle" />{t("The selected model determines which constraints and objectives can be applied.")}</div></> : <><h2>{t("Candidate lineage")}</h2><div className="screening-stages">{t([['VS-024', '128 shortlisted compounds'], ['PP-018', '96 property profiles'], ['MD-007', '24 proposed candidates']].map(([id, label]) => <div key={id}><Icon name="GitBranch" /><div><h3>{t(id)}</h3><p>{t(label)}</p></div><Badge tone="success">{t("Tracked")}</Badge></div>))}</div><Button onClick={() => navigate('experiments')}>{t("Open experiment history")}</Button></>)}</section></div></>;
}
function Mosa() {
  const {
    t
  } = useLocale();
  const [tab, setTab] = useState('Overview');
  const {
    notify
  } = useApp();
  return <><Tabs items={['Overview', 'Inputs', 'Run history']} active={tab} onChange={setTab} /><div className="page-pad mosa-page"><div className="extension-banner"><div className="extension-logo"><Icon name="LayoutGrid" size={34} /></div><div><div className="eyebrow">{t("INDEPENDENT EXTENSION")}</div><h2>{t("MOSA")}</h2><p>{t("A dedicated workspace for your MOSA workflow.")}</p></div><Badge tone="purple">{t("Integration pending")}</Badge></div>{t(tab === 'Run history' ? <Empty title={t("No MOSA runs yet")} icon="History">{t("Your run history will appear here after the module is configured.")}</Empty> : tab === 'Inputs' ? <><div className="section-title"><h2>{t("Module inputs")}</h2><Badge>{t("Separate from pipeline collections")}</Badge></div><label className="upload-zone"><Icon name="CloudUpload" size={36} /><strong>{t("Add MOSA input files")}</strong><span>{t("Format and validation rules will follow the MOSA adapter.")}</span><input type="file" onChange={e => e.target.files[0] && notify(`Selected ${e.target.files[0].name}. MOSA input validation is not integrated.`)} /></label></> : <div className="mosa-overview"><section><h2>{t("Set up your MOSA workspace")}</h2><p className="muted">{t("MOSA has its own inputs, configuration and results. It is not automatically connected to the four research modules.")}</p><div className="screening-stages">{t([['Define the interface', 'Confirm supported input types and output artifacts.'], ['Connect the adapter', 'Add the MOSA execution entry point.'], ['Validate a reference run', 'Compare outputs against the author-provided example.']].map(([h, p], i) => <div key={h}><span>{t(String(i + 1).padStart(2, '0'))}</span><div><h3>{t(h)}</h3><p>{t(p)}</p></div></div>))}</div><Button icon="Upload" onClick={() => setTab('Inputs')}>{t("Prepare inputs")}</Button></section><section className="mosa-config"><h3>{t("Module configuration")}</h3><Field label="Workspace" options={['Kinase discovery / MOSA']} /><Field label="Method" options={['Awaiting module definition']} /><Field label="Execution target" options={['Configure after integration']} /><Button primary disabled icon="PlayerPlay">{t("Run MOSA")}</Button><p className="footnote">{t("Available after the adapter and valid inputs are configured.")}</p></section></div>)}</div></>;
}
function Help() {
  const {
    t
  } = useLocale();
  const {
    navigate
  } = useApp();
  const [open, setOpen] = useState(0);
  const questions = [['How do the research modules connect?', 'A compound collection can pass through representations, virtual screening, property prediction and molecule design. Each adapter preserves the input manifest, method configuration and output artifacts.'], ['Can I work offline?', 'Chemistry tools and workflows run in your browser. Download model and dataset files to run research models on your own machine; model demos here are illustrative.'], ['Where does MOSA fit?', 'MOSA has a standalone generation and editing demo in the model catalog. It previews requests from the local source; real model runs use the author’s code on your own machine.'], ['Are these experimental results?', 'No. All candidate scores, structures, charts, model readiness and run states shown in this prototype are illustrative.'], ['How do I collapse the sidebar?', 'Use the panel button at the left of the top bar. Collapsed navigation retains icons, tooltips and the active-page indicator, and your choice is remembered on this device.']];
  return <div className="page-pad help-page"><div className="help-intro"><Icon name="Book2" size={36} /><h2>{t("Get to know HU LAB")}</h2><p>{t("One workspace for research methods, compounds and reproducible experiments.")}</p></div><div className="help-links">{t([['Hierarchy', 'Explore a pipeline', 'workflows'], ['Cube', 'Browse research models', 'models'], ['Download', 'Download files for offline use', 'datasets']].map(([i, l, p]) => <button key={p} onClick={() => navigate(p)}><Icon name={i} />{t(l)}<Icon name="ArrowUpRight" size={16} /></button>))}</div><h2>{t("Frequently asked questions")}</h2><div className="faq">{t(questions.map(([q, a], i) => <section key={q}><button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>{t(q)}<Icon name={open === i ? 'Minus' : 'Plus'} /></button>{t(open === i && <p>{t(a)}</p>)}</section>))}</div></div>;
}
