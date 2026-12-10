// English labels are stable message keys; scientific identifiers and user input remain unchanged.
export const zh = Object.fromEntries(`
Choose an OpenAI or Claude model in the Agent Builder.|请在 Agent 构建器中选择 OpenAI 或 Claude 模型。
Add your OpenAI API key to start chatting.|添加你的 OpenAI API 密钥后即可开始对话。
Keys are stored locally in this app or browser profile. Chat uses the key for the selected model provider.|密钥保存在当前 App 或浏览器中。对话使用所选模型对应服务商的密钥。
Chat uses the selected model and its provider API key. Research models still run on your own machine.|对话使用所选模型及对应服务商的 API 密钥。研究模型仍在你自己的机器上运行。
Chat uses the selected model and its provider API key. Chemistry tools run in your browser; research models are not run here.|对话使用所选模型及对应服务商的 API 密钥。化学工具在浏览器中运行；研究模型不会在这里运行。
Could not reach the OpenAI API from this browser.|当前浏览器无法连接 OpenAI API。
The OpenAI response was interrupted. Please try again.|OpenAI 回复中断，请重试。
OpenAI could not complete this request.|OpenAI 无法完成此请求。
The model returned invalid tool arguments. Please try again.|模型返回的工具参数无效，请重试。
Build an agent to start chatting.|先构建一个 Agent，即可开始对话。
No conversations yet.|还没有对话。
Choose an agent|选择 Agent
Small-molecule design Agent|小分子设计 Agent
Sample new small molecules with RL-Diffusion, then edit a selected candidate with MOSA and compare its properties.|用 RL-Diffusion 采样新分子，选中候选后用 MOSA 编辑并对照性质。
Sample 8 diverse molecules with RL-Diffusion, then validate and shortlist them.|用 RL-Diffusion 采样 8 个分子，校验、去重并筛选结构不同的候选。
Sample a batch of molecules and help me choose a starting candidate for MOSA.|先采样一批分子，再帮我选一个起始分子交给 MOSA 编辑。
Help me edit a molecule from my dataset with MOSA.|帮我用 MOSA 编辑数据集里的一条分子。
Use MOSA to edit the selected RL-Diffusion candidate. Help me choose an editing goal.|用 MOSA 编辑选中的 RL-Diffusion 候选，先帮我选择编辑目标。
Direct chat|直接聊天
Chat mode|对话模式
Chat with the selected model.|使用所选模型直接对话。
You can chat directly or build an agent.|可以直接聊天，也可以构建 Agent。
Send a message…|发送消息…
Help me plan a research task.|帮我规划一个研究任务。
Explain a concept step by step.|一步步解释一个概念。
Help me summarise and improve a piece of writing.|帮我总结并修改一段文字。
Search chats|搜索聊天
Recent|最近
Chat actions|对话操作
Export chat|导出对话
More agents|更多 Agent
Show fewer|收起
Show more|显示更多
Without an agent|不使用 Agent
Chat context|聊天归属
Choose chat context|选择聊天归属
Choose model|选择模型
What would you like to talk about today?|今天想聊些什么？
Start chatting, or choose an agent in the composer.|直接开始聊天，或在输入框中选择 Agent。
These chats are not filed under an agent.|这里的聊天不会归档到任何 Agent。
Sign in|登录
Recommended: open this model in the HU LAB desktop app and choose Download model files. The files are checked and the run paths fill in automatically.|推荐：在 HU LAB 桌面 App 中打开这个模型，点“下载模型文件”。文件会自动校验，运行路径也会自动填好。
Or download with the command line. It keeps the folder layout, checks every file and saves models where the desktop app finds them:|也可以用命令行下载。它会保留目录结构、逐个校验文件，并把模型保存到桌面 App 能找到的位置：
Download with the command line. It keeps the folder layout and checks every file:|用命令行下载，会保留目录结构并逐个校验文件：
Copy command|复制命令
Files saved one by one from the list below go to your Downloads folder without their folders.|从下面的列表逐个下载的文件会直接放进“下载”文件夹，不保留目录结构。
Sign in to view repository files.|请登录以查看仓库文件。
Models from the lab’s papers, grouped by what they help you do. Every model has its own documentation page.|实验室论文中的模型，按能帮你做什么分组。每个模型都有独立的说明文档。
Chemistry and structure tools that run in your browser. Structures are not uploaded.|在浏览器中运行的化学与结构工具，结构不会上传。
Public datasets the lab’s papers train and benchmark on, with where to get them and which models use them.|实验室论文训练与评测所用的公开数据集，注明获取来源和使用它的模型。
Search models|搜索模型
Search applications|搜索应用
Public dataset|公开数据集
Used by|使用它的模型
Data source|数据来源
Source not linked in the papers|论文未给出下载链接
Capability groups|能力分组
All documentation|全部文档
One guide per model and per tool: the research behind it, the exact input and output formats, how it was evaluated, and how to run it.|每个模型和工具一篇指南：研究背景、准确的输入输出格式、评测方式，以及如何运行。
Copied|已复制
Paper|论文
Written from|本页依据
Previous|上一篇
Next|下一篇
More documentation|更多文档
Internal to the lab|实验室内部
Not stated in the repository|仓库未注明
Introduction|简介
How it works|方法原理
Read the full documentation|阅读完整说明文档
Try the demo|试用 Demo
Files on the lab server|实验室服务器文件
View method figure|查看方法图
Original paper|原论文
Local manuscript|本地论文稿
Discovery|药物发现
Kinase discovery|激酶药物发现
PROJECT|项目
PROJECTS|项目
Projects|项目
WORKSPACE|工作区
MODULES|研究模块
EXTENSIONS|扩展模块
GO TO WORKSPACE|前往工作区
Discovery pipeline|药物发现流程
Experiments|实验记录
Compound library|化合物库
Model registry|模型库
Representations|多模态表征
Virtual screening|虚拟筛选
Property prediction|性质预测
Molecule design|分子设计
Settings|设置
Help & support|帮助与支持
Discovery workspace|药物发现工作台
Experiment EXP-024 · Round 03|实验 EXP-024 · 第 03 轮
Experiment runs|实验运行记录
Monitor, compare and reproduce your discovery experiments.|监控、比较和复现药物发现实验。
One collection for every stage of discovery.|在药物发现的各个阶段统一管理化合物。
Research methods, adapter versions and execution readiness.|管理研究方法、适配器版本及运行准备状态。
Multimodal representations|多模态分子表征
Connect molecular views in a shared representation space.|将不同分子模态映射到共享表征空间。
From compound library to a ranked shortlist.|从化合物库筛选并排序候选分子。
Compare predicted profiles and make trade-offs visible.|比较预测性质，直观评估不同目标之间的取舍。
Explore the next generation of candidates.|探索下一轮候选分子。
MOSA workspace|MOSA 工作区
An independent module within HU Lab Discovery.|HU Lab 药物发现平台中的独立模块。
Choose where your experiments run.|选择实验的运行环境。
Workspace settings|工作区设置
Configure the shared research workspace.|配置团队共享的研究工作区。
A guide to the discovery workflow.|了解药物发现工作流程。
Search compounds, experiments, models…|搜索化合物、实验、模型…
No matching pages. Try “screening” or “models”.|未找到匹配页面，请尝试“筛选”或“模型”。
Close search|关闭搜索
Close navigation|关闭导航
Expand sidebar|展开侧栏
Collapse sidebar|收起侧栏
Local machine|本地设备
Beta|测试版
Demo workspace|演示工作区
Save|保存
Run experiment|运行实验
Generate candidates|生成候选分子
Import compounds|导入化合物
Register model|注册模型
All changes saved|所有更改已保存
Unsaved changes|有未保存的更改
4 research modules|4 个研究模块
MOSA independent|MOSA 独立模块
Illustrative data · UI prototype|演示数据 · 界面原型
Dismiss notification|关闭提示
Pipeline editor|流程编辑器
Register a research model|注册研究模型
Project workspace|项目工作区
Research team|研究团队
Run logs|运行日志
Candidate details|候选分子详情
Workspace details|工作区详情
Close dialog|关闭对话框
Add attachments|添加附件
Upload files|上传文件
Upload images|上传图片
Choose a dataset|选择数据集
Choose a PNG, JPEG, WebP or GIF image.|请选择 PNG、JPEG、WebP 或 GIF 图片。
Choose a PDF or a UTF-8 text file such as TXT, CSV, or JSON.|请选择 PDF 或 UTF-8 文本文件，例如 TXT、CSV 或 JSON。
This file is empty.|这个文件是空的。
Files and images in a conversation can total up to 1 MB.|同一对话内的文件和图片合计最多 1 MB。
This file is not a valid PDF.|这个文件不是有效的 PDF。
This text file must use UTF-8 encoding.|文本文件必须使用 UTF-8 编码。
Could not save the attachments in this browser.|无法在此浏览器里保存附件。
Chat request is too large.|对话内容太大，无法发送。
Review the configuration for this demonstration run.|请检查此次演示运行的配置。
Experiment name|实验名称
This prototype simulates progress. No research code or external compute is executed.|此原型仅模拟运行进度，不执行研究代码或外部计算。
Cancel|取消
Start demo run|开始演示运行
Co-supervisor|联合指导教师
Principal investigator|课题负责人
Undergraduate team|本科生团队
4 student seats|4 个学生席位
Project member|项目成员
Demo project · 4 modules + MOSA|演示项目 · 4 个模块 + MOSA
Active|当前项目
Shared experiments, compounds and model artifacts.|共享实验、化合物和模型产物。
Illustrative molecular scaffold|分子骨架示意图
Model score|模型评分
Confidence|置信度
Illustrative candidate from VS-024. Scientific values are mock data.|来自 VS-024 的示例候选分子，所有科学数值均为演示数据。
Evaluate properties|评估性质
Choose a CSV, SDF or SMILES file to preview an import.|选择 CSV、SDF 或 SMILES 文件以预览导入。
Choose a compound file|选择化合物文件
CSV, SDF, SMI · Local preview only|CSV、SDF、SMI · 仅本地预览
Preview import|预览导入
Model name|模型名称
Research model name|研究模型名称
Module|模块
Source repository|源代码仓库
Adapters must be validated with the paper authors.|适配器需与论文作者共同验证。
Save registration draft|保存注册草稿
Workspace draft saved in this preview.|已在此预览中保存工作区草稿。
Demo run started. No research model is being executed.|演示任务已启动，未执行真实研究模型。
Illustrative candidate data exported.|示例候选分子数据已导出。
Workspace|工作区
Candidates|候选分子
Runs|运行记录
Artifacts|输出产物
Input collection|输入集合
12,480 compounds|12,480 个化合物
Embeddings ready|嵌入已就绪
128 candidates|128 个候选分子
96 profiles|96 组性质结果
24 candidates|24 个候选分子
Edit pipeline|编辑流程
Illustrative structure|结构示意图
Structure|分子结构
Ranked candidates|候选分子排名
Molecular preview|分子预览
Molecular representation|分子显示方式
Ribbon + ligand|蛋白飘带与配体
Ligand|配体
Surface|分子表面
Zoom out|缩小
Zoom in|放大
Fit structure to view|适应视窗
Illustrative protein ribbon and ligand within a binding pocket|结合口袋中蛋白质飘带与配体的示意图
Selected candidate|当前候选分子
Scientific illustration · demo|科学示意图 · 演示
Candidate|候选分子
Stage setup|阶段配置
Illustrative candidate molecular scaffold|候选分子骨架示意图
Review status|审核状态
Illustrative values · not experimental data|示例数值 · 非实验数据
Provenance|来源追踪
Screening|筛选
Properties|性质
Model & parameters|模型与参数
Send to design|送入分子设计
Stage|阶段
Configure the selected step in your discovery pipeline.|配置药物发现流程中的当前步骤。
Output collection|输出集合
Create new collection|创建新集合
Update current shortlist|更新当前候选集
Random seed|随机种子
Pipeline|流程
Compute|计算资源
Standard import|标准导入
Search compounds…|搜索化合物…
Search compounds|搜索化合物
Filter candidate status|筛选候选分子状态
All statuses|全部状态
Selected|已选择
Review|待审核
New|新增
Sort candidates|候选分子排序
selected|个已选
Export|导出
Compound|化合物
Scaffold|骨架
Status|状态
Illustrative compound|示例化合物
No compounds match this search.|未找到符合条件的化合物。
Showing|显示
illustrative candidates · 128 in collection|个示例候选分子 · 集合共 128 个
Evaluate|评估
candidates|个候选分子
compounds|个化合物
runs|次运行
Filter experiment status|筛选实验状态
All|全部
Running|运行中
Completed|已完成
Search runs|搜索运行记录
Search runs…|搜索运行记录…
Open all experiments|查看全部实验
Run ID|运行编号
Progress|进度
Started|开始时间
Outputs|输出
View (128)|查看（128）
No runs match the current filters.|没有符合当前筛选条件的运行记录。
Just now|刚刚
Local CPU|本地 CPU
Output artifacts|输出产物
Artifact|产物
Type|类型
Source stage|来源阶段
Updated|更新时间
Screening shortlist|筛选候选集
Collection|集合
Property profiles|性质结果
Prediction table|预测结果表
Experiment manifest|实验清单
Run metadata|运行元数据
Manifest|清单
Demo artifact manifest exported.|演示产物清单已导出。
Drag stages to arrange the workflow. Connect ports to define the flow. MOSA remains independent.|拖动阶段调整布局，连接端口定义流程。MOSA 保持独立。
Reset layout|重置布局
Apply layout|应用布局
Pipeline layout saved on this device.|流程布局已保存到此设备。
All runs|全部运行
Reproducibility|可复现性
Total runs|总运行数
Current project · Kinase discovery|当前项目 · 激酶药物发现
Every run carries its context|保留每次运行的完整上下文
Manifest schema|清单结构
Recorded field|记录字段
Example|示例
Purpose|用途
kinase-library / revision 3|激酶化合物库 / 修订版 3
Trace the source data|追踪源数据
Model version|模型版本
adapter@v0.1 · checkpoint hash|adapter@v0.1 · 检查点哈希
Reproduce the selected method|复现所选方法
Configuration|配置
parameters.json · seed 42|parameters.json · 随机种子 42
Preserve experiment settings|保留实验设置
Environment|环境
container digest · GPU / CPU|容器摘要 · GPU / CPU
Record the execution environment|记录执行环境
Outputs & logs|输出与日志
artifact manifest · execution log|产物清单 · 执行日志
Inspect the resulting evidence|检查结果与证据
This schema is a proposed implementation contract for the student project.|此结构是面向学生项目提出的实现接口约定。
All compounds|全部化合物
Collections|集合
Import history|导入记录
Kinase library|激酶化合物库
Imported dataset|已导入数据集
From VS-024|来自 VS-024
Design round 03|第 03 轮设计
Generated candidates|已生成候选分子
Open collection|打开集合
File|文件
Format|格式
Records|记录数
Imported|导入时间
Validated · demo|已验证 · 演示
Filter research models|筛选研究模型
All modules|全部模块
8 model entries · from the project brief|8 个模型条目 · 来自项目说明
Model|模型
Source|来源
Adapter status|适配器状态
Ready|已就绪
Setup needed|待配置
demo|演示
Publication labels follow the meeting brief. Availability states are illustrative; no source code has been validated yet.|论文信息来自会议说明。可用状态仅作演示，源代码尚未验证。
MODEL DETAILS|模型详情
Integration contract|集成接口约定
Adapter version|适配器版本
Proposed v0.1|拟定 v0.1
Model checkpoint|模型检查点
Author-provided|由作者提供
Verification|验证
Pending|待处理
View adapter contract|查看适配器接口
Edit registration|编辑注册信息
Adapter contract: input manifest → model configuration → output artifacts and logs.|适配器接口：输入清单 → 模型配置 → 输出产物与日志。
Embedding explorer|嵌入空间探索
Dataset preview|数据集预览
INPUT & CONFIGURATION|输入与配置
Compound collection|化合物集合
Representation model|表征模型
Molecular views|分子模态
2D graph|二维分子图
3D conformer|三维构象
Projection|投影方法
Color by|着色依据
Scaffold cluster|骨架聚类
Generate embeddings|生成嵌入
Available modalities depend on the selected adapter. Projection and clusters shown here are synthetic.|可用模态取决于所选适配器。此处投影和聚类均为模拟数据。
Dataset revision 03|数据集修订版 03
Representation space|表征空间
Illustrative projection|投影示意
Projection 1|投影维度 1
Projection 2|投影维度 2
Selected compound · 24 nearest neighbors · illustrative similarity 0.92|当前化合物 · 24 个近邻 · 示例相似度 0.92
Use in screening|用于虚拟筛选
Embedding artifact|嵌入产物
Input views|输入模态
None selected|未选择
Demo ready|演示就绪
Structure analysis|结构分析
Pipeline setup|流程配置
SCREENING CONFIGURATION|筛选配置
Pipeline adapter|流程适配器
Target structure|靶标结构
Choose project structure|选择项目结构
Shortlist size|候选集大小
Start screening|开始筛选
From library to shortlist|从化合物库到候选集
Prepare inputs|准备输入
Validate compounds and the target structure.|验证化合物和靶标结构。
Run selected adapter|运行所选适配器
Execute the author-provided pipeline.|执行作者提供的流程。
Rank candidates|候选分子排序
Preserve method-specific scores and artifacts.|保留各方法的评分和产物。
Review & advance|审核并进入下一阶段
Send a selected collection to property prediction.|将所选集合送入性质预测。
Scoring units and direction are defined by each adapter.|评分单位及优劣方向由各适配器定义。
VS-024 · Completed|VS-024 · 已完成
128 candidates from 12,480 compounds|从 12,480 个化合物中筛出 128 个候选分子
Predict properties|预测性质
Activity|活性
Solubility|溶解度
Permeability|渗透性
Compare profiles|性质比较
PREDICTION SETUP|预测配置
Prediction model|预测模型
Example endpoints|示例预测指标
Molecular property prediction|分子性质预测
Run prediction|运行预测
Endpoints and uncertainty definitions depend on the model. Displayed profiles are normalized demo scores.|预测指标和不确定性定义取决于模型。此处展示归一化的演示评分。
Candidate comparison|候选分子比较
3 candidates selected|已选择 3 个候选分子
Normalized illustrative score · higher is preferred in this mock comparison|归一化示例评分 · 本次模拟比较中分数越高越好
Uncertainty|不确定性
Low|低
Medium|中
High|高
Preserve model versions and endpoint definitions with exports.|导出时保留模型版本和预测指标定义。
Use as design seeds|用作设计种子
Candidate gallery|候选分子图谱
Design objectives|设计目标
Lineage|来源谱系
GENERATION CONFIGURATION|生成配置
Seed compound|种子化合物
3 selected candidates|3 个已选候选分子
Generation model|生成模型
Design objective|设计目标
Activity + solubility|活性 + 溶解度
Activity + seed similarity|活性 + 种子相似度
Custom objective set|自定义目标组合
Candidates per round|每轮候选分子数
Molecule generation|分子生成
Constraints and objectives require author validation. All six cards reuse an illustrative scaffold asset.|约束和目标需经作者验证。六张卡片均复用同一分子骨架示意图。
Round 03|第 03 轮
Illustrative generated scaffold|生成分子骨架示意图
Objective|目标评分
Novelty|新颖性
Demo candidate|演示候选分子
Review validity and trade-offs before advancing.|进入下一阶段前，请审核有效性及目标取舍。
Balance the design objectives|平衡各项设计目标
Seed similarity|种子相似度
Relative objective weight · proposed control|目标相对权重 · 拟定参数
The selected model determines which constraints and objectives can be applied.|可用约束和目标由所选模型决定。
Candidate lineage|候选分子来源谱系
128 shortlisted compounds|128 个入选化合物
96 property profiles|96 组性质结果
24 proposed candidates|24 个生成候选分子
Tracked|已追踪
Open experiment history|查看实验历史
Overview|概览
Inputs|输入
Run history|运行历史
INDEPENDENT EXTENSION|独立扩展模块
A dedicated workspace for your MOSA workflow.|专用于 MOSA 流程的独立工作区。
Integration pending|待集成
No MOSA runs yet|暂无 MOSA 运行记录
Your run history will appear here after the module is configured.|模块配置完成后，运行历史将显示在此处。
Module inputs|模块输入
Separate from pipeline collections|独立于主流程集合
Add MOSA input files|添加 MOSA 输入文件
Format and validation rules will follow the MOSA adapter.|文件格式和验证规则将由 MOSA 适配器定义。
Set up your MOSA workspace|配置 MOSA 工作区
MOSA has its own inputs, configuration and results. It is not automatically connected to the four research modules.|MOSA 拥有独立的输入、配置和结果，不自动连接四个研究模块。
Define the interface|定义接口
Confirm supported input types and output artifacts.|确认支持的输入类型和输出产物。
Connect the adapter|连接适配器
Add the MOSA execution entry point.|添加 MOSA 执行入口。
Validate a reference run|验证参考运行
Compare outputs against the author-provided example.|与作者提供的示例对照验证输出。
Module configuration|模块配置
Kinase discovery / MOSA|激酶药物发现 / MOSA
Method|方法
Awaiting module definition|待定义模块功能
Execution target|执行目标
Configure after integration|集成后配置
Run MOSA|运行 MOSA
Available after the adapter and valid inputs are configured.|配置适配器及有效输入后可运行。
Cache|缓存
Action|操作
Representation adapter|表征适配器
Property predictor|性质预测器
Design checkpoint|设计模型检查点
Demo cache state updated. No model files were downloaded.|演示缓存状态已更新，未下载真实模型文件。
General|常规
Preferences|偏好设置
Team|团队
Project identity and default execution settings.|项目基本信息及默认执行设置。
Project name|项目名称
Organization|组织
Remember sidebar|记住侧栏状态
Restore expanded or collapsed navigation on this device.|在此设备恢复侧栏的展开或收起状态。
Run notifications|运行通知
Show a confirmation when a demonstration run starts.|演示任务启动时显示确认提示。
Editor|编辑者
Contributor|贡献者
Settings saved locally for this preview.|此预览的设置已保存到本地。
Save settings|保存设置
How do the research modules connect?|各研究模块如何衔接？
A compound collection can pass through representations, virtual screening, property prediction and molecule design. Each adapter preserves the input manifest, method configuration and output artifacts.|化合物集合可依次经过多模态表征、虚拟筛选、性质预测和分子设计。各适配器保留输入清单、方法配置和输出产物。
Can I work offline?|可以离线使用吗？
The proposed offline workflow uses locally cached models and datasets. The compute screen demonstrates readiness states; this UI does not install models or execute scientific code.|拟定的离线流程使用本地缓存模型和数据集。计算页面仅演示准备状态，此界面不会安装模型或执行科学计算代码。
Where does MOSA fit?|MOSA 在平台中如何定位？
MOSA is an independent module with its own inputs, configuration and history. Its scientific interface is intentionally left open until the team defines it.|MOSA 是独立模块，拥有自己的输入、配置和历史记录。其科学计算接口将在团队确定功能后定义。
Are these experimental results?|这些是真实实验结果吗？
No. All candidate scores, structures, charts, model readiness and run states shown in this prototype are illustrative.|不是。原型中的候选分子评分、结构、图表、模型准备状态及运行状态均为演示内容。
How do I collapse the sidebar?|如何收起侧栏？
Use the panel button at the left of the top bar. Collapsed navigation retains icons, tooltips and the active-page indicator, and your choice is remembered on this device.|点击顶栏左侧的面板按钮。收起后仍保留图标、提示和当前页面标识，设备会记住你的选择。
Get to know HU LAB|了解 HU LAB
One workspace for research methods, compounds and reproducible experiments.|在同一工作区管理研究方法、化合物和可复现实验。
Explore a pipeline|探索研究流程
Browse research models|浏览研究模型
Prepare offline compute|准备离线计算
Frequently asked questions|常见问题
Quinoline|喹啉
Pyridine|吡啶
Benzamide|苯甲酰胺
Kinase library · 12,480|激酶化合物库 · 12,480
Screening shortlist · 128|筛选候选集 · 128
Design round 03 · 24|第 03 轮设计 · 24
Embedding neighbors · 24|嵌入近邻 · 24
Zoom In|放大
Zoom Out|缩小
Fit View|适应视图
Toggle Interactivity|切换交互
Control Panel|视图控制
Language|语言
Switch language|切换语言
`.trim().split('\n').map(line => {const i=line.indexOf('|');return [line.slice(0,i),line.slice(i+1)];}));

Object.assign(zh, {
  '· demo':'· 演示',
  '· Confidence':'· 置信度',
  '[demo] Initializing experiment configuration\n[demo] Validating input collection: 12,480 compounds\n[demo] Selected compute:':'[演示] 初始化实验配置\n[演示] 验证输入集合：12,480 个化合物\n[演示] 所选计算环境：',
  '[demo] Adapter metadata validated\n[demo] UI simulation; no model was loaded.\n[demo] Ready for research integration':'[演示] 适配器元数据已验证\n[演示] 界面模拟，未加载真实模型。\n[演示] 待接入研究代码'
});
Object.assign(zh,Object.fromEntries(`
Research Hub|研究平台
EXPLORE|探索
APPLICATIONS|应用
Models|模型
Model demos|模型 Demo
Applications|应用
Explore models|探索研究模型
models|个模型
Tasks|任务类型
Authors|作者
All tasks|全部任务
All authors|全部作者
Local source available|有本地源码
Local source|本地源码
UI demo|界面演示
UI simulation|界面模拟
Clear filters|清除筛选
paper models + MOSA|个论文模型 + MOSA
11 independent demos|11 个独立 Demo
One playground for every research model. Choose a model and try its interface.|每个研究模型都有独立试用区。选择模型，体验输入与输出流程。
Discover research models, try individual demos, and build with the methods that fit your task.|发现研究模型、体验独立 Demo，为你的研究任务选择合适的方法。
Search models, authors, tasks…|搜索模型、作者、任务…
Search research models|搜索研究模型
Sort models|模型排序
Featured|优先展示
Newest first|年份由新到旧
Name A–Z|名称 A–Z
Open demo|打开 Demo
No models found|未找到模型
Try another task, author or search term.|请尝试其他任务、作者或搜索词。
Every model has its own demo route and input state.|每个模型都有独立的 Demo 链接和输入状态。
Explore applications|探索应用
Local research project|本地研究项目
Molecular generation & editing|分子生成与编辑
Explore molecular representations with a standalone input and embedding preview.|独立输入分子，探索表征与嵌入输出预览。
Test a screening request and inspect a ranked candidate preview.|配置筛选请求，查看候选分子排序预览。
Choose endpoints and preview a molecular property report.|选择预测指标，预览分子性质报告。
Configure a design request and inspect example candidates.|配置分子设计请求，查看示例候选分子。
Property-conditioned de novo generation and source-conditioned molecular editing.|基于性质条件的从头生成，以及基于源分子的条件编辑。
Model not found|未找到此模型
Back to models|返回模型目录
Switch model|切换模型
Provisional name · official model name to be confirmed|临时名称 · 正式模型名称待确认
Local source verified|已查阅本地源码
Source pending|待提供源码
Demo|Demo
Model card|模型介绍
Files & integration|文件与集成
This is an independent UI demo. Example outputs are illustrative, not predictions from this paper.|这是独立的界面 Demo。输出仅作示例，并非该论文模型的预测结果。
Inputs & parameters|输入与参数
Task mode|任务模式
de_novo|从头生成
edit|分子编辑
Compound input · one SMILES per line|化合物输入 · 每行一个 SMILES
Source molecule · SMILES|源分子 · SMILES
Molecule input|分子输入
Build a molecule from property conditions.|根据性质条件构建分子。
Examples|示例
Load example|载入示例
Benzoic acid|苯甲酸
Input modality · proposed|输入模态 · 拟定
Target structure reference · proposed|靶标结构引用 · 拟定
Requested candidates · proposed|请求候选分子数量 · 拟定
Property conditions|性质条件
Add condition|添加条件
Property|性质
Goal|目标方式
Target|目标值
around|接近目标值
increase|增加
decrease|降低
preserve|保持
Remove condition|移除条件
Fields follow the local MOSA request examples; no checkpoint is loaded by this page.|字段遵循本地 MOSA 请求示例，此页面未加载模型检查点。
Input controls are proposed until the paper author confirms the adapter contract.|输入控件为拟定方案，待论文作者确认适配器接口。
Preparing preview…|正在准备预览…
Run UI demo|运行界面 Demo
Reset|重置
Output preview|输出预览
Example ready|示例已就绪
Waiting for input|等待输入
Preview|预览
Request JSON|请求 JSON
Export request|导出请求
Simulating the interface only.|仅模拟界面交互流程。
Your model output appears here|模型输出将显示在这里
Load an example or enter your own request, then run the UI demo.|载入示例或填写请求，然后运行界面 Demo。
Illustrative output|示例输出
Not a model inference result|非真实模型推理结果
Export demo result|导出 Demo 结果
Embedding preview · 8 illustrative dimensions|嵌入预览 · 8 个示例维度
Actual embedding dimensions depend on the research model.|实际嵌入维度由研究模型决定。
Endpoint|预测指标
Normalized demo score|归一化演示评分
Example response|示例响应
This fixed example does not satisfy or optimize your requested conditions.|此固定示例不代表满足或优化了你请求的条件。
About this model|关于模型
MOSA uses a frozen Qwen2.5-VL-7B-Instruct backbone with shared and task-specific low-rank branches. Molecules are represented as SMILES.|MOSA 使用冻结的 Qwen2.5-VL-7B-Instruct 主干，结合共享及任务专属的低秩分支，以 SMILES 表示分子。
This entry follows the meeting brief. The official model name, paper link, supported inputs and checkpoint are awaiting author confirmation.|此条目依据会议说明建立。正式模型名称、论文链接、支持的输入及检查点待作者确认。
Intended interface|接口设计
De novo requests use source <EMPTY>. Editing requests provide a source SMILES. Property conditions specify a numeric target or a directional goal. Responses contain plan and smiles.|从头生成使用 source <EMPTY>，编辑请求提供源分子 SMILES。性质条件指定数值目标或变化方向，响应包含 plan 和 smiles。
The demo provides a task-specific input form, example request and output preview. Parameters are provisional and do not assert the paper’s exact capabilities.|Demo 提供对应任务的输入表单、请求示例和输出预览。参数尚待确认，不代表论文模型的确切能力。
Limitations|使用限制
All outputs in this website are simulated. Do not interpret them as measured model performance or scientific predictions.|网站中的所有输出均为模拟内容，不代表实测模型性能或科学预测。
Model metadata|模型信息
Documentation|说明文档
unstated|未注明
internal|实验室内部
Method figure|方法图
Input controls follow the demo interface. The Documentation tab records the input and output the published code actually uses.|输入控件对应 Demo 界面。已发表代码真正使用的输入输出记录在“说明文档”标签页。
One page per model and per tool: what it takes in, what it gives back, and how to use it here.|每个模型和每个工具都有一页：输入什么、输出什么、在平台上怎么用。
Search documentation|搜索文档
documents|篇文档
No documentation found|没有找到文档
Try another search term.|换一个搜索词试试。
Documentation not found|没有找到这篇文档
On this page|本页目录
Open model|打开模型
Open tool|打开工具
Model|模型
Application|应用
Overview|概述
Input|输入
Output|输出
Weights and data|权重与数据
Using it here|在平台上怎么用
What it does|功能说明
How to use it|使用说明
Notes and limits|注意事项
Where it runs|运行环境
model entries|个模型条目
Weights published|权重已发布
Weights to verify|权重待核对
Weights not published|权重未发布
Input|输入
Output|输出
Repository|代码仓库
Resource Repository|仓库
Resources|资源
Back|返回
Licence|开源协议
Author|作者
Publication|论文信息
Checkpoint|检查点
Not connected|未连接
Read-only inspection of the local MOSA repository informed this demo. The research repository was not modified.|此 Demo 依据对本地 MOSA 仓库的只读检查设计，研究仓库未被修改。
Local reference|本地参考文件
Role|用途
Method and runtime requirements|方法与运行环境要求
Generation and editing request examples|生成与编辑请求示例
Property and scoring contract|性质与评分接口约定
Author integration pending|待作者提供集成信息
Add the official repository, validated example, checkpoint and runtime interface here when available.|获得后在此补充正式仓库、验证示例、检查点和运行接口。
Confirm source and license|确认源码与许可
Validate reference input and output|验证参考输入与输出
Connect checkpoint and runtime|连接检查点与运行环境
Replace simulated outputs with inference|用真实推理替换模拟输出
Use research models together in purpose-built workspaces.|在专用工作区中组合使用研究模型。
Drug discovery workbench preview|药物发现工作台预览
Research workflow|研究工作流
Drug discovery workbench|药物发现工作台
Connect representations, virtual screening, property prediction and molecule design in one project.|在同一项目中衔接表征学习、虚拟筛选、性质预测和分子设计。
Open workbench|打开工作台
Looking for a single model?|想单独体验某个模型？
Every research model has its own standalone demo in the model catalog.|模型目录中，每个研究模型都有独立 Demo。
Browse models|浏览模型
Enter a molecule before running the demo.|运行 Demo 前请输入分子。
Keep the demo input under 4,000 characters.|Demo 输入请控制在 4,000 个字符以内。
Select at least one endpoint.|请至少选择一个预测指标。
Provide a numeric target for each around condition.|请为每个“接近目标值”条件填写有效数值。
`.trim().split('\n').map(line=>{const i=line.indexOf('|');return [line.slice(0,i),line.slice(i+1)]})));

Object.assign(zh, {
  'UI preview': '界面预览',
});

Object.assign(zh, {'De novo generation':'从头生成','Molecular editing':'分子编辑'});

Object.assign(zh, {
  'Molecules & structures':'分子与结构',
  'Enter a structure, inspect it and save it to your library.':'输入分子结构，检查后保存到化合物库。',
  'Structure validation':'结构校验','Structure type':'结构类型','Structure view':'结构视图',
  'Small molecule':'小分子','Protein':'蛋白质','Complex':'复合物','Input method':'输入方式','Upload file':'上传文件',
  'Compound name':'化合物名称','Structure name':'结构名称','Optional name':'可选名称',
  'Used to identify this structure in your library.':'用于在库中标识该结构。',
  'Supported file formats':'支持的文件格式','Single or multiple records · up to 10 MB':'单个或多个分子 · 最大 10 MB',
  'First model · original coordinates preserved':'读取第一个模型 · 保留原始坐标',
  'Paste a SMILES string':'粘贴 SMILES 字符串','One molecule or connected-component set per input.':'每次输入一个分子或一组相连片段。',
  'Parse structure':'解析结构','Parsing structure…':'正在解析结构…','Validate':'校验',
  '2D structure':'2D 结构','3D structure':'3D 结构','3D conformer':'3D 构象',
  'Molecular formula':'分子式','Molecular weight':'分子量','Heavy atoms':'重原子数',
  'Imported coordinates':'已有导入坐标','Not generated':'尚未生成','Generate conformer':'生成构象','View 3D':'查看 3D',
  'Save to compound library':'保存到化合物库','Save structure asset':'保存结构资产','Saving…':'正在保存…',
  'Saved in this browser':'已保存到当前浏览器','Structure saved in this browser.':'结构已保存到当前浏览器。','Open library':'打开化合物库',
  'Your structure appears here':'结构将在这里显示','Structure unavailable':'无法显示结构',
  'Enter SMILES or choose a file, then parse the structure.':'输入 SMILES 或选择文件，然后解析结构。',
  'No 3D coordinates':'尚无 3D 坐标','Upload a MOL or SDF file with 3D coordinates.':'上传包含 3D 坐标的 MOL 或 SDF 文件。',
  'About conformer generation':'关于构象生成','SMILES describes connectivity, not a measured 3D structure.':'SMILES 描述原子连接关系，不包含实测 3D 结构。',
  'This browser tool does not generate conformers. Upload a MOL or SDF file with 3D coordinates to inspect it here.':'构象生成需要计算服务，目前尚未接入。可上传包含 3D 坐标的 MOL 或 SDF 文件，在这里交互查看。',
  'Structure tools could not load. Please try again.':'结构工具加载失败，请重试。',
  '3D display is unavailable. Check WebGL support in your browser.':'3D 显示不可用，请检查浏览器是否支持 WebGL。',
  '2D molecular structure generated from the current input':'根据当前输入生成的 2D 分子结构',
  'Interactive 3D structure: drag to rotate, scroll to zoom':'交互式 3D 结构：拖动旋转，滚动缩放',
  'Coordinates from uploaded file':'坐标来源：上传文件','Sticks':'棍棒模型','Atoms':'原子','Chains':'链',
  'Choose a structure file':'选择结构文件','Upload structure file':'上传结构文件','Click to browse · up to 10 MB':'点击选择 · 最大 10 MB',
  'Record to inspect':'当前查看记录','Save the selected record. Other records remain in this file.':'保存当前选中的记录，其余记录保留在文件中。',
  'Basic checks passed':'基础检查通过','Validation failed':'校验未通过','Review warnings before use':'使用前请检查警告',
  'Original input unchanged':'原始输入未修改','Untitled structure':'未命名结构','Done':'完成',
  'Passing these checks does not establish synthesizability or biological activity.':'检查通过不代表可合成性或生物活性。',
  'SMILES / structure parsing':'SMILES / 结构解析','Valence and aromaticity':'价态与芳香性','Atomic stereocenters':'原子立体中心',
  'Connected components':'连通片段','Passed':'通过','Failed':'失败','Not run':'未执行',
  'Unspecified stereocenters':'存在未指定的手性中心','No unspecified stereocenters':'无未指定手性中心',
  'Multiple fragments; original structure retained':'存在多个片段，保留原始结构','Single component':'单一连通片段',
  'Coordinate parsing':'坐标解析','Protein atoms':'蛋白质原子','Atoms read':'已读取原子',
  'Non-water hetero residues':'非水异源残基','Present':'已识别','None found':'未发现','Protein preparation':'蛋白质准备',
  'Missing residues, protonation and clashes have not been assessed':'缺失残基、质子化和碰撞尚未评估',
  'Enter a SMILES string or upload a structure file.':'请输入 SMILES 或上传结构文件。',
  'This molecular record is too large for interactive inspection.':'该分子记录过大，无法交互检查。',
  'Chemical sanitization failed. Check atom valences and aromatic bonds.':'化学结构检查失败，请检查原子价态和芳香键。',
  'Structure could not be parsed. Check atom symbols, brackets and ring closures.':'结构解析失败，请检查原子符号、括号和环闭合标记。',
  'Use a small molecule with at most 1,500 atoms. Import proteins in the protein tab.':'小分子最多支持 1,500 个原子，请在蛋白质标签页导入蛋白质。',
  'Upload a PDB or mmCIF structure first.':'请先上传 PDB 或 mmCIF 结构。',
  'No valid atom coordinates were found in this file.':'文件中未找到有效的原子坐标。',
  'No protein ATOM records were found. Use the small-molecule tab for ligands.':'未找到蛋白质 ATOM 记录。请在小分子标签页导入配体。',
  'Structure could not be parsed. Check that the file is a valid PDB or mmCIF.':'结构解析失败，请检查文件是否为有效的 PDB 或 mmCIF。',
  'Use a file smaller than 10 MB.':'请选择小于 10 MB 的文件。','Use a PDB or mmCIF file.':'请选择 PDB 或 mmCIF 文件。',
  'Use a SMILES, SMI, MOL, SDF or CSV file.':'请选择 SMILES、SMI、MOL、SDF 或 CSV 文件。',
  'The file contains no molecular records.':'文件中没有分子记录。','Use a file with at most 1,000 records.':'请选择不超过 1,000 条记录的文件。',
  'CSV could not be read. Check the columns and quotation marks.':'无法读取 CSV，请检查列和引号。',
  'CSV needs a column named smiles, canonical_smiles or isomeric_smiles.':'CSV 需要包含 smiles、canonical_smiles 或 isomeric_smiles 列。',
  'Local storage is unavailable. Export the structure instead.':'本地存储不可用，请启用浏览器存储后重试。',
  'Could not save locally. Check available browser storage.':'无法保存，请检查浏览器的可用存储空间。',
  'Saved structure was not found in this browser.':'当前浏览器中未找到该结构。',
  'Saved structures':'已保存结构','Illustrative candidates':'演示候选分子','Import structure':'导入结构',
  'Loading structures…':'正在加载结构…','Your structure library is empty':'结构库还没有内容',
  'Import molecules or protein structures to inspect and save them locally.':'导入分子或蛋白质结构，检查后保存在当前浏览器中。',
  'Structures saved locally in this browser.':'结构保存在当前浏览器本地。','Molecular structure':'分子结构',
  'Local structure processing':'本地结构处理','Browser workspace':'浏览器工作区',
});

Object.assign(zh, {
 'Built-in structure library':'内置结构库','Built-in structure':'内置结构',
 'Explore built-in molecules, proteins and complexes':'探索内置的小分子、蛋白质与复合物',
 'Choose a structure to open it immediately. No upload required.':'选择即可查看结构，无需上传文件。',
 'Search built-in structures':'搜索内置结构','Search name, Chinese alias, formula, PDB / CID / ChEMBL ID':'搜索名称、中文别名、分子式或 PDB / CID / ChEMBL 编号',
 'All structures':'全部结构','Clear search':'清空搜索','Open structure':'打开结构','Open original source':'打开原始来源',
 'Reference compounds':'参考化合物','Drug research compounds':'药物研究化合物','Protein structures':'蛋白质结构','Molecular complexes':'分子复合物',
 'No matching structures':'没有匹配的结构','Try another name or identifier, or choose All structures.':'尝试其他名称或编号，或切换到全部结构。',
 'Reset search':'重置搜索','structures found':'条结构','Data sources & licenses':'数据来源与许可','Catalog pages':'结构库分页','Previous page':'上一页','Next page':'下一页',
 'Coordinates from RCSB PDB':'坐标来源：RCSB PDB','Retry':'重试',
 'The built-in library could not load. Please try again.':'内置结构库加载失败，请重试。',
 'This built-in structure could not load. Please try again.':'该内置结构加载失败，请重试。'
});

Object.assign(zh,{
 'Small-molecule renderer':'小分子渲染器','Protein renderer':'蛋白质渲染器','Complex renderer':'复合物渲染器','RDKit validation':'RDKit 校验','Tanimoto similarity':'Tanimoto 分子相似度',
 'Inspect SMILES and 2D structures, or view imported 3D coordinates.':'输入 SMILES 查看 2D 结构，或展示导入的 3D 坐标。','Explore protein ribbons, chains and original atomic coordinates.':'查看蛋白质飘带、链和原始原子坐标。',
 'Check molecular syntax, valence, aromaticity, fragments and stereocenter warnings.':'检查分子语法、价态、芳香性、片段和手性中心警告。','Compare two molecules with Morgan fingerprints and side-by-side 2D views.':'使用 Morgan 指纹比较两个分子，并排查看 2D 结构。',
 'View proteins and bound ligands together in a single 3D scene.':'在同一 3D 场景中查看蛋白质与结合配体。','Find and open bundled molecules, proteins and molecular complexes.':'搜索并直接打开内置的小分子、蛋白质和复合物。',
 'Molecular properties':'分子性质计算','Calculate molecular weight, LogP, TPSA, hydrogen-bond donors and acceptors.':'计算分子量、LogP、TPSA、氢键供体与受体数量。',
 'Structure format converter':'结构格式转换','Convert molecular representations and export SMILES, MOL or SDF.':'转换分子表示，导出 SMILES、MOL 或 SDF。',
 'Substructure search':'子结构搜索','Find a fragment or SMARTS pattern in a molecule collection.':'在分子集合中查找指定片段或 SMARTS 模式。',
 'Molecule deduplication':'分子批量去重','Find duplicate structures and choose how to handle salts and stereochemistry.':'识别重复结构，并选择盐形式与立体化学的处理规则。',
 'Connect representations, screening, property prediction and molecule design.':'连接多模态表征、筛选、性质预测和分子设计。',
 'All tools':'全部工具','Visualization':'结构展示','Analysis':'分子分析','Data tools':'数据处理','Workflows':'研究流程','Application category':'应用分类',
 'Available':'可使用','Planned':'规划中','Not connected yet':'尚未接入','Open tool':'打开工具','tools':'个工具','Protein–ligand':'蛋白质–配体','Descriptors':'描述符','Matching':'结构匹配','Batch':'批量处理',
 'Compare the molecular fingerprints of two structures.':'比较两个分子的结构指纹相似度。','Molecule A':'分子 A','Molecule B':'分子 B','Choose from library':'从结构库选择',
 'A 2D preview appears after comparison.':'完成比较后显示 2D 结构。','Morgan fingerprint · radius 2 · 2,048 bits · chirality off':'Morgan 指纹 · 半径 2 · 2,048 位 · 不编码手性',
 'Calculating…':'正在计算…','Compare molecules':'比较分子','Comparison result':'比较结果','Shared on-bits':'共有置位数','Union on-bits':'并集置位数',
 'Similarity measures fingerprint overlap, not biological activity or 3D shape. A score of 1 does not prove molecular identity.':'该分数衡量指纹重合程度，不代表生物活性或 3D 形状相似度。分数为 1 也不能证明分子完全相同。',
 'Original structures retained; no salt stripping or tautomer normalization.':'保留原始结构；未进行去盐或互变异构体归一化。','Fingerprint calculation failed.':'指纹计算失败，请检查输入后重试。','These inputs have no fingerprint bits to compare.':'这些输入没有可比较的指纹置位。'
});

Object.assign(zh,{
 'Home':'首页','Go to homepage':'返回首页','A workspace for molecular research':'分子研究，从这里开始',
 'Start with a molecule.':'从一个分子出发。','Explore what comes next.':'探索下一种可能。',
 'Discover research models, inspect molecular structures and use practical chemistry tools, all in one place.':'发现研究模型，查看分子结构，使用常用化学分析工具。',
 'Open applications':'打开应用','Research models':'研究模型','Available tools':'可用工具',
 'Illustration of a ligand inside a protein pocket':'蛋白质口袋中配体的科学示意图','Structure brings research into focus.':'从结构，看见研究的可能。','Protein–ligand illustration':'蛋白质–配体示意图',
 'Start with a tool':'从常用工具开始','All applications':'全部应用','SMILES · 2D & imported 3D':'SMILES · 2D 与导入 3D','PDB · mmCIF · ribbons':'PDB · mmCIF · 飘带结构',
 'Parsing · valence · stereochemistry':'解析 · 价态 · 立体化学','Two molecules · one comparison':'双分子结构比较',
 'Explore research methods':'探索研究方法','All models':'全部模型','Model interfaces are available to explore. Research inference is not connected.':'可体验模型界面，真实研究推理尚未接入。',
 'A structure to start from':'从内置结构开始','Choose a molecule, protein or complex from the built-in collection and open its structure directly.':'从内置库选择小分子、蛋白质或复合物，直接打开对应结构。',
 'Collection counts are unavailable. Open the library to retry.':'暂时无法读取结构数量，可打开结构库重试。','Browse structures':'浏览结构库',
 'Bring your research together':'进入完整研究工作台','Explore the drug discovery workbench and its connected research modules.':'在药物发现工作台中探索表征、筛选、性质预测和分子设计模块。'
});

// Shell redesign: sidebar groups, breadcrumb and agent placeholders.
Object.assign(zh, {
  'Explore':'探索','Project':'项目',
  'Main navigation':'主导航','Breadcrumb':'当前位置',
  'Configure research agents from models, tools and instructions.':'用模型、工具和指令配置研究智能体。',
  'Chain agents and tools into multi-step research workflows.':'将智能体和工具串联为多步骤研究工作流。',
  'This page is a placeholder. No agents are configured or executed yet.':'此页面为占位页，尚未配置或运行任何智能体。',
});

// Applications directory search and pagination.
Object.assign(zh, {
  'Search tools by name, description or tag…':'按名称、说明或标签搜索工具…','Search tools':'搜索工具',
  'No tools found':'没有找到工具','Try another name, tag or category.':'换个名称、标签或分类试试。','Pagination':'分页',
});

// Theme switch and standalone home page.
Object.assign(zh, {
  'Open workspace':'进入工作台','Switch to light mode':'切换到浅色模式','Switch to dark mode':'切换到深色模式',
});

// Showcase home page.
Object.assign(zh, {
  'HU LAB · AI for molecular discovery':'HU LAB · 人工智能驱动的分子发现',
  'Research models, molecular structures and chemistry tools from HU Lab, gathered in one place.':'HU Lab 的研究模型、分子结构与化学工具，汇聚于此。',
  'Enter the platform':'进入平台','Our research':'研究方向','Platform at a glance':'平台概览',
  'Small molecules':'小分子','Proteins':'蛋白质','Molecular complexes':'分子复合物',
  'Research directions':'研究方向','From representation to design.':'从分子表征，到分子设计。',
  'Built on open science':'基于开放科学','Traceable data, established tools.':'可追溯的数据，成熟的工具。',
  'Ready to explore?':'准备好开始探索了吗？','Browse the research models or open a structure in the built-in library.':'浏览研究模型，或从内置结构库打开一个结构。',
});

// Tool pages 2026-10-09: shared frame, local runtime and the four batch chemistry tools.
Object.assign(zh, {
  'Runs locally':'本地运行','Loading runtime…':'正在加载运行环境…','Runtime failed to load':'运行环境加载失败','Try again':'重试',
  'Calculations run in your browser. Structures are not uploaded.':'计算在你的浏览器中完成，结构不会上传。',
  'Local runtime':'本地运行环境','Browser':'浏览器','This tool was not found.':'未找到这个工具。',
  'Input':'输入','Results':'结果','Query':'查询','Matches':'匹配结果','Export CSV':'导出 CSV','Name':'名称',
  'Load example':'载入示例','Upload file':'上传文件','Molecules':'分子','Molecules to search':'待搜索分子',
  'One SMILES per line, optionally followed by a name':'每行一个 SMILES，可在后面加名称',
  'SMILES, SMI, CSV or SDF · up to 1,000 molecules':'支持 SMILES、SMI、CSV、SDF · 最多 1,000 个分子',
  'Use at most 1,000 molecules at a time.':'一次最多处理 1,000 个分子。','Add at least one molecule.':'请至少添加一个分子。',
  'Structure could not be parsed.':'无法解析该结构。','Could not parse':'无法解析','Parsed':'已解析',
  'Calculate properties':'计算性质','Pass Rule of Five':'符合五规则','Pass':'符合','violations':'项违反',
  'RotB':'可旋转键','Rings':'环数','Fsp3':'Fsp3',
  'cLogP is the Crippen estimate. Rule of Five allows one violation and is a guideline, not a filter.':'cLogP 为 Crippen 估算值。五规则允许一项违反，仅作参考，不是筛选标准。',
  'Add molecules and calculate properties.':'添加分子后计算性质。','No results yet':'还没有结果','Calculating…':'正在计算…',
  'SMILES or Molfile':'SMILES 或 Molfile','Convert':'转换','Copy':'复制','Copied':'已复制','Representations':'表示形式',
  'Canonical SMILES':'规范 SMILES','Kekulé SMILES':'Kekulé SMILES',
  'Paste a SMILES string or Molfile first.':'请先粘贴 SMILES 或 Molfile。','Copy is not available in this browser.':'当前浏览器不支持复制。',
  'Structure could not be parsed. Check atom symbols, brackets and ring closures.':'无法解析该结构，请检查原子符号、括号和成环编号。',
  'No structure converted yet':'还没有转换结构','Paste a structure and choose Convert.':'粘贴结构后点击“转换”。',
  'SMARTS or SMILES pattern':'SMARTS 或 SMILES 子结构','Search':'搜索','Searching…':'正在搜索…','No search yet':'还没有搜索',
  'Carboxylic acid':'羧酸','Benzene ring':'苯环','Amide':'酰胺','Sulfonamide':'磺酰胺','Halogen':'卤素',
  'Show matches only':'只看匹配','molecules contain':'个分子包含','match':'处匹配','matches':'处匹配','No match':'未匹配',
  'The query could not be read as SMARTS or SMILES.':'无法将查询解析为 SMARTS 或 SMILES。',
  'No molecules match this pattern':'没有分子匹配这个子结构','Enter a pattern and search the molecule list.':'输入子结构，在分子列表中搜索。',
  'Matches are highlighted in cyan. Aromatic and aliphatic atoms are matched as written in the pattern.':'匹配部分以青色高亮。芳香与脂肪原子按查询中的写法匹配。',
  'Strip salts and solvents':'去除盐和溶剂','Keep the largest fragment of each record.':'每条记录只保留最大的片段。',
  'Ignore stereochemistry':'忽略立体化学','Treat stereoisomers as the same structure.':'把立体异构体视为同一结构。',
  'Find duplicates':'查找重复','Input records':'输入记录','Unique structures':'唯一结构','Duplicate groups':'重复组',
  'Unique SMILES':'唯一 SMILES','Mapping CSV':'对应关系 CSV','Group':'重复组','records':'条记录','Kept':'保留',
  'No duplicates found':'没有发现重复','Every parsed record is a distinct structure with the current options.':'在当前选项下，每条已解析记录都是不同的结构。',
  'Add molecules and find duplicates.':'添加分子后查找重复。',
  'Compared by RDKit canonical SMILES. Charges are not neutralised and tautomers are not standardised.':'按 RDKit 规范 SMILES 比较。不会中和电荷，也不会做互变异构标准化。',
});

// Home page v3 2026-10-09: research-platform tone.
Object.assign(zh, {
  'HU Lab · Molecular discovery platform':'HU Lab · 分子发现平台',
  'Models, structures and chemistry tools for drug discovery.':'面向药物发现的模型、结构与化学工具。',
  'One workspace for the lab’s research models, a curated structure library and cheminformatics tools that run in your browser.':'在同一个工作区中使用实验室的研究模型、精选结构库，以及直接在浏览器中运行的化学信息学工具。',
  'Open tools':'打开工具','Platform':'平台','Tools':'工具','Research':'研究','Venue':'发表','Task':'任务','Data & methods':'数据与方法',
  'Research models are organised along the discovery pipeline. Each opens as an interface preview with its request format.':'研究模型按药物发现流程组织。每个模型都可以打开界面预览，并查看其请求格式。',
  'Chemistry that runs in your browser.':'在浏览器中运行的化学计算。',
  'RDKit and 3Dmol.js run locally as WebAssembly and WebGL. Structures you enter are not uploaded.':'RDKit 与 3Dmol.js 以 WebAssembly 和 WebGL 在本地运行，你输入的结构不会上传。',
  'Research behind the platform.':'平台背后的研究。',
  'Learn shared embeddings across molecular views.':'在多种分子视图之间学习共享表征。',
  'Rank a compound library against a target.':'针对靶点对化合物库进行排序。',
  'Profile activity, ADMET and physicochemical endpoints.':'预测活性、ADMET 与理化性质终点。',
  'Generate and edit candidates under explicit constraints.':'在明确约束下生成与编辑候选分子。',
  'Experimental protein and complex structures':'实验测定的蛋白与复合物结构',
  'Compound identities and descriptors':'化合物标识与描述符',
  'Bioactive molecules and drug records':'生物活性分子与药物记录',
  'Cheminformatics, running as WebAssembly':'化学信息学，以 WebAssembly 运行',
  'Interactive molecular graphics':'交互式分子图形',
});
Object.assign(zh, {'Chemistry tools':'化学工具'});

Object.assign(zh, {'MOSA':'MOSA'});
Object.assign(zh, {
  'Run a drug design pipeline step by step and see how many molecules each step keeps.':'按步骤运行药物设计流程，查看每一步保留了多少分子。',
  'Workflow templates':'工作流模板','steps':'步','Pipeline':'流程',
  'Lead optimisation':'先导化合物优化','Library triage':'化合物库筛选','De novo design':'从头设计',
  'Edit a lead with MOSA, keep candidates that stay drug-like and close to the lead.':'用 MOSA 编辑先导分子，保留类药且与先导分子相近的候选。',
  'Clean a compound list, drop molecules that fail drug-likeness or carry alerts, rank by similarity.':'清洗化合物列表，去掉不类药或含警示结构的分子，按相似度排序。',
  'Ask MOSA for molecules with a target property profile, then filter and rank by closeness to it.':'让 MOSA 按目标性质组合生成分子，再过滤并按与目标的接近程度排序。',
  'Input molecules':'输入分子','Generate candidates':'生成候选分子','Standardise and deduplicate':'标准化与去重','Property filter':'性质过滤','Structural alerts':'结构警示','Similarity to reference':'参考分子相似度','Rank and select':'排序与筛选',
  'Run workflow':'运行工作流','Running workflow…':'工作流运行中…','Save workflow':'保存工作流','Open workflow':'打开工作流',
  'Parameters changed. Run again to update the results.':'参数已修改，重新运行后结果才会更新。','Showing the last run':'显示的是上一次运行结果',
  'Kept':'保留','Removed':'排除','Export results':'导出结果',
  'Model output':'模型输出','Manual input':'手动输入','Manual input · not model output':'手动输入 · 非模型输出',
  'No molecules left after this step':'这一步之后没有剩余分子','Nothing was removed in this step':'这一步没有排除任何分子',
  'Waiting for earlier steps':'等待前面的步骤完成','This step did not run':'这一步没有运行','Run the workflow to see this step’s output':'运行工作流后可查看这一步的输出',
  'An earlier step failed, so the run stopped there.':'前面有一步失败，运行在那里停止了。',
  'Candidates in this run come from the manual list in the generation step, not from MOSA.':'本次运行的候选分子来自生成步骤里的手动列表，不是 MOSA 生成的。',
  'The first molecule is the lead for editing and similarity.':'第一个分子作为编辑和相似度比较的先导分子。',
  'Source molecule: the first workflow input.':'源分子：工作流的第一个输入分子。','Source: <EMPTY>':'源分子：<EMPTY>',
  'Candidate molecules · manual input':'候选分子 · 手动输入',
  'Example: approved kinase inhibitors with published structures, one written as a salt.':'示例：已上市激酶抑制剂的公开结构，其中一个写成盐的形式。',
  'Example: small approved drugs with published structures.':'示例：若干已上市小分子药物的公开结构。',
  'Ignore stereochemistry':'忽略立体化学','Treat stereoisomers as the same structure.':'把立体异构体视为同一结构。',
  'Max Rule of Five violations':'五规则最多违反项','Max TPSA (Å²)':'TPSA 上限 (Å²)','Max rotatable bonds':'可旋转键上限',
  'Aromatic nitro':'芳香硝基','Aldehyde':'醛基','Acyl halide':'酰卤','Azo group':'偶氮基','Free thiol':'游离巯基','Epoxide or aziridine':'环氧或氮丙啶','Isocyanate':'异氰酸酯','Peroxide':'过氧化物',
  'A short list of reactive or unstable groups for illustration. It is not a full PAINS or Brenk filter.':'这里只列出少量常见的活泼或不稳定基团作示例，不等同于完整的 PAINS 或 Brenk 过滤。',
  'First input molecule':'第一个输入分子','Compare every candidate with the lead.':'每个候选都与先导分子比较。','Reference SMILES':'参考分子 SMILES','Compare with a molecule you enter.':'与你输入的分子比较。',
  'Minimum Tanimoto':'最低 Tanimoto','Morgan fingerprint · radius 2 · 2,048 bits · Tanimoto coefficient.':'Morgan 指纹 · 半径 2 · 2,048 位 · Tanimoto 系数。',
  'Rank by':'排序依据','Similarity':'相似度','Closeness to targets':'与目标的接近程度','Order':'顺序','High to low':'从高到低','Low to high':'从低到高','Keep top':'保留前',
  'Distance from the targets:':'与目标的距离：','Each difference is divided by a typical spread so properties weigh about equally.':'每项差值除以一个典型范围，使各性质的权重大致相当。','Distance':'距离',
  'Duplicate of':'重复于','Contains':'含有',', ':'、','Outside the top':'未进入前','Rule of Five violations':'五规则违反','Rotatable bonds':'可旋转键',
  'Structure could not be parsed':'无法解析结构','Model output did not match the response format':'模型输出不符合响应格式',

  'Add at least one molecule.':'请至少添加一个分子。',
  'Molecular editing needs a lead molecule from the step before.':'分子编辑需要上一步提供先导分子。',
  'The workflow input has no readable molecule to compare against.':'工作流输入中没有可用于比较的有效分子。',
  'The reference molecule could not be read as SMILES.':'参考分子无法按 SMILES 解析。',
  'Add a similarity step before ranking by similarity.':'按相似度排序前需要先有相似度步骤。',
  'Set numeric property targets in the generation step to rank by profile.':'按目标接近程度排序，需要先在生成步骤里设置数值型目标。',
  'This file is not valid JSON.':'这个文件不是有效的 JSON。','This file is not a workflow saved by this platform.':'这个文件不是本平台保存的工作流。',
  'This workflow uses a template this platform does not have.':'这个工作流使用了本平台没有的模板。','The steps in this file do not match its template.':'文件中的步骤与其模板不一致。',
});
Object.assign(zh, {
  'Choose ready-made drug design workflows from the library and add them to your list. Open one from your list to run it.':'从工作流库中挑选写好的药物设计流程，添加到自己的列表，再从列表里打开运行。',
  'Configured workflows':'已配置的工作流','Workflow not found':'找不到此工作流',
  'Open a workflow from the catalog to get started.':'从目录中打开一个工作流即可开始。',
  'Remove this configuration?':'移除此配置？','Remove workflow configuration':'移除工作流配置',
  'My workflows':'我的工作流','Workflow library':'工作流库','Import workflow file':'导入工作流文件','Search workflows':'搜索工作流','All workflows':'全部',
  'Molecule design':'分子设计','Screening':'筛选','Data preparation':'数据准备','Uses MOSA':'使用 MOSA','Runs in browser':'浏览器内计算',
  'In my workflows':'已在我的工作流','Add to my workflows':'添加到我的工作流','Add again':'再添加一份','Added':'已添加','No workflows match':'没有匹配的工作流',
  'Last run':'上次运行','Not run yet':'尚未运行','just now':'刚刚','min ago':'分钟前','h ago':'小时前',
  'Remove from your list?':'从列表中移除？','Remove':'移除','Cancel':'取消','Open':'打开','Remove from my workflows':'从我的工作流移除',
  'No workflows yet':'还没有工作流','Add a workflow from the library. It will appear here, and you can open it to run it and change its settings.':'从工作流库添加一个流程，它会出现在这里，打开后可以运行并修改参数。','Browse the library':'浏览工作流库',
  'My workflows and their settings are saved in this browser only.':'我的工作流及其参数只保存在当前浏览器中。',
  'This workflow is not in your list':'这个工作流不在你的列表中','My workflows are kept in this browser. It may have been removed, or added in another browser.':'我的工作流保存在浏览器本地，它可能已被移除，或是在另一个浏览器中添加的。','Back to my workflows':'返回我的工作流',
  'Workflow name':'工作流名称','Rename':'重命名','Export workflow file':'导出工作流文件','Restore defaults':'恢复默认参数','Steps':'步骤',
  'Lower lipophilicity':'降低亲脂性','Analogue search':'类似物检索','Scaffold filter':'骨架筛选','Drug-likeness check':'类药性评估','Dataset cleanup':'数据集清洗','Reactive group screen':'反应性基团排查',
  'Ask MOSA for edits that lower LogP while keeping polarity, then keep close analogues.':'让 MOSA 在保持极性的前提下降低 LogP，再保留结构相近的类似物。',
  'Find the molecules in a list that are most similar to a reference compound.':'在列表中找出与参考化合物最相似的分子。',
  'Keep molecules that contain a chosen scaffold, here the quinazoline core, then check drug-likeness.':'保留含指定骨架（这里是喹唑啉母核）的分子，再检查类药性。',
  'Compute properties for a list and keep the molecules within Rule of Five, TPSA and flexibility limits.':'计算列表中分子的性质，保留符合五规则、TPSA 和柔性限制的分子。',
  'Remove unreadable records, salts, solvents and duplicates before using a list anywhere else.':'在使用分子列表前，先去掉无法解析的记录、盐、溶剂和重复项。',
  'Flag molecules that carry common reactive or unstable groups.':'找出带有常见活泼或不稳定基团的分子。',
  'Substructure filter':'子结构过滤','Keep matches':'保留匹配','Remove matches':'移除匹配','Keep molecules that contain the pattern.':'保留含有该片段的分子。','Remove molecules that contain the pattern.':'移除含有该片段的分子。',
  'Does not contain the pattern':'不含该片段','Contains the pattern':'含有该片段','The pattern could not be read as SMARTS or SMILES.':'该片段无法按 SMARTS 或 SMILES 解析。',
  'Example: approved COX-2 inhibitors and related NSAIDs with published structures.':'示例：COX-2 抑制剂及相关非甾体抗炎药的公开结构。',
});
Object.assign(zh, {'Example list: published structures of approved drugs, for demonstration.':'示例列表：已获批药物的公开结构，仅作演示。'});
Object.assign(zh, {
  'Workflows':'工作流','My':'我的','My models':'我的模型','My applications':'我的应用',
  'Add to My':'添加到我的','In My':'已在我的','Remove from My':'从我的移除',
  'Models you added from Explore. Open one to use its demo.':'从探索中添加的模型，打开即可使用对应的演示。',
  'Applications you added from Explore. Open one to run it in your browser.':'从探索中添加的应用，打开即可在浏览器中运行。',
  'Workflows you added from Explore. Open one to run it and change its settings.':'从探索中添加的工作流，打开后可以运行并修改参数。',
  'Open a ready-made drug design workflow to configure and run it.':'打开预设的药物设计工作流，即可配置和运行。',
  'No models yet':'还没有模型','Add models from Explore › Models. They will be listed here.':'在"探索 › 模型"中添加模型，它们会列在这里。','Browse models':'浏览模型',
  'No applications yet':'还没有应用','Add applications from Explore › Applications. They will be listed here.':'在"探索 › 应用"中添加应用，它们会列在这里。','Browse applications':'浏览应用',
  'Browse workflows':'浏览工作流','Your list is saved in this browser only.':'你的列表只保存在当前浏览器中。',
});
Object.assign(zh, {
  'Datasets':'数据集','My datasets':'我的数据集','Search datasets':'搜索数据集',
  'Download datasets published on the lab server.':'下载实验室服务器上发布的数据集。',
  'Datasets you added from Explore. Download their files from here.':'从探索中添加的数据集，可以在这里下载文件。',
  'No datasets yet':'还没有数据集','Add datasets from Explore › Datasets. They will be listed here.':'在"探索 › 数据集"中添加数据集，它们会列在这里。','Browse datasets':'浏览数据集',
  'No datasets match':'没有匹配的数据集','No datasets on the server yet':'服务器上还没有数据集','no longer on the server':'服务器上已没有这个数据集',
  'File':'文件','Files':'文件','Size':'大小','files':'个文件','Download':'下载','Copy SHA-256':'复制 SHA-256','Show files':'查看文件','Hide files':'收起文件',
  'Weights and files':'权重与文件','No files for this model on the server yet.':'服务器上还没有这个模型的文件。',
  'Reading the file list from the server…':'正在从服务器读取文件列表…','The download server is not available':'下载服务器暂时无法访问',
  'The download server could not be reached.':'无法连接下载服务器。','The download server did not return manifest.json.':'下载服务器没有返回 manifest.json。','The download server returned an unexpected manifest.':'下载服务器返回的清单格式不对。',
  'Download server not connected':'尚未连接下载服务器',
  'Files are served from the lab server. Run scripts/build-manifest.mjs in the served folder, then build the site with VITE_DOWNLOAD_BASE set to that folder’s address.':'文件由实验室服务器提供。先在服务器的发布目录运行 scripts/build-manifest.mjs，再把 VITE_DOWNLOAD_BASE 设为该目录的网址并构建网站。',
  'Files download straight from the lab server. Check each file against its SHA-256 after downloading.':'文件直接从实验室服务器下载，下载后请用 SHA-256 核对每个文件。',
});
Object.assign(zh,{
  'My workbench':'我的工作台','Your runs, and what you added from Explore, in one place.':'你的运行记录和从探索中添加的内容，都在这里。',
  'Runs today':'今日运行','Completed':'已完成','Running':'运行中','Interrupted':'已中断',
  'Endpoint set':'已设置地址','Not configured':'未配置','Ready':'就绪','Configured':'已配置','Off':'未开启',
  'Modules':'功能模块','All modules':'全部','Added to My':'我的','Tool':'工具','Workflow':'工作流',
  'Runs':'运行记录','Run results':'运行结果','Nothing is running.':'当前没有正在运行的任务。',
  'No runs yet. Runs you start from a tool or a workflow are listed here.':'还没有运行记录。你在工具或工作流里发起的运行会列在这里。',
  'Clear the run history?':'清空运行记录？','Clear':'清空','Clear history':'清空记录','Run history is saved in this browser only.':'运行记录只保存在本浏览器中。',
  'Nothing added yet. Add tools and workflows from Explore.':'还没有添加内容。可以从探索中添加工具和工作流。',
  'Opening a workflow you have not added copies it into My workflows first.':'打开尚未添加的工作流时，会先把它复制到“我的工作流”。',
  'A step failed':'有步骤运行失败',
});
Object.assign(zh,{
  'Overview':'总览','Explore by capability':'按能力探索',
  'Models, tools and workflows from the lab, grouped by what they help you do. Tools and workflows run in your browser; model weights download from the lab server.':'实验室的模型、工具和工作流，按它们能帮你做什么来分组。工具和工作流在浏览器中运行，模型权重从实验室服务器下载。',
  'Capabilities':'能力','Search models, tools and workflows':'搜索模型、工具和工作流','All types':'全部类型','Type':'类型',
  'Model':'模型','Add and open':'添加并打开','Nothing matches':'没有匹配的内容',
  'Model demos are interface previews. Download available files to run models on your own machine.':'除 MOSA 外，其他模型页面在接入推理前都是界面预览。',
  'Virtual screening':'虚拟筛选','Properties & drug-likeness':'性质与成药性','Molecular representations':'分子表示','Structure viewing':'结构查看',
  'Generate new molecules or edit a lead towards target properties.':'生成新分子，或朝目标性质优化先导化合物。',
  'Narrow a library down by similarity, substructure and scaffolds.':'按相似度、子结构和骨架缩小化合物库范围。',
  'Calculate descriptors, check structures and apply drug-likeness rules.':'计算描述符、检查结构并应用成药性规则。',
  'Turn molecules into embeddings for downstream models.':'把分子转成向量表示，供下游模型使用。',
  'Look at molecules, proteins and complexes in 2D and 3D.':'以 2D 和 3D 查看小分子、蛋白和复合物。',
  'Convert formats, remove duplicates and clean a dataset before modelling.':'建模前转换格式、去重并清洗数据集。',
});

// Offline use and local execution.
Object.assign(zh, {
  "Goal": "目标",
  "Result": "结果",
  "Source": "源分子",
  "Browser runtime": "浏览器运行环境",
  "Download server": "下载服务器",
  "Local runtime and files": "本地运行与文件",
  "Project identity and local preferences.": "项目基本信息及本地偏好设置。",
  "Download files for offline use": "下载文件以供离线使用",
  "Offline setup checklist": "离线准备步骤",
  "Download weights for local use": "下载权重以供本地使用",
  "Run the model on your own machine": "在自己的机器上运行模型",
  "Download the base weights and compatible adapters, then run MOSA with the author’s code on your own machine. This page only previews requests and example outputs.": "下载基础权重与兼容的适配器，然后在自己的机器上用作者代码运行 MOSA。本页仅预览请求和示例输出。",
  "Import candidate molecules from your offline model run. This workflow processes them locally and labels them as manual input.": "导入离线模型运行得到的候选分子。本工作流在本地处理它们，并标注为手动输入。",
  "Import candidates": "导入候选分子",
  "Paste candidate molecules to continue.": "请粘贴候选分子后继续。",
  "Running…": "运行中…",
  "Failed": "失败",
  "Manual candidates": "手动候选",
  "removed": "个被排除",
  "molecules": "个分子",
  "Not run": "未运行",
  "Model demos are interface previews. Download available files to run models on your own machine.": "模型 Demo 为界面预览。下载已提供的文件后，在自己的机器上运行模型。",
  "This browser tool does not generate conformers. Upload a MOL or SDF file with 3D coordinates to inspect it here.": "此浏览器工具不生成构象。请上传带有三维坐标的 MOL 或 SDF 文件以在此查看。",
  "Chemistry tools and workflows run in your browser. Download model and dataset files to run research models on your own machine; model demos here are illustrative.": "化学工具与工作流在浏览器中运行。下载模型和数据集文件后，在自己的机器上运行研究模型；此处模型 Demo 的结果仅作示意。",
  "Import offline edits, then keep candidates that stay drug-like and close to the lead.": "导入离线编辑结果，保留类药且与先导分子相近的候选。",
  "Import offline candidates, then rank close analogues by lower LogP.": "导入离线候选，按较低 LogP 对结构相近的类似物排序。",
  "Import offline candidates, then filter and rank by closeness to the target property profile.": "导入离线候选，过滤后按与目标性质组合的接近程度排序。"
});

Object.assign(zh, {"MOSA has a standalone generation and editing demo in the model catalog. It previews requests from the local source; real model runs use the author’s code on your own machine.":"MOSA 在模型目录中有独立的生成与编辑 Demo，按本地源码预览请求；真实模型运行需在自己的机器上使用作者代码。"});

Object.assign(zh, {"Model names, repositories and input/output come from each paper and its code. Demos preview the interface; download available files to run research models on your own machine.":"模型名称、仓库与输入输出均来自各论文及其代码。Demo 用于体验界面；下载已提供的文件后，在自己的机器上运行研究模型。","Explore the research models and their demo interfaces. Download available files to run models on your own machine.":"了解研究模型并体验 Demo 界面。下载已提供的文件后，在自己的机器上运行模型。","Research prototype. Model demos preview interfaces; research models run on your own machine.":"研究原型。模型 Demo 用于预览界面；研究模型在自己的机器上运行。"});

// Agent Builder and Workflow Builder — 2026-10-17.
Object.assign(zh, {
  "Agent Builder": "Agent 构建器",
  "Agent details": "Agent 信息",
  "Export all chats": "导出全部对话",
  "Local models": "本地模型",
  "No matching items.": "没有匹配的项目。",
  "No local models found.": "没有找到本地模型。",
  "Choose local models and available tools from the platform.": "从平台中选择本地模型和可用工具。",
  "No tools yet. Add local models or available tools below.": "还没有工具。可在下方添加本地模型或可用工具。",
  "Workflow Builder": "工作流构建器",
  "Agents": "Agent",
  "Import": "导入",
  "Create": "创建",
  "Templates": "模板",
  "Your agents": "我的 Agent",
  "Get started creating an agent": "开始创建 Agent",
  "Create agent": "创建 Agent",
  "Describe what tasks you want it to do": "描述你希望它完成的任务",
  "No description yet": "暂无描述",
  "No model": "未选模型",
  "How agents work": "Agent 如何工作",
  "Hide": "隐藏",
  "Define an agent": "定义 Agent",
  "Choose a language model, write instructions and pick tools from the platform.": "选择语言模型，编写指令，并从平台中挑选工具。",
  "Give it tools": "为它配置工具",
  "Research models, browser applications and your own MCP servers.": "研究模型、浏览器内应用，以及你自己的 MCP 服务器。",
  "Connect it in a workflow": "接入工作流",
  "Place the agent on the Workflow Builder canvas with logic and approval steps.": "把 Agent 放到工作流构建器画布上，与逻辑和审批节点相连。",
  "Run it yourself": "自行运行",
  "Export the definition and run it with your own agent runtime and model weights.": "导出定义，用你自己的 Agent 运行环境和模型权重运行。",
  "Agents are saved in this browser only. This page defines agents; it does not run them or call a language model.": "Agent 只保存在此浏览器中。本页用于定义 Agent，不会运行它们，也不会调用语言模型。",
  "This agent is not in your list": "这个 Agent 不在你的列表中",
  "Agents are kept in this browser. It may have been removed, or created in another browser.": "Agent 保存在此浏览器中，它可能已被删除，或是在其他浏览器中创建的。",
  "Back to agents": "返回 Agent 列表",
  "Back to Marketplace": "返回商城",
  "Back to Repository": "返回仓库",
  "Back to chat": "返回对话",
  "Confirm build": "确认构建",
  "Configure an API key in Settings to choose a model.": "请先在设置中配置 API 密钥，再选择语言模型。",
  "Choose a model from the configured providers.": "请选择已配置 API 密钥的服务商下的模型。",
  "Configure an API key first": "请先配置 API 密钥",
  "Models are shown for providers with a saved API key.": "仅显示已保存 API 密钥的服务商下的模型。",
  "Configure API keys": "配置 API 密钥",
  "Unavailable": "不可用",
  "OpenAI models can be saved in agent definitions. OpenAI chat is not connected yet.": "OpenAI 模型可保存到 Agent 定义中。OpenAI 对话调用尚未接入。",
  "OpenAI chat is not connected yet.": "OpenAI 对话调用尚未接入。",
  "Lead optimisation agent": "先导优化 Agent",
  "Generate or edit small molecules with MOSA and inspect the returned structures.": "用 MOSA 生成或编辑小分子，查看返回的候选结构。",
  "Sample small molecules with RL-Diffusion and inspect their structures and calculated properties.": "用 RL-Diffusion 采样小分子，查看候选结构和计算性质。",
  "Propose edits to a lead, then check properties and closeness to the lead.": "对先导分子提出结构修改，再检查性质及与先导分子的相似度。",
  "Screening triage agent": "筛选结果分诊 Agent",
  "Clean a hit list, remove duplicates and find the hits that share a scaffold.": "清理命中列表、去除重复，并找出共享同一骨架的命中分子。",
  "Structure QA agent": "结构质检 Agent",
  "Check molecules and protein files before they go into a model.": "在分子和蛋白文件送入模型前进行检查。",
  "Property profiling agent": "性质画像 Agent",
  "Describe a compound set by its drug-like properties and outliers.": "按类药性质和离群值描述一组化合物。",
  "Research model guide": "研究模型向导",
  "Help someone choose which of the lab’s models fits their data.": "帮助用户选择适合其数据的实验室模型。",
  "Agent name": "Agent 名称",
  "Draft": "草稿",
  "Delete agent": "删除 Agent",
  "Agent definition": "Agent 定义",
  "Description": "描述",
  "What this agent is for": "这个 Agent 的用途",
  "Language model": "语言模型",
  "The model you will run the agent with. Any model name your runtime accepts works.": "运行此 Agent 时使用的模型，填写你的运行环境支持的任意模型名即可。",
  "Instructions": "指令",
  "Describe the task, the steps to follow and how to report results.": "描述任务、要遵循的步骤以及结果的汇报方式。",
  "No tools yet. Add research models, applications or an MCP server below.": "还没有工具。可在下方添加研究模型、应用或 MCP 服务器。",
  "Remove tool": "移除工具",
  "Search tools": "搜索工具",
  "MCP": "MCP",
  "Add MCP server": "添加 MCP 服务器",
  "MCP servers you add are listed with the tools above.": "添加的 MCP 服务器会列在上方的工具中。",
  "Enter a URL that starts with http:// or https://": "请输入以 http:// 或 https:// 开头的地址",
  "Research model": "研究模型",
  "Checks": "检查",
  "Definition": "定义",
  "All checks passed.": "检查全部通过。",
  "Agents are not run in this browser. Export the definition and run it with your own agent runtime; research models run on your own machine.": "Agent 不会在此浏览器中运行。导出定义后用你自己的 Agent 运行环境运行；研究模型在你自己的机器上运行。",
  "Give the agent a name.": "请为 Agent 命名。",
  "Choose a language model.": "请选择语言模型。",
  "Write instructions for the agent.": "请为 Agent 编写指令。",
  "This file is not an agent saved by this platform.": "此文件不是本平台保存的 Agent。",
  "Your workflows": "我的工作流",
  "Get started building a workflow": "开始构建工作流",
  "Create workflow": "创建工作流",
  "Connect agents, tools and logic on a canvas": "在画布上连接 Agent、工具和逻辑",
  "nodes": "个节点",
  "Edited": "编辑于",
  "Workflows are saved in this browser only. The builder checks and exports a workflow; it does not run agents or models.": "工作流只保存在此浏览器中。构建器会检查并导出工作流，不会运行 Agent 或模型。",
  "Workflows are kept in this browser. It may have been removed, or created in another browser.": "工作流保存在此浏览器中，它可能已被删除，或是在其他浏览器中创建的。",
  "Back to workflows": "返回工作流列表",
  "Back to Build": "返回构建",
  "New agent": "新 Agent",
  "New workflow": "新工作流",
  "Agent with approval": "带人工审批的 Agent",
  "An agent drafts a result and a person approves it before it is returned.": "Agent 先起草结果，经人工批准后再返回。",
  "Screening triage": "筛选结果分诊",
  "Clean a hit list with RDKit steps, then let an agent summarise what is left.": "用 RDKit 步骤清理命中列表，再让 Agent 总结剩余分子。",
  "Route by structure type": "按结构类型分流",
  "Classify the input and send molecules, proteins and complexes to the right tool.": "对输入分类，把小分子、蛋白和复合物分别送到合适的工具。",
  "Draft answer": "起草回答",
  "Revise": "修改",
  "Summarise hits": "总结命中",
  "Structure type": "结构类型",
  "Start": "开始",
  "Agent": "Agent",
  "Classify": "分类",
  "End": "结束",
  "Note": "注释",
  "Application": "应用",
  "Chemistry step": "化学步骤",
  "If / else": "条件分支",
  "While": "循环",
  "User approval": "人工审批",
  "Transform": "数据转换",
  "Set state": "设置状态",
  "Core": "核心",
  "Logic": "逻辑",
  "Data": "数据",
  "True": "是",
  "False": "否",
  "Loop": "继续循环",
  "Done": "完成",
  "Approve": "批准",
  "Reject": "驳回",
  "My agent": "我的 Agent",
  "Choose a model": "选择模型",
  "Choose an application": "选择应用",
  "MCP server": "MCP 服务器",
  "Category 1": "类别 1",
  "Category 2": "类别 2",
  "Double-click to write a note": "双击编写注释",
  "Needs attention": "需要处理",
  "Check this node": "请检查此节点",
  "Workflow name": "工作流名称",
  "Mode": "模式",
  "Edit": "编辑",
  "Preview run order": "预览运行顺序",
  "issue": "个问题",
  "issues": "个问题",
  "No issues": "没有问题",
  "Delete workflow": "删除工作流",
  "Add node": "添加节点",
  "Close": "关闭",
  "Nodes": "节点",
  "Canvas tools": "画布工具",
  "Pan (H)": "平移 (H)",
  "Select (V)": "框选 (V)",
  "Undo": "撤销",
  "Redo": "重做",
  "Fit to screen": "适应屏幕",
  "Node settings": "节点设置",
  "Delete node": "删除节点",
  "The workflow begins here with the user’s input. Connect it to the first node.": "工作流从这里接收用户输入开始。请把它连接到第一个节点。",
  "Choose an agent": "选择 Agent",
  "Agents come from Agent Builder.": "Agent 来自 Agent 构建器。",
  "You have no agents yet.": "你还没有 Agent。",
  "Edit this agent": "编辑此 Agent",
  "Open Agent Builder": "打开 Agent 构建器",
  "Node label": "节点名称",
  "Categories": "类别",
  "Remove category": "移除类别",
  "Add category": "添加类别",
  "What the workflow returns": "工作流返回的内容",
  "Research models run on your own machine with the downloaded weights.": "研究模型使用下载的权重在你自己的机器上运行。",
  "Applications run in the browser with RDKit and 3Dmol.js.": "应用在浏览器中使用 RDKit 和 3Dmol.js 运行。",
  "Step": "步骤",
  "The same RDKit steps as the ready-made workflows.": "与现成工作流相同的 RDKit 步骤。",
  "Server URL": "服务器地址",
  "Tool name": "工具名称",
  "Optional": "可选",
  "Condition": "条件",
  "Written as an expression over the workflow state. True goes to the first branch.": "以工作流状态上的表达式书写，结果为真时走第一个分支。",
  "Maximum rounds": "最多轮数",
  "Message to the reviewer": "给审批人的说明",
  "Review before continuing.": "继续之前请审核。",
  "Expression": "表达式",
  "Key": "键",
  "Value": "值",
  "Run order": "运行顺序",
  "Back to editing": "返回编辑",
  "Every node is connected and configured.": "所有节点都已连接并配置完成。",
  "This preview shows the order a runtime would visit the nodes. Nothing is executed in the browser.": "此预览展示运行时访问节点的顺序，浏览器中不会执行任何内容。",
  "A workflow needs exactly one Start node.": "工作流需要且只能有一个开始节点。",
  "Connect Start to the first node.": "请把开始节点连接到第一个节点。",
  "Not connected to Start.": "未与开始节点相连。",
  "Choose an agent for this node.": "请为此节点选择 Agent。",
  "Choose a research model.": "请选择研究模型。",
  "Choose an application.": "请选择应用。",
  "Enter the MCP server URL.": "请输入 MCP 服务器地址。",
  "Write the condition.": "请填写条件。",
  "Classify needs at least two categories.": "分类节点至少需要两个类别。",
  "Output is not connected.": "输出未连接。",
  "Add an End node so the workflow returns a result.": "请添加结束节点，让工作流返回结果。"
});

// Sidebar reorganisation — 2026-10-17: Explore / Build / Workspace, and "Saved" instead of "My".
Object.assign(zh, {
  "Build": "构建",
  "Build an Agent": "构建 Agent",
  "Build a workflow": "构建工作流",
  "Set instructions and choose a model and tools.": "编写指令，选择模型并配置工具。",
  "Workbench": "工作台",
  "Saved": "收藏",
  "Saved models": "收藏的模型",
  "Saved applications": "收藏的应用",
  "Saved workflows": "收藏的工作流",
  "Saved datasets": "收藏的数据集",
  "Add to saved": "收藏",
  "Remove from saved": "取消收藏",
  "In saved": "已收藏"
});

// Goal-driven MOSA request form (science/js/mosaGoals.js, ModelHub ModelDemo).
Object.assign(zh, {
 'Generation goal':'目标',
 'Pick one and the parameters fill in':'选一个，参数会自动填好',
 'Needs a starting molecule':'需起始分子',
 'Starting molecule · SMILES':'起始分子 · SMILES',
 'This goal builds from the parameters alone; no starting molecule is needed.':'这个目标只按参数构建，不需要起始分子。',
 'Clear':'清空',
 'Parameters':'参数',
 'filled from the goal':'项已按目标填好',
 'Adjust parameters':'调整参数',
 'Hide parameter table':'收起参数表',
 'Candidate count':'候选数量',
 'Field':'字段',
 'relative to the starting molecule':'相对起始分子',
 'Remove parameter':'移除参数',
 'Add parameter':'添加参数',
 'Up to 7, each field once':'最多 7 项，字段不可重复',
 'Export request file':'导出请求文件',
 'This page prepares the request only. Export the request file and run it in the desktop app or with hulab run mosa on your own machine.':'此页面只负责准备请求。导出请求文件后，在桌面客户端或用 hulab run mosa 在自己的机器上运行。'
});

// Agent Chat — 2026-11-04.
Object.assign(zh, {
 'Agent Chat':'Agent 对话',
 'Chat':'对话',
 'Conversations':'会话列表',
 'Agents and conversations':'Agent 与对话',
 'New chat':'新对话',
 'Recent chats':'最近对话',
 'Untitled chat':'未命名对话',
 'Delete chat':'删除对话',
 'No chats with this agent yet.':'还没有和这个 Agent 的对话。',
 'Choose another agent':'选择其他 Agent',
 'Chat with an agent':'和 Agent 对话',
 'You have no agents yet. Start from a template, or build your own in Agent Builder.':'你还没有 Agent。可以从模板开始，或在 Agent 构建器里自己搭一个。',
 'Edit agent':'编辑 Agent',
 'Chat settings':'对话设置',
 'Model API keys':'模型 API 密钥',
 'OpenAI API key':'OpenAI API 密钥',
 'Claude API key':'Claude API 密钥',
 'Platform OpenAI':'全站 OpenAI',
 'Manage platform OpenAI':'管理全站 OpenAI',
 'OpenAI is provided by the platform.':'OpenAI 由平台统一提供。',
 'All signed-in users share this OpenAI configuration on the web and in the desktop app.':'网页版和桌面 App 的所有登录用户共用这项 OpenAI 配置。',
 'Claude settings are stored in this app or browser profile.':'Claude 密钥保存在当前 App 或浏览器中。',
 'The key is encrypted on the server.':'密钥在服务器上加密保存。',
 'Last updated':'最后更新',
 'Checking platform OpenAI status…':'正在检查平台 OpenAI 的配置…',
 'Could not check platform OpenAI status.':'暂时无法检查平台 OpenAI 的配置。',
 'An administrator needs to configure OpenAI for this platform.':'平台 OpenAI 尚未配置，请联系管理员。',
 'Could not load the platform OpenAI settings.':'无法读取平台 OpenAI 设置。',
 'Could not save the platform OpenAI settings.':'无法保存平台 OpenAI 设置。',
 'Platform OpenAI settings saved.':'全站 OpenAI 设置已保存。',
 'Enter a valid OpenAI API key.':'请输入有效的 OpenAI API 密钥。',
 'Invalid OpenAI chat request.':'OpenAI 对话请求无效。',
 'OpenAI rejected the platform credentials or model access. Contact an administrator.':'OpenAI 拒绝了平台密钥或模型访问，请联系管理员。',
 'OpenAI could not complete this request.':'OpenAI 未能完成这次请求。',
 'Keys are stored locally in this app or browser profile. Agent Chat currently uses Claude.':'密钥保存在当前 App 或浏览器配置中。Agent 对话目前使用 Claude。',
 'Enter API key':'输入 API 密钥',
 'Enter a replacement key':'输入新密钥以替换',
 'Key configured':'已配置',
 'Key not configured':'未配置',
 'API key saved.':'API 密钥已保存。',
 'API key removed.':'API 密钥已移除。',
 'Could not update the API key in local storage.':'无法更新本地保存的 API 密钥。',
 'Chat options':'对话选项',
 'Tool activity':'工具调用',
 'What can you do, and which tools will you use?':'你能做什么？会用到哪些工具？',
 'Use MOSA to generate one drug-like candidate and show its structure and SMILES.':'用 MOSA 生成 1 个类药候选分子，展示结构图和 SMILES。',
 'Use MOSA to generate three candidates and show their structures side by side.':'用 MOSA 生成 3 个候选分子，并排展示结构图，方便对比。',
 'Briefly introduce MOSA, then generate one candidate and explain the result with its structure.':'先简单介绍 MOSA，再生成 1 个候选分子，结合结构图讲解结果。',
 'Check this molecule and calculate its properties: CC(=O)Oc1ccccc1C(=O)O':'检查这个分子并计算它的性质：CC(=O)Oc1ccccc1C(=O)O',
 'Compare aspirin and salicylic acid by Tanimoto similarity.':'用 Tanimoto 相似度比较阿司匹林和水杨酸。',
 'This agent names a model that is not a Claude model. Chat here runs it with':'这个 Agent 指定的不是 Claude 模型，在这里对话时改用',
 'Stopped':'已停止',
 'Working…':'处理中…',
 'The model declined this request.':'模型拒绝了这个请求。',
 'The reply reached its length limit.':'回复达到了长度上限。',
 'The agent stopped after 10 steps. Send a message to let it continue.':'Agent 已连续执行 10 步后暂停，发一条消息让它继续。',
 'Add your Anthropic API key to start chatting.':'添加你的 Anthropic API key 后即可开始对话。',
 'Add API key':'添加 API key',
 'Give the agent a task…':'给 Agent 布置一个任务…',
 'Message':'消息',
 'Stop':'停止',
 'Send':'发送',
 'Claude runs from this browser with your API key. Chemistry tools run in your browser; research models are not run here.':'Claude 由这个浏览器用你的 API key 调用。化学工具在浏览器中运行；研究模型不会在这里运行。',
 'Open application':'打开应用',
 'Proposed research model run':'建议运行研究模型',
 'Needs you':'需要你操作',
 'Research models run in the HU LAB desktop app or with the hulab CLI, not in this chat.':'研究模型在 HU LAB 桌面 App 或 hulab 命令行中运行，不在这个对话里运行。',
 'Open model page':'打开模型页面',
 'more':'条未显示',
 'Anthropic API key':'Anthropic API key',
 'The key is kept in this browser only and is sent straight to the Anthropic API, not to HU LAB. Anyone who uses this browser profile can use it. Create a key in the Claude Console.':'key 只保存在这个浏览器里，直接发送给 Anthropic API，不经过 HU LAB 服务器。使用这个浏览器配置的人都能用到它。可以在 Claude Console 创建 key。',
 'Remove key':'移除 key',
 'The API key was not accepted. Check it in Chat settings.':'API key 未被接受，请在对话设置中检查。',
 'This API key cannot use this model.':'这个 API key 无权使用该模型。',
 'The model was not found. Check the language model on the agent.':'找不到该模型，请检查 Agent 设置的语言模型。',
 'Rate limit reached. Wait a moment and try again.':'已达到速率限制，请稍后再试。',
 'Could not reach the Anthropic API from this browser.':'这个浏览器无法连接 Anthropic API。',
 'Chat with it':'和它对话',
 'Open Agent Chat, pick the agent and give it a task. It calls Claude with your API key and uses its tools.':'打开 Agent 对话，选中 Agent 并布置任务。它会用你的 API key 调用 Claude，并使用配置的工具。',
 'Chat with this agent in Agent Chat, which calls Claude with your own API key. Research models still run on your own machine.':'在 Agent 对话中与这个 Agent 对话，它会用你自己的 API key 调用 Claude。研究模型仍在你自己的机器上运行。',
});

Object.assign(zh, {'MOSA release code':'MOSA 源码包'});

// Shared interface and dynamic result messages. Technical IDs and saved content
// keep their original values; only their presentation is localized.
Object.assign(zh, {
 'Loading…':'正在加载…',
 'Aromatic and aliphatic atoms are matched as written in the pattern.':'按查询模式中指定的芳香性和脂肪族原子进行匹配。',
 'All conditions met':'满足全部条件',
 'Not all conditions met':'未满足全部条件',
 'Valid structure':'结构有效',
 'Converted':'转换完成',
 'Unknown tool':'未知工具',
 'could not parse':'无法解析',
 'Stopped by the person before this tool ran.':'用户在工具运行前停止了任务。',
 'MOSA is busy. Wait for the current run or download to finish.':'MOSA 正忙，请等待当前运行或下载完成。',
 'Choose a published MOSA preset, an installed adapter and 1–4 candidates.':'请选择已发布的 MOSA 预设、已安装的 adapter 和 1–4 个候选。',
 'The source molecule is too long.':'起始分子文本过长。',
 'The person declined to run MOSA on this Mac. Do not retry unless they ask.':'用户取消了本机 MOSA 运行，请等待用户再次发起。',
 'MOSA is not ready. Complete local setup first.':'MOSA 尚未就绪，请先完成本机运行准备。',
 'MOSA finished without readable candidates.':'MOSA 已结束，但没有可读取的候选分子。',
 'MOSA run stopped.':'MOSA 运行已停止。',
 'Imported agent':'导入的 Agent',
 'Imported workflow':'导入的工作流',
 'Model demo':'模型演示',
 'Prototype metadata; no scientific model executed.':'原型元数据，未执行科学模型。',
});

Object.assign(zh, {
 'Press enter or space to select a node. Press delete to remove it and escape to cancel.':'按回车或空格选中节点，按 Delete 删除，按 Esc 取消。',
 'Press enter or space to select a node. You can then use the arrow keys to move the node around. Press delete to remove it and escape to cancel.':'按回车或空格选中节点，然后使用方向键移动；按 Delete 删除，按 Esc 取消。',
 'Press enter or space to select an edge. You can then press delete to remove it or escape to cancel.':'按回车或空格选中连线，按 Delete 删除，按 Esc 取消。',
 'Moved selected node':'已移动所选节点',
 'New position':'新位置',
 'Mini Map':'缩略图',
 'Handle':'连接点',
 'left':'向左', 'right':'向右', 'up':'向上', 'down':'向下',
});

// Agent Chat steps and suggestions — 2026-11-05.
Object.assign(zh, {
 'Suggested next step':'建议下一步',
 'Runs in the HU LAB desktop app or with the hulab CLI.':'在 HU LAB 桌面 App 或 hulab 命令行中运行。',
 'Tool steps':'执行步骤',
 'Details':'详情',
 'Hide details':'收起详情',
 'Molecule':'分子',
});

Object.assign(zh, {
 'Molecule':'分子',
 'Suggested next step':'建议的下一步',
 'Runs in the HU LAB desktop app or with the hulab CLI.':'在 HU LAB 桌面 App 或 hulab 命令行中运行。',
 'Tool steps':'工具步骤',
});

Object.assign(zh, {
  'The website does not download models to this computer. Get the model in the HU LAB desktop app to run it on your Mac, or deploy it to your Alliance account.':'网页版不会把模型下载到这台电脑。要在 Mac 上运行，请在 HU LAB 桌面 App 中获取；也可以部署到你的 Alliance 账号。',
  'Model names, repositories and input/output come from each paper and its code. Demos preview the interface; run models in the HU LAB desktop app or on your Alliance account.':'模型名称、仓库与输入输出均来自各论文及其代码。Demo 用于体验界面；在 HU LAB 桌面 App 或你的 Alliance 账号上运行模型。',
  'This page prepares the request only. Run it in the HU LAB desktop app or on your Alliance account.':'此页面只负责准备请求。请在 HU LAB 桌面 App 或你的 Alliance 账号上运行。',
});
