// Platform guides that are not about one model or tool, shown first on the
// documentation site. Commands here must match what bin/hulab.mjs accepts;
// tests/cli.test.mjs runs them.
export const CLI_EXAMPLES = [
  'hulab list models',
  'hulab download model graphban',
  'hulab download dataset esol',
  'hulab download agent lead-optimiser',
  'hulab download workflow lead-optimisation --dir ./workflows',
];

export const guides = [
  {
    id: 'cli',
    kind: 'guide',
    name: 'hulab CLI',
    group: 'Guides',
    tagline: {en: 'Download a model, dataset, agent or workflow with one command, the way huggingface-cli works for the Hub.',
              zh: '一条命令下载模型、数据集、Agent 或工作流，用法类似 Hugging Face 的 huggingface-cli。'},
    sections: [
      {key: 'overview', heading: {en: 'What it downloads', zh: '能下载什么'},
        paragraphs: [
          {en: 'hulab reads the same catalogs this site shows. Give it a type and an id and it saves the item to a folder on your machine, so you can run it offline.',
           zh: 'hulab 读取的就是本站展示的目录。给出类型和 id，它会把对应内容保存到你电脑上的文件夹里，方便离线运行。'},
          {en: 'When the lab server is set, files published there are downloaded first and each one is checked against its SHA-256 checksum.',
           zh: '配置了实验室服务器时，优先从服务器下载已发布的文件，并逐个用 SHA-256 校验。'},
        ],
        table: {head: [{en: 'Type', zh: '类型'}, {en: 'What you get', zh: '下载结果'}], rows: [
          ['model', {en: 'Files the lab server publishes (weights, configs). Otherwise the source code, cloned from the paper’s repository, plus hulab.json with the input format and weight status.',
                     zh: '实验室服务器发布的文件（权重、配置）；服务器上没有时，从论文代码仓库克隆源码，并附 hulab.json 记录输入格式与权重情况。'}],
          ['dataset', {en: 'Files the lab server publishes. Public datasets are hosted by their publishers, so without a server copy the command prints the source address instead.',
                       zh: '实验室服务器发布的文件。公开数据集由原发布方托管，服务器上没有副本时，命令会给出数据来源地址。'}],
          ['agent', {en: 'An .agent.json file, the same format Agent Builder exports and imports.', zh: '.agent.json 文件，与 Agent Builder 导出、导入的格式相同。'}],
          ['workflow', {en: 'A .workflow.json file for Explore › Workflows, or a .flow.json graph for Workflow Builder.', zh: '供“探索 › 工作流”导入的 .workflow.json，或供 Workflow Builder 导入的 .flow.json 流程图。'}],
        ]}},
      {key: 'install', heading: {en: 'Install', zh: '安装'},
        paragraphs: [
          {en: 'The command ships with the platform source and needs Node.js 18 or later. Link it once from the workbench folder and hulab is available in every terminal.',
           zh: '命令随平台源码提供，需要 Node.js 18 及以上。在 workbench 目录下链接一次，之后任何终端都能直接用 hulab。'},
          {en: 'Without linking, run it as npm run hulab -- <command> inside the workbench folder.',
           zh: '不想全局链接时，可在 workbench 目录下用 npm run hulab -- <命令> 运行。'},
        ],
        code: {lang: 'bash', text: 'cd workbench\nnpm install\nnpm link\nhulab --help'}},
      {key: 'list', heading: {en: 'Find an id', zh: '查找 id'},
        paragraphs: [
          {en: 'list prints every item with its id; add a type to narrow it. info shows one item’s details, such as a model’s repository, licence and input format.',
           zh: 'list 列出所有条目及其 id，加上类型可只看一类。info 查看单个条目的详情，例如模型的代码仓库、开源协议和输入格式。'},
          {en: 'The id is also the last part of the page address on this site, for example model/graphban.',
           zh: 'id 也就是本站页面地址的最后一段，例如 model/graphban。'},
        ],
        code: {lang: 'bash', text: 'hulab list\nhulab list datasets\nhulab info model graphban\nhulab list workflows --json'}},
      {key: 'download', heading: {en: 'Download', zh: '下载'},
        paragraphs: [
          {en: 'Files go to ./hulab_downloads/<type>s/<id> unless you pass --dir. The type can be left out when the id is unique; if two types share an id, the command tells you which to write.',
           zh: '默认保存到 ./hulab_downloads/<类型>s/<id>，可用 --dir 指定目录。id 唯一时可省略类型；若两类内容同名，命令会提示你写明类型。'},
        ],
        code: {lang: 'bash', text: CLI_EXAMPLES.slice(1).join('\n')}},
      {key: 'server', heading: {en: 'Download from the lab server', zh: '从实验室服务器下载'},
        paragraphs: [
          {en: 'Set HULAB_ENDPOINT to the lab server’s address (the same folder the site uses as VITE_DOWNLOAD_BASE), or pass --endpoint. hulab reads manifest.json there and downloads the item’s files with their folder layout.',
           zh: '把 HULAB_ENDPOINT 设为实验室服务器地址（即站点 VITE_DOWNLOAD_BASE 指向的目录），或使用 --endpoint 参数。hulab 会读取那里的 manifest.json，按原目录结构下载该条目的文件。'},
          {en: 'A file that fails its checksum is deleted and the command stops. Files already downloaded with the right checksum are skipped, so an interrupted download can simply be run again.',
           zh: '校验不通过的文件会被删除并中止下载；已下载且校验正确的文件会跳过，下载中断后直接重新运行即可续传。'},
          {en: 'On the server, put files under models/<id>/, datasets/<id>/, agents/<id>/ or workflows/<id>/ and run node scripts/build-manifest.mjs <folder>.',
           zh: '服务器端把文件放在 models/<id>/、datasets/<id>/、agents/<id>/ 或 workflows/<id>/ 下，然后运行 node scripts/build-manifest.mjs <目录>。'},
        ],
        code: {lang: 'bash', text: 'export HULAB_ENDPOINT=https://<lab-server>/hulab\nhulab download model mumo\nhulab download dataset esol --dir ./data/esol'}},
      {key: 'options', heading: {en: 'Options', zh: '参数'},
        table: {head: [{en: 'Option', zh: '参数'}, {en: 'Meaning', zh: '说明'}], rows: [
          ['--dir <folder>', {en: 'Where to save. Default: ./hulab_downloads/<type>s/<id>.', zh: '保存位置，默认 ./hulab_downloads/<类型>s/<id>。'}],
          ['--endpoint <url>', {en: 'Lab server address. Default: the HULAB_ENDPOINT variable.', zh: '实验室服务器地址，默认读取环境变量 HULAB_ENDPOINT。'}],
          ['--force', {en: 'Download again and overwrite what is already there.', zh: '重新下载并覆盖已有文件。'}],
          ['--json', {en: 'Machine-readable output for list and info.', zh: 'list 和 info 以 JSON 输出，便于脚本处理。'}],
        ]}},
      {key: 'after', heading: {en: 'After downloading', zh: '下载之后'},
        bullets: [
          {en: 'Models: follow the repository README to install and run it. hulab.json says whether the authors published trained weights.', zh: '模型：按仓库 README 安装运行；hulab.json 说明作者是否发布了训练好的权重。'},
          {en: 'Agents: import the .agent.json in Agent Builder, or load it in your own agent runner.', zh: 'Agent：在 Agent Builder 中导入 .agent.json，或在你自己的 Agent 运行环境中加载。'},
          {en: 'Workflows: import a .workflow.json from Explore › Workflows, or a .flow.json in Workflow Builder.', zh: '工作流：在“探索 › 工作流”导入 .workflow.json，或在 Workflow Builder 导入 .flow.json。'},
          {en: 'Nothing is run for you: models, agents and workflows run on your own machine.', zh: '命令只负责下载，不会替你运行；模型、Agent 和工作流都在你自己的机器上运行。'},
        ]},
    ],
  },
];
