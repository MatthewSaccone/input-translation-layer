// Documentation for every model and application, in Chinese and English.
// Model entries are built from the catalog so a doc can never claim a capability
// the catalog does not list; application entries record the parameters the tool
// actually uses in code, so the numbers here match what runs in the browser.
import {researchModels, MODEL_BRIEFS} from '../science/js/modelCatalog.js';
import {applications} from './applicationCatalog.js';
import {MORGAN_OPTIONS} from '../science/js/molecularSimilarity.js';
import {docContent} from '../science/js/docContent.js';
import {guides} from './guides.js';

export {guides};

const LICENCE_ZH = {'Apache-2.0': 'Apache-2.0', 'MIT': 'MIT', internal: '实验室内部', unstated: '未注明'};

const WEIGHTS_TEXT = {
  released: {en: 'The authors have published trained weights, so this model can be connected for real inference once a runtime is available.',
             zh: '作者已发布训练好的权重，只要配好运行环境就能接入真实推理。'},
  partial: {en: 'The repository contains model folders, but whether usable checkpoints are inside still needs checking.',
            zh: '仓库内有模型目录，但其中是否含可用的 checkpoint 仍需核对。'},
  pending: {en: 'No trained weights have been published yet. Running this model means training it first.',
            zh: '尚未发布训练好的权重。要用这个模型，需要先自行训练。'},
};

function fallbackModelDoc(model) {
  const repoName = model.repo ? model.repo.replace('https://github.com/', '') : '';
  return {
    id: model.id,
    kind: 'model',
    name: model.name,
    group: model.task,
    publication: model.publication,
    title: {en: model.name, zh: model.name},
    summary: {en: `${model.task} · ${model.publication}`, zh: `${model.task} · ${model.publication}`},
    sections: [
      {heading: {en: 'Overview', zh: '概述'}, paragraphs: [
        {en: `${model.name} comes from ${model.publication} (${model.author}).`,
         zh: `${model.name} 出自 ${model.publication}（${model.author}）。`},
        model.repo
          ? {en: `Code: ${repoName}. Licence: ${model.license}.`, zh: `代码仓库：${repoName}。开源协议：${LICENCE_ZH[model.license] || model.license}。`}
          : {en: 'This is the lab’s own project; the source is local rather than on GitHub.', zh: '这是实验室自有项目，源码在本地而非 GitHub。'},
      ], links: model.repo ? [{label: repoName, url: model.repo}] : []},
      {heading: {en: 'Input', zh: '输入'}, paragraphs: [model.inputs]},
      {heading: {en: 'Output', zh: '输出'}, paragraphs: [model.outputs]},
      {heading: {en: 'Weights and data', zh: '权重与数据'}, paragraphs: [WEIGHTS_TEXT[model.weights] || WEIGHTS_TEXT.pending]},
      {heading: {en: 'Using it here', zh: '在平台上怎么用'}, paragraphs: [
        {en: 'Open the model page, add it to My models to keep it at hand, and use the Demo tab to see the request this model expects. Export request JSON gives you the exact payload.',
         zh: '打开模型页面，用"添加到我的模型"把它放进常用列表；Demo 标签页可以看到这个模型需要的请求格式，"导出请求 JSON"会给出完整的请求体。'},
        {en: 'Demo outputs on this site are illustrative placeholders, not predictions from the published model. Download available files and run research models on your own machine.',
         zh: '站内 Demo 的输出是示意用的占位结果，不是已发表模型的预测。下载已提供的文件后，在自己的机器上运行研究模型。'},
      ]},
    ],
  };
}

const APP_DOCS = {
  'molecule-render': {
    usage: [
      {en: 'Paste a SMILES string, or upload a MOL, SDF or other small-molecule file. The 2D depiction is drawn by RDKit from the parsed graph.',
       zh: '粘贴 SMILES，或上传 MOL、SDF 等小分子文件。2D 结构图由 RDKit 根据解析出的分子图绘制。'},
      {en: 'A file that carries 3D coordinates is shown with those coordinates. A SMILES string carries no coordinates, so nothing in the view should be read as a measured conformation.',
       zh: '带 3D 坐标的文件会按原坐标显示。SMILES 本身不含坐标，所以图中的三维形态不能当作实测构象。'},
    ],
    limits: [
      {en: 'Interactive inspection is capped at 1,500 atoms. Proteins belong in the protein renderer.',
       zh: '交互查看上限为 1,500 个原子。蛋白质请用蛋白渲染工具。'},
    ],
  },
  'protein-render': {
    usage: [
      {en: 'Upload a PDB or mmCIF file, or pick a structure from the built-in library. The viewer is 3Dmol.js and shows the original atomic coordinates from the file.',
       zh: '上传 PDB 或 mmCIF 文件，或从内置结构库中选择。查看器为 3Dmol.js，显示的是文件中的原始原子坐标。'},
      {en: 'Drag with the left mouse button to rotate, drag with the right button to pan, scroll to zoom. Chains and representation can be switched in the viewer controls.',
       zh: '按住鼠标左键旋转，按住右键平移，滚轮缩放。链和显示方式可在查看器控件中切换。'},
    ],
    limits: [{en: 'Nothing is uploaded to a server; the file is parsed in your browser.', zh: '文件不会上传到服务器，全部在你的浏览器里解析。'}],
  },
  'complex-render': {
    usage: [
      {en: 'Open a structure that contains both a protein and a bound ligand and the scene shows them together, with the ligand highlighted against the protein ribbon.',
       zh: '打开同时含蛋白和结合配体的结构，场景会把两者一起显示，配体在蛋白飘带上高亮。'},
    ],
    limits: [{en: 'This is a viewer, not a docking engine: it shows the pose stored in the file and computes no binding score.', zh: '这是查看器而非对接程序：它显示文件中已有的结合构象，不计算任何结合打分。'}],
  },
  validation: {
    usage: [
      {en: 'Enter a structure and press the validation button. The report opens as a popup and lists parsing, valence and aromaticity, fragments, and stereocenter findings.',
       zh: '输入结构后点击验证按钮，报告以弹窗形式打开，列出解析、价键与芳香性、片段以及立体中心的检查结果。'},
      {en: 'When parsing fails the report separates the two causes: a syntax problem in the input, or a sanitization problem such as an impossible valence or an aromatic ring RDKit cannot perceive.',
       zh: '解析失败时，报告会区分两类原因：输入本身的语法问题，或消毒（sanitization）问题，比如价键不可能、芳香环无法识别。'},
    ],
    limits: [{en: 'Unspecified stereocenters are reported as a warning, not an error: a molecule can be chemically valid and still leave stereochemistry undefined.', zh: '未指定的立体中心按警告而非错误处理：分子在化学上可以是合法的，同时立体化学未定义。'}],
  },
  builtin: {
    usage: [
      {en: 'Search the bundled library of small molecules, proteins and protein–ligand complexes, then open an entry to load it straight into the preview and validation flow, with no upload needed.',
       zh: '在内置的小分子、蛋白和复合物库中搜索，点开条目即可直接载入预览与验证流程，无需上传。'},
      {en: 'Horizontal filters narrow the list by structure type. Source identifiers and coordinate provenance are kept with each entry.',
       zh: '顶部的横向筛选按结构类型过滤。每个条目都保留来源标识和坐标出处。'},
    ],
    limits: [{en: 'Small molecules are parsed with RDKit; biomolecular entries keep their original PDB coordinates.', zh: '小分子用 RDKit 解析；生物大分子条目保留原始 PDB 坐标。'}],
  },
  similarity: {
    usage: [
      {en: `Enter two molecules. The tool computes Morgan fingerprints with radius ${MORGAN_OPTIONS.radius} and ${MORGAN_OPTIONS.nBits} bits (chirality ${MORGAN_OPTIONS.useChirality ? 'on' : 'off'}), then reports the Tanimoto coefficient together with the shared and union bit counts.`,
       zh: `输入两个分子。工具用半径 ${MORGAN_OPTIONS.radius}、${MORGAN_OPTIONS.nBits} 位的 Morgan 指纹计算，给出 Tanimoto 系数，以及共有位数和并集位数。`},
      {en: 'Both structures are drawn side by side so you can see what the number corresponds to.',
       zh: '两个结构会并排绘制，便于对照这个数值到底对应什么。'},
    ],
    limits: [
      {en: 'Fingerprint similarity is a measure of structural overlap. It is not biological activity, and a high score is not proof that two molecules are the same.',
       zh: '指纹相似度衡量的是结构重叠程度，不等于生物活性；分数高也不能证明两个分子相同。'},
    ],
  },
  properties: {
    usage: [
      {en: 'Paste one molecule per line as "SMILES optional-name", or upload a CSV or SDF file. Results can be exported as CSV.',
       zh: '每行一个分子，格式为"SMILES 可选名称"，也可以上传 CSV 或 SDF 文件。结果可导出为 CSV。'},
      {en: 'Calculated for each molecule: molecular weight, Crippen LogP, TPSA, Lipinski hydrogen-bond donors and acceptors, rotatable bonds, ring count, heavy-atom count and Fsp3.',
       zh: '每个分子计算：分子量、Crippen LogP、TPSA、Lipinski 氢键供体与受体、可旋转键数、环数、重原子数和 Fsp3。'},
      {en: 'The violations column counts the Lipinski rule-of-five breaches: MW above 500, LogP above 5, more than 5 donors, more than 10 acceptors.',
       zh: '违反项一列统计 Lipinski 五规则的违反数：分子量大于 500、LogP 大于 5、供体多于 5、受体多于 10。'},
    ],
    limits: [{en: 'At most 1,000 molecules per run. Descriptors come from RDKit and are deterministic, not predicted.', zh: '每次最多 1,000 个分子。描述符由 RDKit 计算，是确定性结果而非预测值。'}],
  },
  conversion: {
    usage: [
      {en: 'Give one or more structures and the tool returns canonical SMILES, Kekulé SMILES, CXSMILES, InChI, InChIKey, Molfile V2000 and Molfile V3000.',
       zh: '输入一个或多个结构，工具会返回规范 SMILES、Kekulé SMILES、CXSMILES、InChI、InChIKey、Molfile V2000 和 Molfile V3000。'},
      {en: 'Each format can be copied individually or exported for the whole batch.',
       zh: '每种格式都可以单独复制，也可以整批导出。'},
    ],
    limits: [{en: 'A molecule without coordinates stays without coordinates: converting to a Molfile does not invent a 3D conformation.', zh: '没有坐标的分子转换后依然没有坐标：转成 Molfile 不会凭空生成三维构象。'}],
  },
  substructure: {
    usage: [
      {en: 'Enter a query as SMARTS or SMILES and a set of molecules. Every molecule that contains the pattern is listed with its match highlighted in the depiction.',
       zh: '查询式可以写 SMARTS 或 SMILES，再给一组分子。含有该模式的分子会被列出，并在结构图中高亮匹配部分。'},
    ],
    limits: [{en: 'A query that cannot be read as SMARTS or SMILES is rejected rather than silently matching nothing.', zh: '无法按 SMARTS 或 SMILES 解析的查询式会被直接拒绝，而不是悄悄返回零匹配。'}],
  },
  deduplication: {
    usage: [
      {en: 'Upload or paste a molecule set; duplicates are grouped by canonical SMILES and each group shows which input rows collapsed into it.',
       zh: '上传或粘贴一组分子，按规范 SMILES 分组去重，每组会显示哪些输入行被合并到一起。'},
      {en: 'Two switches change what counts as a duplicate: keeping only the largest fragment strips salts and counter-ions, and ignoring stereochemistry merges stereoisomers.',
       zh: '两个开关决定什么算重复：只保留最大片段会去掉盐和反离子；忽略立体化学会把立体异构体合并。'},
    ],
    limits: [{en: 'At most 1,000 molecules per run. Nothing is deleted for you; the tool reports the groups and you decide.', zh: '每次最多 1,000 个分子。工具不会替你删除任何东西，只给出分组，由你决定。'}],
  },
};

function fallbackAppDoc(app) {
  const extra = APP_DOCS[app.id] || {usage: [], limits: []};
  return {
    id: app.id,
    kind: 'app',
    name: app.name,
    group: app.category,
    title: app.name,
    summary: app.description,
    sections: [
      {heading: {en: 'What it does', zh: '功能说明'}, paragraphs: [app.description]},
      {heading: {en: 'How to use it', zh: '使用说明'}, paragraphs: extra.usage},
      {heading: {en: 'Notes and limits', zh: '注意事项'}, paragraphs: extra.limits},
      {heading: {en: 'Where it runs', zh: '运行环境'}, paragraphs: [
        {en: 'This tool runs entirely in your browser through WebAssembly: RDKit for chemistry, 3Dmol.js for 3D structures. Your structures are not uploaded anywhere.',
         zh: '这个工具完全在你的浏览器里通过 WebAssembly 运行：化学计算用 RDKit，三维结构用 3Dmol.js。你的结构不会上传到任何地方。'},
      ]},
    ],
  };
}

const LICENCE_EN = {internal: 'Internal to the lab', unstated: 'Not stated in the repository'};

// Facts the catalog owns (weights, licence, repository) are appended here rather
// than written into the content files, so they stay in one place.
function availabilitySection(model) {
  const repoName = model.repo ? model.repo.replace('https://github.com/', '') : '';
  return {key: 'availability', heading: {en: 'Code, weights and licence', zh: '代码、权重与开源协议'},
    paragraphs: [WEIGHTS_TEXT[model.weights] || WEIGHTS_TEXT.pending],
    table: {head: [{en: 'Item', zh: '项目'}, {en: 'Status', zh: '情况'}], rows: [
      [{en: 'Repository', zh: '代码仓库'}, repoName || {en: 'Local research project', zh: '实验室本地项目'}],
      [{en: 'Licence', zh: '开源协议'}, {en: LICENCE_EN[model.license] || model.license, zh: LICENCE_ZH[model.license] || model.license}],
      [{en: 'Trained weights', zh: '训练权重'}, {released: {en: 'Published', zh: '已发布'}, partial: {en: 'To verify', zh: '待核对'}, pending: {en: 'Not published', zh: '未发布'}}[model.weights] || {en: 'Not published', zh: '未发布'}],
    ]},
    links: model.repo ? [{label: repoName, url: model.repo}] : []};
}

function citationSection(paper) {
  if (!paper?.bibtex) return null;
  return {key: 'citation', heading: {en: 'Citation', zh: '引用'},
    paragraphs: [{en: `${paper.authors}. ${paper.title}. ${paper.venue}.`, zh: `${paper.authors}. ${paper.title}. ${paper.venue}.`}],
    code: {lang: 'bibtex', text: paper.bibtex},
    links: paper.url ? [{label: paper.url.replace(/^https?:\/\//, ''), url: paper.url}] : []};
}

function modelDoc(model) {
  const base = fallbackModelDoc(model);
  const c = docContent[model.id];
  const shared = {...base, author: model.author, avatar: model.id, weights: model.weights, license: model.license, repo: model.repo,
    brief: MODEL_BRIEFS[model.id] || {inputs: model.inputs, outputs: model.outputs}};
  if (!c) return {...shared, tagline: null, paper: null, datasets: [], sources: []};
  return {...shared, tagline: c.tagline, paper: c.paper || null, datasets: c.datasets || [], sources: c.sources || [],
    sections: [...c.sections, availabilitySection(model), citationSection(c.paper)].filter(Boolean)};
}

function appDoc(app) {
  const base = fallbackAppDoc(app);
  const c = docContent[app.id];
  if (!c) return {...base, brief: null, tagline: null, sources: []};
  return {...base, tagline: c.tagline, brief: c.brief, sources: c.sources || [], sections: c.sections};
}

export const docs = [...researchModels.map(modelDoc), ...applications.filter(a => a.route).map(appDoc)];
export const docById = id => docs.find(d => d.id === id) || guides.find(d => d.id === id);
export const docGroups = kind => {
  const list = docs.filter(d => d.kind === kind);
  const names = [...new Set(list.map(d => d.group))];
  return names.map(name => ({name, items: list.filter(d => d.group === name)}));
};
export const text = (field, language) => (typeof field === 'string' ? field : field?.[language] ?? field?.en ?? '');
