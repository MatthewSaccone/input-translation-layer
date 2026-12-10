import { useLocale } from "./i18n";
import {flowAriaLabels} from "./flowAriaLabels";
import { compounds, modelRows } from '../science/js/data';
import React, { useState, useCallback } from 'react';
import { ReactFlow, Background, Controls, ControlButton, useReactFlow, useStore, useStoreApi, useNodesState, useEdgesState, addEdge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useApp, Icon, IconButton, Button, Badge, Field, Tabs, Table } from './App';
export const stages = [['Input collection', 'Database', '12,480 compounds', 'compounds'], ['Representations', 'Puzzle', 'Embeddings ready', 'representations'], ['Virtual screening', 'Zoom', '128 candidates', 'screening'], ['Property prediction', 'ChartBar', '96 profiles', 'prediction'], ['Molecule design', 'Flask', '24 candidates', 'design']];
export function Workspace() {
  const {
    t
  } = useLocale();
  const [tab, setTab] = useState('Workspace'),
    [stage, setStage] = useState(2);
  const {
    setModal
  } = useApp();
  return <><Tabs items={['Workspace', 'Candidates', 'Runs', 'Artifacts']} active={tab} onChange={setTab} />{t(tab === 'Workspace' ? <><div className="pipeline-strip">{t(stages.map(([name, icon, desc], i) => <React.Fragment key={name}><button className={'stage ' + (stage === i ? 'active' : '')} onClick={() => setStage(i)}><Icon name={icon} size={26} /><span><strong>{t(name)}</strong><small>{t(desc)}</small></span><Icon name="CircleCheckFilled" size={15} className="stage-check" /></button>{t(i < 4 && <Icon name="ArrowRight" size={19} className="stage-arrow" />)}</React.Fragment>))}<button className="edit-pipeline" onClick={() => setModal('pipeline')}><Icon name="Pencil" size={17} /><span>{t("Edit pipeline")}</span></button></div><div className="workspace-split"><div className="workspace-left"><Viewer stage={stage} /><RunTable compact /></div><Inspector stage={stage} /></div></> : tab === 'Candidates' ? <div className="page-pad"><CandidateTable /></div> : tab === 'Runs' ? <div className="page-pad"><RunTable /></div> : <div className="page-pad"><Artifacts /></div>)}</>;
}
export function Viewer({
  stage = 2
}) {
  const {
    t
  } = useLocale();
  const {
    selected,
    notify
  } = useApp();
  const [tab, setTab] = useState('Structure'),
    [zoom, setZoom] = useState(1);
  return <section className="viewer-area"><div className="section-title"><h2>{t(stages[stage][0])} <span>{t("/ ")}{t(selected.id)}</span></h2><Badge>{t("Illustrative structure")}</Badge></div><Tabs items={['Structure', 'Ranked candidates']} active={tab} onChange={setTab} />{t(tab === 'Structure' ? <><div className="viewer-toolbar"><span className="viewer-label"><Icon name="Atom" />{t(" Molecular preview")}</span><select aria-label={t("Molecular representation")} onChange={e => notify(`${e.target.value} selected. This image previews the future 3D renderer.`)}><option value={"Ribbon + ligand"}>{t("Ribbon + ligand")}</option><option value={"Ligand"}>{t("Ligand")}</option><option value={"Surface"}>{t("Surface")}</option></select><div className="toolbar-spacer" /><IconButton name="ZoomOut" label="Zoom out" onClick={() => setZoom(x => Math.max(.7, x - .15))} /><span className="zoom-label">{t(Math.round(zoom * 100))}{t("%")}</span><IconButton name="ZoomIn" label="Zoom in" onClick={() => setZoom(x => Math.min(1.7, x + .15))} /><IconButton name="Maximize" label="Fit structure to view" onClick={() => setZoom(1)} /></div><div className="protein-viewport"><img src="/assets/protein-pocket.png" alt={t("Illustrative protein ribbon and ligand within a binding pocket")} style={{
          transform: `scale(${zoom})`
        }} /><div className="viewer-caption"><span className="status-dot" />{t(selected.id)} <span>{t("Selected candidate")}</span></div><div className="viewer-credit">{t("Scientific illustration · demo")}</div></div></> : <div className="viewer-table"><CandidateTable compact /></div>)}</section>;
}
export function Inspector({
  stage = 2
}) {
  const {
    t
  } = useLocale();
  const {
    selected,
    navigate,
    setModal,
    notify
  } = useApp();
  const [tab, setTab] = useState('Candidate');
  return <aside className="inspector"><div className="section-title"><h2>{t(selected.id)}</h2><Badge tone="info">{t(selected.status)}</Badge><IconButton name="Dots" label="Candidate details" onClick={() => setModal('candidate')} /></div><Tabs items={['Candidate', 'Stage setup']} active={tab} onChange={setTab} />{t(tab === 'Candidate' ? <><img src="/assets/compound-structure.png" alt={t("Illustrative candidate molecular scaffold")} className="structure-image" /><dl className="property-list"><div><dt>{t("Model score")}</dt><dd>{t(selected.score)}</dd></div><div><dt>{t("Confidence")}</dt><dd>{t(selected.confidence)}</dd></div><div><dt>{t("Review status")}</dt><dd><Badge tone="info">{t(selected.status)}</Badge></dd></div></dl><small className="muted">{t("Illustrative values · not experimental data")}</small><div className="inspector-section"><h3>{t("Provenance")}</h3><p>{t("Screening ")}<b>{t("VS-024")}</b> <Icon name="ArrowRight" size={14} />{t(" Properties ")}<b>{t("PP-018")}</b></p></div><button className="disclosure" onClick={() => setModal('model')}><Icon name="Settings" />{t("Model & parameters")}<Icon name="ChevronRight" size={15} /></button><Button className="full-width outline-accent" icon="Flask" onClick={() => {
        navigate('design');
        notify(`${selected.id} added as the design seed.`);
      }}>{t("Send to design")}</Button></> : <><div className="inspector-section"><Badge tone="success">{t("Stage ")}{t(String(stage).padStart(2, '0'))}</Badge><h2>{t(stages[stage][0])}</h2><p className="muted">{t("Configure the selected step in your discovery pipeline.")}</p></div><Field label="Input collection" options={['Kinase library · 12,480', 'Screening shortlist · 128']} /><Field label="Output collection" options={['Create new collection', 'Update current shortlist']} /><Field label="Random seed" type="number" placeholder={t("42")} /></>)}<div className="inspector-section stage-config"><h3>{t("Stage ")}{t(String(stage).padStart(2, '0'))}{t(" · ")}{t(stages[stage][0])}</h3><Field label="Pipeline" options={stage === 2 ? ['Yan · 2026+', 'Sugit · 2026+'] : stage === 1 ? ['Zihao · ICLR 2025', 'Gen · ICLR 2025'] : stage === 3 ? ['Yan · 2025', 'Yan · 2026'] : stage === 4 ? ['Gen · ICLR 2026', 'Kyle · NeurIPS 2025'] : ['Standard import']} /></div></aside>;
}
export function CandidateTable({
  compact = false
}) {
  const {
    t
  } = useLocale();
  const {
    selected,
    setSelected,
    setModal,
    exportData,
    navigate
  } = useApp();
  const [q, setQ] = useState(''),
    [filter, setFilter] = useState('All statuses'),
    [sort, setSort] = useState('Model score'),
    [picked, setPicked] = useState(['CMP-0042']);
  const rows = compounds.filter(c => c.id.toLowerCase().includes(q.toLowerCase()) && (filter === 'All statuses' || c.status === filter)).sort((a, b) => sort === 'Confidence' ? b.confidence - a.confidence : a.score - b.score);
  return <section className="candidates"><div className="filter-toolbar"><label className="inline-search"><Icon name="Search" size={17} /><input placeholder={t("Search compounds…")} aria-label={t("Search compounds")} value={q} onChange={e => setQ(e.target.value)} /></label><select aria-label={t("Filter candidate status")} value={filter} onChange={e => setFilter(e.target.value)}>{t(['All statuses', 'Selected', 'Review', 'New'].map(x => <option key={x} value={x}>{t(x)}</option>))}</select><select aria-label={t("Sort candidates")} value={sort} onChange={e => setSort(e.target.value)}><option value={"Model score"}>{t("Model score")}</option><option value={"Confidence"}>{t("Confidence")}</option></select><div className="toolbar-spacer" /><span className="muted">{t(picked.length)}{t(" selected")}</span><Button icon="Download" onClick={exportData}>{t("Export")}</Button></div><Table heads={['', 'Compound', ...(!compact ? ['Scaffold'] : []), 'Model score', 'Confidence', 'Status', '']}>
{t(rows.map(c => <tr key={c.id} className={selected.id === c.id ? 'selected' : ''}><td><input type="checkbox" aria-label={t('Select ' + c.id)} checked={picked.includes(c.id)} onChange={() => setPicked(x => x.includes(c.id) ? x.filter(id => id !== c.id) : [...x, c.id])} /></td><td><button className="compound-cell" onClick={() => {
            setSelected(c);
            setModal('candidate');
          }}><img src="/assets/compound-structure.png" alt={t("")} /><span><b>{t(c.id)}</b><small>{t("Illustrative compound")}</small></span></button></td>{t(!compact && <td>{t(c.scaffold)}</td>)}<td className="number">{t(c.score.toFixed(1))}<div className="tiny-bar"><span style={{
              width: (-c.score - 7) * 25 + '%'
            }} /></div></td><td className="number">{t(c.confidence)}<div className="tiny-bar violet"><span style={{
              width: c.confidence * 100 + '%'
            }} /></div></td><td><Badge tone={c.status === 'Selected' ? 'info' : c.status === 'Review' ? 'warning' : 'muted'}>{t(c.status)}</Badge></td><td><IconButton name="ChevronRight" label={'Inspect ' + c.id} onClick={() => {
            setSelected(c);
            setModal('candidate');
          }} /></td></tr>))}{t(!rows.length && <tr><td colSpan={7}><div className="table-empty">{t("No compounds match this search.")}</div></td></tr>)}</Table>{t(!compact && <div className="table-footer"><span>{t("Showing ")}{t(rows.length)}{t(" illustrative candidates · 128 in collection")}</span><Button icon="ChartBar" disabled={!picked.length} onClick={() => navigate('prediction')}>{t("Evaluate ")}{t(picked.length)}{t(" selected")}</Button></div>)}</section>;
}
export function RunTable({
  compact = false
}) {
  const {
    t
  } = useLocale();
  const {
    runs,
    setModal,
    navigate
  } = useApp();
  const [filter, setFilter] = useState('All'),
    [query, setQuery] = useState('');
  const rows = runs.filter(r => (filter === 'All' || r.status === filter) && (r.id + ' ' + r.module + ' ' + t(r.module)).toLowerCase().includes(query.toLowerCase())).slice(0, compact ? 2 : 20);
  return <section className="runs-section"><div className="section-title"><h2>{t("Experiment runs ")}<span>{t(runs.length)}{t(" runs")}</span></h2><div className="toolbar-spacer" />{t(!compact && <select aria-label={t("Filter experiment status")} value={filter} onChange={e => setFilter(e.target.value)}><option value={"All"}>{t("All")}</option><option value={"Running"}>{t("Running")}</option><option value={"Completed"}>{t("Completed")}</option></select>)}<label className="inline-search"><Icon name="Search" size={15} /><input aria-label={t("Search runs")} placeholder={t("Search runs…")} value={query} onChange={e => setQuery(e.target.value)} /></label>{t(compact && <IconButton name="ArrowUpRight" label="Open all experiments" onClick={() => navigate('experiments')} />)}</div><Table heads={['Run ID', ...(!compact ? ['Module'] : []), 'Status', 'Progress', 'Started', 'Compute', 'Outputs']}>
{t(rows.map(r => <tr key={r.id}><td><button className="text-button" onClick={() => setModal('logs')}>{t(r.id)}</button><small className="table-meta">{t(r.demo ? 'demo-run' : 'a3f9b2c7')}</small></td>{t(!compact && <td>{r.customName ? r.module : t(r.module)}</td>)}<td><Badge tone={r.status === 'Running' ? 'info' : 'success'}>{t(r.status)}</Badge></td><td><div className="progress-cell"><progress max="100" value={r.progress} aria-label={t(r.id + ' progress')} /><span>{t(r.progress)}{t("%")}</span></div></td><td>{t(r.started)}</td><td><span className="inline-icon"><Icon name="Cpu" size={15} />{t(r.compute)}</span></td><td><button className="text-button accent" onClick={() => navigate('compounds')}>{t("View (128)")}</button></td></tr>))}{t(!rows.length && <tr><td colSpan="7"><div className="table-empty">{t("No runs match the current filters.")}</div></td></tr>)}</Table></section>;
}
export function Artifacts() {
  const {
    t
  } = useLocale();
  const {
    notify
  } = useApp();
  const download = name => {
    const text = JSON.stringify({
      artifact: name,
      run: 'EXP-024',
      dataType: 'illustrative',
      note: 'Prototype metadata; no scientific model executed.'
    }, null, 2);
    const url = URL.createObjectURL(new Blob([text], {
      type: 'application/json'
    }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Demo artifact manifest exported.');
  };
  return <><div className="section-title"><h2>{t("Output artifacts")}</h2><Badge>{t("EXP-024")}</Badge></div><Table heads={['Artifact', 'Type', 'Source stage', 'Updated', '']}>
{t([['Screening shortlist', 'Collection', 'Virtual screening'], ['Property profiles', 'Prediction table', 'Property prediction'], ['Experiment manifest', 'Run metadata', 'Pipeline']].map(([name, type, stage]) => <tr key={name}><td><span className="inline-icon"><Icon name="FileDescription" />{t(name)}</span></td><td>{t(type)}</td><td>{t(stage)}</td><td>{t("Oct 8, 2026")}</td><td><Button icon="Download" onClick={() => download(name)}>{t("Manifest")}</Button></td></tr>))}</Table></>;
}
const initialNodes = stages.map(([label, icon, desc], i) => ({
  id: String(i),
  position: {
    x: i < 4 ? i * 215 : 645,
    y: i < 4 ? 80 : 260
  },
  data: {
    label: <FlowLabel icon={icon} label={label} desc={desc} />
  },
  style: {
    width: 180,
    background: '#122630',
    border: '1px solid #35505d',
    borderRadius: 7,
    color: '#e7f3f9'
  },
  type: i === 0 ? 'input' : undefined
}));
const initialEdges = [0, 1, 2, 3].map(i => ({
  id: 'e' + i,
  source: String(i),
  target: String(i + 1),
  type: 'smoothstep',
  style: {
    stroke: '#54808f'
  }
}));
export function PipelineEditor() {
  const {
    t
  } = useLocale();
  const {
    setModal,
    setDraftSaved,
    notify
  } = useApp();
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes.map(n => ({
      ...n,
      position: JSON.parse(localStorage.getItem('hu-pipeline-layout') || '{}')[n.id] || n.position
    }))),
    [edges, setEdges, onEdgesChange] = useEdgesState(JSON.parse(localStorage.getItem('hu-pipeline-edges') || 'null') || initialEdges);
  const onConnect = useCallback(p => setEdges(e => addEdge(p, e)), [setEdges]);
  return <><p className="muted">{t("Drag stages to arrange the workflow. Connect ports to define the flow. MOSA remains independent.")}</p><div className="flow-canvas"><ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} fitView ariaLabelConfig={flowAriaLabels(t)} colorMode="dark"><Background gap={20} color="#27404d" /><PipelineControls /></ReactFlow></div><div className="modal-actions"><Button onClick={() => {
        setNodes(initialNodes);
        setEdges(initialEdges);
      }}>{t("Reset layout")}</Button><Button primary onClick={() => {
        localStorage.setItem('hu-pipeline-layout', JSON.stringify(Object.fromEntries(nodes.map(n => [n.id, n.position]))));
        localStorage.setItem('hu-pipeline-edges', JSON.stringify(edges));
        setDraftSaved(true);
        setModal(null);
        notify('Pipeline layout saved on this device.');
      }}>{t("Apply layout")}</Button></div></>;
}
function PipelineControls(){
  const {t}=useLocale();
  const {zoomIn,zoomOut,fitView}=useReactFlow();
  const store=useStoreApi();
  const interactive=useStore(s=>s.nodesDraggable||s.nodesConnectable||s.elementsSelectable);
  const minZoomReached=useStore(s=>s.transform[2]<=s.minZoom);
  const maxZoomReached=useStore(s=>s.transform[2]>=s.maxZoom);
  const toggle=()=>store.setState({nodesDraggable:!interactive,nodesConnectable:!interactive,elementsSelectable:!interactive});
  return <Controls showZoom={false} showFitView={false} showInteractive={false}>
    <ControlButton aria-label={t('Zoom In')} title={t('Zoom In')} disabled={maxZoomReached} onClick={()=>zoomIn()}><Icon name="Plus" size={16}/></ControlButton>
    <ControlButton aria-label={t('Zoom Out')} title={t('Zoom Out')} disabled={minZoomReached} onClick={()=>zoomOut()}><Icon name="Minus" size={16}/></ControlButton>
    <ControlButton aria-label={t('Fit View')} title={t('Fit View')} onClick={()=>fitView()}><Icon name="Maximize" size={16}/></ControlButton>
    <ControlButton aria-label={t('Toggle Interactivity')} title={t('Toggle Interactivity')} aria-pressed={interactive} onClick={toggle}><Icon name={interactive?'Pointer':'ShieldLock'} size={16}/></ControlButton>
  </Controls>;
}
function FlowLabel({
  icon,
  label,
  desc
}) {
  const {
    t
  } = useLocale();
  return <div className="flow-node-content"><Icon name={icon} /><strong>{t(label)}</strong><small>{t(desc)}</small></div>;
}
