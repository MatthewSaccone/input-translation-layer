import {MOSA_GOALS,mosaRequestRows} from './mosaGoals.js';
import {catalogRuntime,modelManifest} from './modelRegistry.js';
import {readParams} from './paramSchema.js';
// Real HU Lab papers and their public code. Fields come from the lab's own code
// index (phulab.org/software) and each repository's README; `weights` says what
// the authors have actually published, so a page never implies a checkpoint
// exists when it does not.
export const researchModels = [
  {id:'mumo',name:'MuMo',author:'Jing',publication:'NeurIPS 2025',task:'Representations',year:2025,repo:'https://github.com/zihao-jing/MuMo',weights:'released',license:'MIT',
   inputs:{en:'CSV with a smiles column and a label column, preprocessed into JSONL with the molecular graph and 3D geometry.',zh:'含 smiles 列与标签列的 CSV，预处理为含分子图与 3D 几何的 JSONL。'},
   outputs:{en:'Molecular property predictions over 22 TDC and MoleculeNet tasks, plus a batch IC50 inference script.',zh:'22 个 TDC/MoleculeNet 任务的分子性质预测，并带批量 IC50 推理脚本。'}},
  {id:'edt-former',name:'EDT-Former',author:'Jing',publication:'ICLR 2026',task:'Representations',year:2026,repo:'https://github.com/zihao-jing/EDT-Former',weights:'released',license:'MIT',
   inputs:{en:'A molecular graph with a text instruction.',zh:'分子图加文本指令。'},
   outputs:{en:'Text answers for forward reaction prediction, retrosynthesis, reagent prediction, molecule design and molecular QA. Weights are an 8B model, so a server GPU is required.',zh:'正向反应预测、逆合成、试剂预测、分子设计与分子问答的文本回答。权重为 8B 模型，需服务器 GPU。'}},
  {id:'cuttlefish',name:'Cuttlefish',author:'Jing',publication:'ICML 2026',task:'Representations',year:2026,repo:'https://github.com/zihao-jing/Cuttlefish',weights:'released',license:'MIT',
   inputs:{en:'Parquet or JSONL with modality (molecule, protein, DNA, RNA), node_feat, pos (3D coordinates in Å), edge_index, and messages for the prompt.',zh:'parquet 或 JSONL，含 modality（分子/蛋白/DNA/RNA）、node_feat、pos（3D 坐标 Å）、edge_index，以及作为提示的 messages。'},
   outputs:{en:'JSONL text answers grounded in the submitted structure.',zh:'基于所给结构的 JSONL 文本回答。'}},
  {id:'cl-mfap',name:'CL-MFAP',author:'Zhou',publication:'ICLR 2025',task:'Representations',year:2025,repo:'https://github.com/CLMFAP/CLMFAP_Ver.1',weights:'pending',license:'unstated',
   inputs:{en:'CSV with a smiles column, canonicalized with RDKit.',zh:'含 smiles 列的 CSV，用 RDKit 规范化。'},
   outputs:{en:'Property and antibiotic-activity scores written to results_test.csv. Inference needs a pretrained checkpoint that has not been published yet.',zh:'性质与抗生素活性分数，写入 results_test.csv。推理需要尚未公开的预训练权重。'}},
  {id:'graphban',name:'GraphBAN',author:'Hadipour',publication:'Nature Communications 2025',task:'Virtual screening',year:2025,repo:'https://github.com/HamidHadipour/GraphBAN',weights:'released',license:'MIT',runsLocally:true,runtime:catalogRuntime('graphban'),
   inputs:{en:'CSV with three columns: SMILES, Protein (amino-acid sequence) and Y.',zh:'三列 CSV：SMILES、Protein（氨基酸序列）、Y。'},
   outputs:{en:'Compound-protein interaction probability between 0 and 1, with a metrics CSV. Splits for BindingDB, BioSNAP, KIBA, C. elegans and PDBbind 2016 ship with the repository.',zh:'化合物-蛋白相互作用概率 0–1，并输出指标 CSV。仓库附带 BindingDB、BioSNAP、KIBA、C. elegans、PDBbind 2016 的数据划分。'}},
  {id:'ingnn-dti',name:'iNGNN-DTI',author:'Sun',publication:'Bioinformatics 2024',task:'Virtual screening',year:2024,repo:'https://github.com/syan1992/iNGNN-DTI',weights:'pending',license:'unstated',
   inputs:{en:'Drug SMILES as a molecular graph plus a Chemformer encoding; a protein sequence folded with AlphaFold2, then turned into a Cα contact map and an ESM embedding.',zh:'药物 SMILES 转分子图并加 Chemformer 编码；蛋白序列经 AlphaFold2 得结构，再转 Cα 接触图与 ESM 嵌入。'},
   outputs:{en:'Binary drug-target interaction prediction. Preprocessing needs AlphaFold2, so it is heavier than GraphBAN.',zh:'药物-靶点相互作用二分类。预处理需先跑 AlphaFold2，比 GraphBAN 重。'}},
  {id:'cazi-mbn',name:'CAZI-MBN',author:'Deng',publication:'ICLR 2026',task:'Virtual screening',year:2026,repo:'https://github.com/alanadeng/CAZI-MBN',weights:'pending',license:'MIT',
   inputs:{en:'Per-layer adjacency matrices assembled into a supra-adjacency matrix, plus sequence embeddings from ChemBERTa (SMILES), DNABERT-2 (genes) and ESM-2 (proteins).',zh:'各层邻接矩阵拼成的超邻接矩阵，加 ChemBERTa（SMILES）、DNABERT-2（基因）、ESM-2（蛋白）的序列嵌入。'},
   outputs:{en:'Multi-label interaction-type scores per entity pair; in zero-shot mode it predicts for unseen entities from sequence embeddings alone.',zh:'实体对的多标签相互作用类型分数；零样本模式下仅凭序列嵌入预测未见实体。'}},
  {id:'hts-chemprop',name:'HTS antibacterial model',author:'Rahman & Liu',publication:'PLoS Comput Biol 2022',task:'Property prediction',year:2022,repo:'https://github.com/LCY02/HTS-B-cenocepacia-Chemprop',weights:'released',license:'unstated',
   inputs:{en:'SMILES CSV in Chemprop format, optionally with RDKit descriptors or Morgan fingerprints.',zh:'Chemprop 格式的 SMILES CSV，可选加 RDKit 描述符或 Morgan 指纹。'},
   outputs:{en:'Antibacterial activity as a classification probability or a regression value. Published weights load straight into Chemprop predict, so this is the lowest-effort model to connect.',zh:'抗菌活性的分类概率或回归值。已发布权重可直接由 Chemprop predict 加载，接入成本最低。'}},
  {id:'abt-mpnn',name:'ABT-MPNN',author:'Liu',publication:'J Cheminformatics 2023',task:'Property prediction',year:2023,repo:'https://github.com/LCY02/ABT-MPNN',weights:'pending',license:'MIT',
   inputs:{en:'CSV whose first column is smiles and one column per task, plus precomputed .npz features (adjacency, distance and Coulomb matrices, RDKit 2D descriptors).',zh:'CSV 首列为 smiles，其余每列一个任务；另需预计算的 .npz 特征（邻接、距离、库仑矩阵与 RDKit 2D 描述符）。'},
   outputs:{en:'A prediction CSV from predict.py and attention maps from see_attention.py. The inference entry point is documented; only a published checkpoint is missing.',zh:'predict.py 输出预测 CSV，see_attention.py 输出注意力热图。推理入口已有文档，只差公开的权重。'}},
  {id:'molgraph-xlstm',name:'MolGraph-xLSTM',author:'Sun',publication:'Communications Chemistry 2025',task:'Property prediction',year:2025,repo:'https://github.com/syan1992/MolGraph-xLSTM',weights:'pending',license:'MIT',
   inputs:{en:'A dataset name with pre-split train, validation and test files of SMILES.',zh:'数据集名称，以及已划分好的 SMILES 训练/验证/测试文件。'},
   outputs:{en:'Property predictions, classification or regression. Ten MoleculeNet and twelve TDC ADMET datasets ship with the repository.',zh:'性质预测（分类或回归）。仓库附带 10 个 MoleculeNet 与 12 个 TDC ADMET 数据集。'}},
  {id:'interval-moe',name:'Interval-Aware MoE',author:'Sun',publication:'J Chem Inf Model 2026',task:'Property prediction',year:2026,repo:'https://github.com/syan1992/Interval-Aware-Mixture-of-Expert',weights:'pending',license:'unstated',
   inputs:{en:'Not documented in the repository yet; the README shows only a training-loop sketch.',zh:'仓库尚无输入格式文档，README 只给了训练循环示意。'},
   outputs:{en:'Regression predictions for imbalanced molecular property targets.',zh:'针对不平衡分子性质目标的回归预测。'}},
  {id:'bscl',name:'BSCL',author:'Sun',publication:'IEEE BIBM 2022',task:'Property prediction',year:2022,repo:'https://github.com/syan1992/BSCL',weights:'pending',license:'unstated',
   inputs:{en:'Pre-split datasets; examples cover freesolv, delaney, lipophilicity, bace, sider, tox21 and clintox.',zh:'已划分的数据集；示例含 freesolv、delaney、lipophilicity、bace、sider、tox21、clintox。'},
   outputs:{en:'The best validation model and test results written to save/.',zh:'最优验证模型与测试结果，写入 save/。'}},
  {id:'fusionclm',name:'FusionCLM',author:'Lu',publication:'J Cheminformatics 2025',task:'Property prediction',year:2025,repo:'https://github.com/Yutong-Lu/FusionCLM',weights:'pending',license:'unstated',
   inputs:{en:'SMILES datasets for the first level (ChemBERTa-2, MoLFormer, MolBERT); the second level consumes their predictions and embeddings.',zh:'第一层（ChemBERTa-2、MoLFormer、MolBERT）吃 SMILES 数据集；第二层吃它们的预测与嵌入。'},
   outputs:{en:'Meta-model classification or regression predictions. Two stacked stages and two conda environments make an offline bundle heavy.',zh:'元模型的分类或回归预测。两层堆叠、两个 conda 环境，离线打包较重。'}},
  {id:'mtb-cgip-pred',name:'Mtb CGIP MoA',author:'Liu',publication:'J Cheminformatics 2022',task:'Property prediction',year:2022,repo:'https://github.com/LCY02/Mtb_CGIP_Pred',weights:'partial',license:'unstated',
   inputs:{en:'A SMILES molecular graph plus 200 RDKit descriptors as .npz; the chemical-genetic interaction CSVs ship with the repository.',zh:'SMILES 分子图加 200 维 RDKit 描述符（.npz）；化学-遗传互作 CSV 已随仓库提供。'},
   outputs:{en:'Probabilities for 13 gene clusters, turned into mechanism-of-action calls with per-cluster cutoffs. Ensemble folders are in the repository but their checkpoint contents still need checking.',zh:'13 个基因簇的概率，按各簇阈值给出作用机制判定。仓库内有集成模型目录，但其中是否含 checkpoint 仍需核对。'}},
  {id:'ges-ppi',name:'GES-PPI ΔΔG',author:'Zhang',publication:'J Cheminformatics 2025',task:'Property prediction',year:2025,repo:'https://github.com/Caiya-Zhang/GES_PPI_for_binding_affinity_prediction',weights:'pending',license:'Apache-2.0',
   inputs:{en:'A 3D complex structure in PDB, pruned to the mutated residues and their neighbours, plus an ESM sequence embedding. Structure preparation uses Rosetta 3.13.',zh:'PDB 格式的 3D 复合物结构，裁剪到突变残基及其邻居，并加 ESM 序列嵌入。结构预处理需 Rosetta 3.13。'},
   outputs:{en:'The change in protein-protein binding free energy (ΔΔG) on mutation, using graph learning, ESM embeddings and local complex structure.',zh:'通过图学习、ESM 嵌入和复合物局部结构，预测突变引起的蛋白-蛋白结合自由能变化 ΔΔG。'}},
  // The author shared a portable sampling package (code plus the ZINC15 checkpoint),
  // so this is the second model that runs on the user's own machine. `runsLocally`
  // marks that; `local` stays false because it is a published paper model rather than
  // the lab's own project, so the MOSA request UI does not apply to it.
  {id:'rl-diffusion',name:'RL-Diffusion',author:'Chen',publication:'NeurIPS 2025',task:'Molecule design',year:2025,repo:'https://github.com/Kyle4490/RL-Diffusion',weights:'released',license:'MIT',runsLocally:true,
   runtime:catalogRuntime('rl-diffusion'),
   inputs:{en:'No input molecule: a sample count, an optional heavy-atom count, and optional qed, sas and affinity targets. Left out, each property keeps the experiment’s own sampling.',zh:'不需要输入分子：给定采样数量、可选的重原子数，以及可选的 qed、sas、affinity 目标值。留空则沿用实验自带的采样分布。'},
   outputs:{en:'3D molecules as SDF, SMILES and XYZ, with the conditions each sample was drawn for and an RDKit validity rate. The shared package samples the ZINC15 checkpoint on CPU or CUDA; it does not dock, so QuickVina2 and an NVIDIA GPU are not needed.',zh:'3D 分子（SDF、SMILES、XYZ），附每个样本的条件取值与 RDKit 有效率。所分享的推理包在 CPU 或 CUDA 上采样 ZINC15 权重，不做对接，因此不需要 QuickVina2 与 NVIDIA GPU。'}},
  {id:'mac-amp',name:'MAC-AMP',author:'Zhou',publication:'ICLR 2026',task:'Molecule design',year:2026,repo:'https://github.com/CLMFAP/MAC-AMP_v1',weights:'pending',license:'MIT',
   inputs:{en:'Peptide sequences with MIC data; the repository does not document the file format yet.',zh:'肽序列与 MIC 数据；仓库尚未写明文件格式。'},
   outputs:{en:'Candidate antimicrobial peptide sequences with multi-objective scores and predicted structures. Peptides are not small molecules, so this entry sits in molecule design until a peptide group exists.',zh:'候选抗菌肽序列及多目标评分与预测结构。肽不是小分子，在新增多肽分组之前暂归分子设计。'}},
].map(m=>({...m,title:`${m.name} · ${m.publication}`,local:false}));
researchModels.push({id:'mosa',name:'MOSA',author:'HU Lab',publication:'Local research project',task:'Molecular generation & editing',year:2026,title:'MOSA',local:true,weights:'pending',repo:'',license:'internal',
 inputs:{en:'A source SMILES, or <EMPTY> for de novo generation, with property conditions.',zh:'源分子 SMILES，或 de novo 时填 <EMPTY>，并给出性质条件。'},
 outputs:{en:'One sampled molecule as plan and smiles, scored on the conditions you set.',zh:'一个采样分子，输出 plan 与 smiles，并按你设定的条件打分。'},
 runtime:catalogRuntime('mosa')});
// Models the desktop app and `hulab run` can execute on the user's own machine.
// MOSA is the lab's own project (`local`); a paper model that ships runnable
// weights sets `runsLocally`.
export const runsLocally = model => Boolean(model?.local || model?.runsLocally);
export const localRunModels = () => researchModels.filter(runsLocally);
// Card-length summaries of input and output. Full detail stays in inputs/outputs and the docs.
export const MODEL_BRIEFS = {
  'mumo': {inputs: {en: 'SMILES + label CSV', zh: 'SMILES 与标签 CSV'}, outputs: {en: 'Property predictions', zh: '分子性质预测'}},
  'edt-former': {inputs: {en: 'Molecular graph + text prompt', zh: '分子图 + 文本指令'}, outputs: {en: 'Text answers on chemistry tasks', zh: '化学任务的文本回答'}},
  'cuttlefish': {inputs: {en: '3D structure + prompt', zh: '3D 结构 + 提示词'}, outputs: {en: 'Structure-grounded text answers', zh: '基于结构的文本回答'}},
  'cl-mfap': {inputs: {en: 'SMILES CSV', zh: 'SMILES CSV'}, outputs: {en: 'Antibiotic-activity scores', zh: '抗生素活性分数'}},
  'graphban': {inputs: {en: 'SMILES · human PIN1', zh: 'SMILES · 人类 PIN1'}, outputs: {en: 'Interaction score 0–1', zh: '相互作用评分 0–1'}},
  'ingnn-dti': {inputs: {en: 'SMILES + protein sequence', zh: 'SMILES + 蛋白序列'}, outputs: {en: 'Drug–target interaction yes/no', zh: '药物-靶点是否相互作用'}},
  'cazi-mbn': {inputs: {en: 'Multiplex network + sequences', zh: '多重网络 + 序列嵌入'}, outputs: {en: 'Interaction-type scores', zh: '相互作用类型分数'}},
  'hts-chemprop': {inputs: {en: 'SMILES CSV', zh: 'SMILES CSV'}, outputs: {en: 'Antibacterial activity', zh: '抗菌活性'}},
  'abt-mpnn': {inputs: {en: 'SMILES + precomputed features', zh: 'SMILES + 预计算特征'}, outputs: {en: 'Predictions + attention maps', zh: '预测值与注意力图'}},
  'molgraph-xlstm': {inputs: {en: 'SMILES dataset splits', zh: 'SMILES 数据集划分'}, outputs: {en: 'Property predictions', zh: '分子性质预测'}},
  'interval-moe': {inputs: {en: 'Molecular dataset', zh: '分子数据集'}, outputs: {en: 'Regression on imbalanced targets', zh: '不平衡目标的回归值'}},
  'bscl': {inputs: {en: 'SMILES dataset splits', zh: 'SMILES 数据集划分'}, outputs: {en: 'Property predictions', zh: '分子性质预测'}},
  'fusionclm': {inputs: {en: 'SMILES dataset', zh: 'SMILES 数据集'}, outputs: {en: 'Stacked-model predictions', zh: '堆叠模型的预测值'}},
  'mtb-cgip-pred': {inputs: {en: 'SMILES + RDKit descriptors', zh: 'SMILES + 描述符'}, outputs: {en: 'Mechanism-of-action calls', zh: '作用机制判定'}},
  'ges-ppi': {inputs: {en: 'Mutant complex structure (PDB)', zh: '突变复合物结构 PDB'}, outputs: {en: 'ΔΔG of binding', zh: '结合自由能变化 ΔΔG'}},
  'rl-diffusion': {inputs: {en: 'Sample count + property targets', zh: '采样数量 + 性质目标'}, outputs: {en: 'Generated 3D molecules', zh: '生成的 3D 分子'}},
  'mac-amp': {inputs: {en: 'Peptide sequences + MIC', zh: '肽序列 + MIC 数据'}, outputs: {en: 'Candidate antimicrobial peptides', zh: '候选抗菌肽'}},
  'mosa': {inputs: {en: 'Source SMILES + conditions', zh: '源分子 + 性质条件'}, outputs: {en: 'One generated molecule', zh: '一个生成分子'}},
};
// One research-agent avatar per paper (design/agent-avatars/manifest.json holds all 30).
// Unassigned avatars stay free for the next papers.
export const MODEL_AVATARS = {
  mumo: 'agent-22-fuchsia-crystallographer', 'edt-former': 'agent-15-maroon-scribe', cuttlefish: 'agent-27-sapphire-diver',
  'cl-mfap': 'agent-06-cobalt-inspector', graphban: 'agent-10-garnet-cartographer', 'ingnn-dti': 'agent-21-pine-astronomer',
  'cazi-mbn': 'agent-17-indigo-broadcaster', 'hts-chemprop': 'agent-13-citron-sentinel', 'abt-mpnn': 'agent-01-tidal-scholar',
  'molgraph-xlstm': 'agent-19-plum-clockmaker', 'interval-moe': 'agent-30-opal-harmonist', bscl: 'agent-09-frost-thinker',
  fusionclm: 'agent-12-lilac-alchemist', 'mtb-cgip-pred': 'agent-28-sage-mycologist', 'ges-ppi': 'agent-24-scarlet-engineer',
  'rl-diffusion': 'agent-03-violet-navigator', 'mac-amp': 'agent-11-jade-botanist', mosa: 'agent-20-apricot-chemist',
};
export const avatarFile = id => MODEL_AVATARS[id] ? `assets/agents/thumbs/${MODEL_AVATARS[id]}-256.webp` : '';
export const taskIcons = {'Representations':'Puzzle','Virtual screening':'Zoom','Property prediction':'ChartBar','Molecule design':'Flask','Molecular generation & editing':'Atom'};
export const taskDescriptions = {
 'Representations':'Explore molecular representations with a standalone input and embedding preview.',
 'Virtual screening':'Test a screening request and inspect a ranked candidate preview.',
 'Property prediction':'Choose endpoints and preview a molecular property report.',
 'Molecule design':'Configure a design request and inspect example candidates.',
 'Molecular generation & editing':'Property-conditioned de novo generation and source-conditioned molecular editing.'
};
export {MOSA_GOALS} from './mosaGoals.js';
export const MOSA_SYSTEM='You are one molecular causal language model for de-novo construction and source-conditioned editing. Follow every explicitly listed condition. Infer the mode only from whether source is <EMPTY> or a molecule. Return exactly {"plan":"BUILD","smiles":"CANONICAL_SMILES"} or {"plan":"MODIFY","smiles":"CANONICAL_SMILES"}. No prose or markdown.';
export function buildMosaRequest(form){return {condition_id:'ui-preview',task_mode:form.mosaMode,messages:[{role:'system',content:MOSA_SYSTEM},{role:'user',content:JSON.stringify({source:form.mosaMode==='de_novo'?'<EMPTY>':form.input,conditions:form.conditions.map(c=>({property:c.property,goal:c.goal==='around'?{around:Number(c.target)}:c.goal}))})}]};}
// ---- Demo forms -------------------------------------------------------------
// The Demo tab on a model page. A model whose runner takes schema flags
// (RL-Diffusion) gets its form from the manifest parameters, so the page can
// never ask for something the runner does not accept; MOSA keeps its goal and
// condition form. Outputs here are illustrative example structures, picked
// deterministically from the request so two different requests do not show the
// same example, and never an inference result.
export const DEMO_SHOWN = 8;
/** The run parameters of a model whose runner takes schema flags, else null. */
export const demoParameterSchema = model => {
 const manifest = modelManifest(typeof model === 'string' ? model : model?.id);
 return manifest?.runtime?.inputs === 'parameters' && manifest.weights?.check !== 'runner-managed' ? (manifest.parameters || null) : null;
};
/** Sampling settings (they have a default) and optional property targets (they do not). */
export function parameterGroups(schema){
 const entries = Object.entries(schema?.properties || {});
 return {settings: entries.filter(([, spec]) => spec.default !== undefined),
         targets: entries.filter(([, spec]) => spec.default === undefined)};
}
const parameterDefaults = schema => Object.fromEntries(Object.entries(schema?.properties || {}).map(([key, spec]) => [key, spec.default === undefined ? '' : String(spec.default)]));
/** The filled-in parameters, checked and defaulted the way the runner reads them. Throws on a bad value. */
export function demoParameterValues(schema, params = {}, options = {}){
 const given = Object.fromEntries(Object.entries(params).filter(([, value]) => String(value ?? '').trim() !== ''));
 return readParams(schema, given, {label: key => key, ...options});
}
export const defaultDemo = model=>({input:model.local?'':'CC(=O)Oc1ccccc1C(=O)O',target:'kinase_target.pdb',count:'8',view:'SMILES',endpoints:['Activity','Solubility'],mosaMode:'de_novo',goal:MOSA_GOALS[0].id,mosaCount:'4',conditions:MOSA_GOALS[0].conditions.map(c=>({...c})),params:parameterDefaults(demoParameterSchema(model)),result:null});
export function validateDemo(model,form){
 const schema=demoParameterSchema(model);
 if(schema){try{demoParameterValues(schema,form.params);return '';}catch(error){return error.message;}}
 if((!model.local||form.mosaMode==='edit')&&!form.input.trim())return 'Enter a molecule before running the demo.';
 if(form.input.length>4000)return 'Keep the demo input under 4,000 characters.';
 if(model.task==='Property prediction'&&!form.endpoints.length)return 'Select at least one endpoint.';
 if(model.local&&(!form.conditions.length||form.conditions.some(c=>c.goal==='around'&&(c.target.trim()===''||!Number.isFinite(Number(c.target))))))return 'Provide a numeric target for each around condition.';
 return '';
}
export function buildDemoRequest(model,form){
 const schema=demoParameterSchema(model);
 if(schema){
  let parameters={};
  try{parameters=demoParameterValues(schema,form.params);}catch{parameters={};}
  return {model:model.id,parameters};
 }
 if(model.local)return buildMosaRequest(form);
 const request={model:model.id,input:form.input};
 if(model.task==='Representations')request.view=form.view;
 if(model.task==='Virtual screening')request.target=form.target;
 if(model.task==='Property prediction')request.endpoints=form.endpoints;
 if(model.task==='Molecule design')request.count=Number(form.count);
 return request;
}
// Example structures for the demo output. Small, published, unremarkable molecules:
// they stand in for "a structure appears here", not for anything this model proposed.
const DEMO_STRUCTURES={
 'rl-diffusion':['CC1=CC(=O)NC(=O)N1','CC(=O)N1CCCC1C(=O)O','Cc1ccc(cc1)C(=O)NO','NS(=O)(=O)c1ccc(Cl)cc1','CCOC(=O)c1cnc[nH]1','NC(=O)c1ccncc1','Cn1ccnc1CO','OC(=O)C1CCOCC1','FC(F)(F)c1ccc(O)cc1','OCc1ccco1','CN1CCN(C)CC1','O=C1CCCO1'],
 mosa:['COc1ccc(CN2CCOCC2)cc1','O=C(Nc1ccccc1)c1ccc(O)cc1','CC(C)Oc1ccc(C(=O)N2CCCC2)cc1','CC(=O)Nc1ccc(O)cc1','NS(=O)(=O)c1ccc(CO)cc1','O=C(NCC1CCNCC1)c1ccc(Cl)cc1','CCN(CC)C(=O)c1ccc(N)cc1','O=C1CCCN1c1ccc(F)cc1','COc1ccc2nccc(Oc3ccccc3)c2c1','OCCN1CCN(c2ccccc2)CC1','Cc1nc(N)sc1C(=O)NC1CCOCC1','O=S(=O)(N1CCOCC1)c1ccccc1'],
};
const seedOf=text=>{let hash=2166136261;for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619);}return hash>>>0;};
/** The same request always picks the same examples; a different one picks others. */
function exampleStructures(modelId,count,seedText){
 const pool=DEMO_STRUCTURES[modelId]||DEMO_STRUCTURES.mosa;
 const order=pool.map((smiles,index)=>[seedOf(seedText+':'+index),smiles]).sort((a,b)=>a[0]-b[0]).map(entry=>entry[1]);
 return order.slice(0,Math.max(1,Math.min(count,order.length)));
}
export function simulateDemo(model,form){
 const request=buildDemoRequest(model,form);
 const schema=demoParameterSchema(model);
 let output;
 if(schema){
  const values=request.parameters||{};
  const requested=Number(values.count)||1;
  const targetKeys=parameterGroups(schema).targets.map(([key])=>key);
  output={requested,shown:Math.min(requested,DEMO_SHOWN),
   targets:Object.fromEntries(targetKeys.filter(key=>values[key]!==undefined).map(key=>[key,values[key]])),
   molecules:exampleStructures(model.id,Math.min(requested,DEMO_SHOWN),JSON.stringify(values)).map((smiles,index)=>({index:index+1,smiles}))};
 }
 else if(model.local){
  const rows=mosaRequestRows(form);
  const examples=exampleStructures(model.id,rows.length,JSON.stringify(rows[0]||{}));
  output={candidates:rows.map((row,index)=>({condition_id:row.condition_id,plan:row.task_mode==='edit'?'MODIFY':'BUILD',smiles:examples[index%examples.length]})),
   source:rows[0]?.source||'<EMPTY>',conditions:rows[0]?.conditions||[]};
 }
 else if(model.task==='Representations')output={embedding:[.12,-.38,.71,.24,-.06,.53,.18,-.21],dimensions_shown:8};
 else if(model.task==='Virtual screening')output={candidates:[{id:'CMP-0042',score:-10.2},{id:'CMP-0108',score:-9.8},{id:'CMP-0186',score:-9.6}]};
 else if(model.task==='Property prediction')output={profiles:form.endpoints.map((endpoint,i)=>({endpoint,normalized_score:[.82,.64,.71][i]}))};
 else output={plan:'BUILD',smiles:'CCOc1ccccc1',note:'Fixed illustration; not an inference result and not optimized for the requested conditions.'};
 return {model_id:model.id,execution:'ui-simulation',request,output};
}
