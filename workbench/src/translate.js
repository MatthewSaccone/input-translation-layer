import {zh} from './translations.js';
const patterns = [
  [/^(.+) selected\. This image previews the future 3D renderer\.$/, (m,t)=>`已选择${t(m[1])}。此图用于预览未来的三维渲染器。`],
  [/^(.+) added as the design seed\.$/, m=>`已将 ${m[1]} 添加为设计种子。`],
  [/^Import preview prepared for (.+)\. File contents were not uploaded\.$/,m=>`已为 ${m[1]} 准备导入预览，未上传文件内容。`],
  [/^Registration draft created for (.+)\.$/,m=>`已为 ${m[1]} 创建注册草稿。`],
  [/^Selected (.+)\. MOSA input validation is not integrated\.$/,m=>`已选择 ${m[1]}。MOSA 输入验证尚未集成。`],
  [/^(Select|Inspect) (.+)$/,m=>`${m[1]==='Select'?'选择':'查看'} ${m[2]}`],
  [/^(.+) progress$/,m=>`${m[1]} 进度`],
  [/^(.+) weight$/, (m,t)=>`${t(m[1])}权重`],
  [/^Scaffold ([A-Z])$/,m=>`骨架 ${m[1]}`],
  [/^Oct (\d+), 2026(.*)$/,m=>`2026年10月${m[1]}日${m[2]}`],
  [/^(\d+) min$/,m=>`${m[1]} 分钟`],
];

export function translate(value, language = 'en') {
  if (Array.isArray(value)) return value.map(item=>translate(item,language));
  if (value && typeof value === 'object' && (typeof value.en === 'string' || typeof value.zh === 'string')) return value[language] ?? value.en ?? value.zh;
  if (typeof value !== 'string' || language !== 'zh') return value;
  const key=value.trim();
  let result=zh[key];
  if(result===undefined){
    for(const [pattern,format] of patterns){const match=key.match(pattern);if(match){result=format(match,v=>translate(v,language));break;}}
  }
  // Compound modality labels are presentation strings, never select values.
  if(result===undefined&&key.includes(', ')&&key.split(', ').every(x=>zh[x]||x==='SMILES'))result=key.split(', ').map(x=>zh[x]||x).join('、');
  if(result===undefined)return value;
  return value.slice(0,value.indexOf(key))+result+value.slice(value.indexOf(key)+key.length);
}

patterns.push([/^The “(.+)” branch is not connected\.$/, (m,t)=>`“${t(m[1])}”分支未连接。`]);
patterns.push(
  [/^(\d+) \/ (\d+) molecules calculated$/,m=>`已计算 ${m[1]} / ${m[2]} 个分子`],
  [/^(\d+) \/ (\d+) molecules match$/,m=>`${m[1]} / ${m[2]} 个分子匹配`],
  [/^(\d+) unique of (\d+)$/,m=>`${m[2]} 个分子中有 ${m[1]} 个唯一结构`],
  [/^(?:Failed|Tool failed|MOSA failed): (.*)$/s,(m,t)=>`失败：${t(m[1])}`],
  [/^Unknown node type: (.+)$/,(m,t)=>`未知节点类型：${t(m[1])}`],
);
