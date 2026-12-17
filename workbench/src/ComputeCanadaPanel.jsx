import React, {useEffect, useRef, useState} from 'react';
import {PlatformDialog} from './PlatformDialog';
import './compute-canada.css';

import {desktopPreview} from './desktopPreview';
import {clusterRequest as request, nativeCluster} from './clusterRequest.js';
import {OWNER_STATUS_EVENT} from './ownerMacAmp.js';
export {clusterRequest,nativeCluster} from './clusterRequest.js';
export {desktopPreview};
export const computeCanadaRoute = 'settings/compute-canada';
export const computeCanadaJobsRoute = `${computeCanadaRoute}/jobs`;
export const isComputeCanadaRoute = path => path === computeCanadaRoute || path === computeCanadaJobsRoute;
const labels = {
  username: ['Username', '用户名'],
  customHost: ['Login host', '登录主机'], root: ['Deployment folder', '部署目录'],
  modules: ['Modules', '加载模块'], keyPath: ['SSH key file', 'SSH 密钥文件'],
};
const placeholders = {username: 'e.g. jsmith', customHost: 'login.cluster.example', keyPath: '~/.ssh/id_ed25519'};

function PromptForm({prompt, disabled, onSubmit, onCancel, copy}) {
  const [answers, setAnswers] = useState(()=>prompt.questions.map(()=>''));
  return <form className="cc-card" onSubmit={event=>{event.preventDefault(); onSubmit(answers);}} aria-labelledby="cc-prompt-title">
    <h2 id="cc-prompt-title">{prompt.title}</h2>
    {prompt.instructions&&<p>{prompt.instructions}</p>}
    {prompt.questions.map((question, index)=><div className="cc-field" key={index}>
      <label htmlFor={`cc-prompt-${index}`}>{question.text}</label>
      <input id={`cc-prompt-${index}`} type={question.echo ? 'text' : 'password'} value={answers[index]} autoFocus={index===0} disabled={disabled}
        autoComplete="off" spellCheck={false} onChange={event=>setAnswers(current=>current.map((value, i)=>i===index ? event.target.value : value))}/>
    </div>)}
    <div className="cc-actions">
      <button type="submit" className="cc-primary" disabled={disabled}>{copy('Continue', '继续')}</button>
      <button type="button" disabled={disabled} onClick={onCancel}>{copy('Cancel', '取消')}</button>
    </div>
    <p className="cc-path-help">{copy('Answers go straight to the SSH login and are never saved. Approve the Duo push on your phone if asked.', '回答会直接用于 SSH 登录，不会保存。如需 Duo 推送，请在手机上确认。')}</p>
  </form>;
}

export function ComputeCanadaPanel({language, tab}) {
  const en = language !== 'zh';
  const copy = (english, chinese)=>en ? english : chinese;
  const [data, setData] = useState(null);
  const [changes, setChanges] = useState({});
  const [unavailable, setUnavailable] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [cancelJob, setCancelJob] = useState(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [deleteModel, setDeleteModel] = useState(null);
  const requestVersion = useRef(0);
  const running = useRef(false);
  const lastStatusSignature = useRef('');
  const online = data !== null && !unavailable;

  function notifyOwnerStatus(next) {
    const dep = next?.deployments?.find(item => item.id === 'rl-diffusion');
    const signature = `${next?.connection || ''}|${next?.settings?.allocation || ''}|${dep?.deployed === true}`;
    if (signature !== lastStatusSignature.current) {
      lastStatusSignature.current = signature;
      try { globalThis.dispatchEvent?.(new Event(OWNER_STATUS_EVENT)); } catch { /* ignore */ }
    }
  }

  useEffect(()=>{
    let disposed = false;
    let polling = false;
    async function read() {
      if (polling || running.current) return;
      polling = true;
      const version = requestVersion.current;
      try {
        const next = await request({action:'state', language});
        if (!disposed && version === requestVersion.current) {
          setData(next); setUnavailable('');
          notifyOwnerStatus(next);
        }
      } catch (failure) {
        if (!disposed && version === requestVersion.current) setUnavailable(failure?.status === 401 ? 'unpaired' : 'offline');
      } finally { polling = false; }
    }
    read();
    const timer = setInterval(read, 1500);
    return ()=>{ disposed = true; clearInterval(timer); };
  }, [language]);

  useEffect(()=>{
    if (!online || tab !== 'jobs') return;
    const refresh = ()=>{ if (!running.current) request({action:'refresh', language}).catch(()=>{}); };
    refresh();
    const timer = setInterval(refresh, 60_000);
    return ()=>clearInterval(timer);
  }, [online, tab, language]);

  async function act(action, {jobId, modelId, deployment, answers, save = false} = {}) {
    if (running.current) return;
    running.current = true;
    requestVersion.current += 1;
    setPending(true); setError('');
    try {
      const body = {action, language};
      if (jobId) body.jobId = jobId;
      if (save) {
        body.changes = changes.root === defaultRoot ? {...changes, root: ''} : changes;
      }
      if (answers) body.answers = answers;
      if (modelId) body.modelId = modelId;
      if (deployment) {
        body.destination = deployment.destination;
        body.modelFolder = deployment.folder;
      }
      const next = await request(body);
      setData(next);
      notifyOwnerStatus(next);
      if (save) setChanges({});
    } catch (failure) { setError(String(failure?.message ?? failure)); }
    finally { running.current = false; setPending(false); }
  }

  const settings = {...data?.settings, ...changes};
  const dirty = Object.keys(changes).length > 0;
  const connecting = data?.connection === 'connecting';
  const connected = data?.connection === 'connected';
  const blocked = !online || pending || !!data?.busy || connecting;
  const cluster = data?.clusters.find(cluster=>cluster.id === settings.clusterID);
  const host = settings.clusterID === 'other' ? settings.customHost.trim() : cluster?.host;
  const validUsername = /^[a-z_][a-z0-9_.-]{0,31}$/.test(settings.username ?? '');
  const clusterHost = host?.toLowerCase();
  const alliance = clusterHost?.endsWith('.alliancecan.ca');
  const defaultRoot = clusterHost === 'rorqual.alliancecan.ca' ? 'links/scratch/hulab'
    : alliance ? `/scratch/${validUsername ? settings.username : '<username>'}/hulab`
      : 'hulab';
  const ready = validUsername && !!host && /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(host);
  const sameAccount = data && settings.username === data.settings.username && settings.clusterID === data.settings.clusterID
    && (settings.clusterID !== 'other' || settings.customHost.trim() === data.settings.customHost.trim());
  const allocationChoices = sameAccount ? (data.allocationChoices ?? (settings.allocation ? [settings.allocation] : [])) : [];
  const allocationsLoading = Boolean(sameAccount && data.allocationsLoading);
  const allocationPlaceholder = allocationsLoading ? copy('Loading allocations…', '正在加载 Allocation…')
    : allocationChoices.length ? copy('Choose allocation', '选择 Allocation')
    : sameAccount && data.allocationsLoaded ? copy('No allocations available', '没有可用的 Allocation')
    : copy('Connect to load allocations', '连接后加载 Allocation');
  const jobs = data?.jobs ?? [];
  const activeJobs = jobs.filter(job=>!job.finished).length;
  const status = connecting ? copy('Waiting for your password and Duo approval…', '正在等待密码和 Duo 确认…')
    : data?.connection === 'failed' ? `${copy('Could not connect', '连接失败')} · ${data.failure}`
    : `${connected ? copy('Connected', '已连接') : copy('Not connected', '未连接')} · ${data?.destination || copy('no account set', '还没有设置账号')}`;
  const deploymentStatus = item => {
    if (data.deletingDeployment === item.id) return copy('Deleting files', '正在删除文件');
    if (data.deployProgress?.model === item.id) return copy('Deploying', '部署中');
    if (item.deployed) return copy('Deployed', '已部署');
    if (!connected || !data.deploymentsLoaded) return copy('Unknown', '未知');
    return item.present ? copy('Incomplete files', '有残留文件') : copy('Not deployed', '未部署');
  };
  const change = (key, value)=>setChanges(current=>({...current, [key]:value}));
  const field = key=>{
    const value = settings[key] ?? '';
    return <div className="cc-field" key={key}>
      <label htmlFor={`cc-input-${key}`}>{copy(...labels[key])}</label>
      <input id={`cc-input-${key}`} value={value} placeholder={key === 'root' ? defaultRoot : placeholders[key]} disabled={blocked} autoComplete="off" spellCheck={false}
        onChange={event=>change(key,event.target.value)}/>
    </div>;
  };
  const connection = <div className="cc-actions">
    <p className="cc-connection" role="status"><span data-state={data?.connection}/>{status}</p>
    {connecting ? <button disabled={!online||pending} onClick={()=>act('cancelConnect')}>{copy('Cancel', '取消')}</button>
      : connected ? <button disabled={blocked} onClick={()=>act('disconnect')}>{copy('Disconnect', '断开')}</button>
        : <button className="cc-primary" disabled={blocked||!ready} onClick={()=>act('connect',{save:true})}>{copy('Connect', '连接')}</button>}
  </div>;

  return <section className="cc-panel" aria-labelledby="cc-title">
    <header className="cc-header">
      <div><h1 id="cc-title">Compute Canada</h1>
        <p>{copy('Deploy each model once to a fixed folder in your own Alliance account, then run jobs from there on cluster GPUs. Results come back to this computer.', '每个模型只需部署一次，放在你自己 Alliance 账号下的固定目录里，之后作业都从这个目录在集群 GPU 上运行，结果拉回到这台电脑。')}</p>
      </div>
      {dirty&&<button className="cc-primary" disabled={blocked} onClick={()=>act('save',{save:true})}>{copy('Save settings', '保存设置')}</button>}
    </header>
    <nav className="cc-tabs" aria-label={copy('Compute Canada sections', 'Compute Canada 面板')}>
      <a href={`#${computeCanadaRoute}`} aria-current={tab==='account'?'page':undefined}>{copy('Account', '账号与连接')}</a>
      <a href={`#${computeCanadaJobsRoute}`} aria-current={tab==='jobs'?'page':undefined}>{copy('Jobs', '作业')}{activeJobs ? ` · ${activeJobs}` : ''}</a>
    </nav>
    <div className="cc-body">
      {unavailable==='offline'&&<p role="status" className="cc-notice">{nativeCluster ? copy('Open the updated HU LAB macOS app to load its cluster settings and jobs. This panel reconnects automatically.', '打开更新后的 HU LAB macOS 客户端即可读取集群设置和作业，面板会自动重新连接。') : copy('The cluster service is not reachable. Make sure the HU LAB workbench is running and you are signed in; this panel reconnects automatically.', '无法连接集群服务。请确认 HU LAB 工作台正在运行且已登录，面板会自动重新连接。')}</p>}
      {unavailable==='unpaired'&&<p role="status" className="cc-notice">{copy('Sign in again to manage Compute Canada.', '请重新登录后再管理 Compute Canada。')}</p>}
      {!data&&!unavailable&&<p role="status">{copy('Loading cluster settings…', '正在载入集群设置…')}</p>}
      {data?.prompt&&<PromptForm key={data.prompt.id} prompt={data.prompt} disabled={pending} copy={copy}
        onSubmit={answers=>act('answer',{answers})} onCancel={()=>act('cancelConnect')}/>}
      {data&&tab==='account'&&<>
        <section className="cc-card" aria-labelledby="cc-account-title">
          <h2 id="cc-account-title">{copy('Alliance account', 'Alliance 账号')}</h2>
          <div className="cc-fields cc-account-fields">
            {field('username')}
            <label className="cc-field"><span>{copy('Cluster', '集群')}</span>
              <select value={settings.clusterID} disabled={blocked} onChange={event=>change('clusterID',event.target.value)}>
                {data.clusters.map(({id,gpu})=><option value={id} key={id}>{id} · {gpu.toUpperCase()}</option>)}
                <option value="other">{copy('Other host', '其他主机')}</option>
              </select>
            </label>
            <div className="cc-field">
              <label htmlFor="cc-allocation">Allocation</label>
              <select id="cc-allocation" disabled={blocked||!allocationChoices.length}
                value={allocationChoices.includes(settings.allocation)?settings.allocation:''}
                onChange={event=>change('allocation',event.target.value)}>
                <option value="" disabled>{allocationPlaceholder}</option>
                {allocationChoices.map(id=><option value={id} key={id}>{id}</option>)}
              </select>
              {sameAccount&&ready&&<button type="button" className="cc-text cc-allocation-refresh" disabled={blocked||allocationsLoading}
                onClick={()=>act('refreshAllocations')}>{copy('Refresh allocations','刷新 Allocation')}</button>}
            </div>
          </div>
          {sameAccount&&data.allocationError&&<p role="status" className="cc-notice">{data.allocationError}</p>}
          {settings.clusterID==='other'&&field('customHost')}
          {!nativeCluster&&field('keyPath')}
          <p>{nativeCluster ? copy('macOS prompts for your password or SSH key and Duo approval. The app reuses the connection for uploads, submissions and status checks.', '密码或 SSH 密钥以及 Duo 验证通过 macOS 完成。上传、提交和状态检查会复用这条连接。') : copy('You sign in with your SSH key (passphrase if it has one) and Duo approval, right here. The connection is kept for the whole app session and reused for submissions and status checks.', '在此处使用 SSH 密钥（如有口令）和 Duo 验证登录。连接在整个应用会话中保持，并用于提交和状态检查。')}</p>
          {connection}
          {nativeCluster&&!connected&&!connecting&&<button className="cc-text" disabled={blocked||!ready} onClick={()=>act('terminal',{save:true})}>{copy('Connect in Terminal instead', '改用终端连接')}</button>}
        </section>
        <section className="cc-card" aria-labelledby="cc-deploy-title">
          <h2 id="cc-deploy-title">{copy('Model deployments', '模型部署')}</h2>
          <div className="cc-fields">{field('root')}{field('modules')}</div>
          <p className="cc-path-help">
            {copy('Saved deployment folder', '当前部署目录')} <code>{data.displayRoot ?? `~/${data.root}`}</code>{copy('. ', '。')}
            {copy('Models and their Python environments go in models/. Job inputs and results go in jobs/. ', '模型和独立 Python 环境放在 models/，作业输入和结果放在 jobs/。')}
            {alliance && copy('Leave Deployment folder blank to use your personal scratch.', '部署目录留空时使用个人 scratch。')}
          </p>
          {data.deployments.map(item=><div className="cc-job-header cc-deploy-row" key={item.id}>
            <div>
              <h3>{item.name} <span className="cc-status">{deploymentStatus(item)}</span></h3>
              <p className="cc-job-detail"><code>{item.folder}</code>{item.deployed&&item.deployedAt&&` · ${new Date(item.deployedAt).toLocaleDateString(language)}`}
                {item.deployed&&item.source&&` · ${item.source==='server' ? copy('from the lab server','来自实验室服务器') : nativeCluster ? copy('uploaded from a Mac','从 Mac 上传') : copy('uploaded from this computer','从本机上传')}`}</p>
              {item.detail&&<p className="cc-job-detail">{item.detail}</p>}
              {item.localProblem&&<p className="cc-job-detail">{item.localProblem}</p>}
            </div>
            <div className="cc-actions">
              <button className={item.deployed ? undefined : 'cc-primary'} disabled={blocked||dirty||!connected||!!item.localProblem}
                onClick={()=>act('deploy',{modelId:item.id})}>{item.deployed ? copy('Update deployment', '重新部署')
                  : item.present ? copy('Resume deployment', '继续部署') : copy('Deploy', '部署')}</button>
              {item.present&&<button disabled={blocked||dirty||!connected}
                onClick={()=>setDeleteModel({...item,destination:data.destination})}>{item.deployed
                  ? copy('Delete deployment', '删除部署') : copy('Clean up files', '清理残留')}</button>}
            </div>
          </div>)}
          <div className="cc-actions">
            <button disabled={blocked||!connected} onClick={()=>act('refreshDeployments')}>{copy('Check deployments', '刷新部署状态')}</button>
          </div>
        </section>
      </>}
      {data&&tab==='jobs'&&<>
        <section className="cc-card">
          {connection}
          <div className="cc-actions">
            {!nativeCluster&&!confirmSubmit&&<button className="cc-primary" disabled={blocked||dirty||!connected||!settings.allocation}
              onClick={()=>setConfirmSubmit(true)}>{copy('Submit H100 diagnostic', '提交 H100 诊断作业')}</button>}
            {!nativeCluster&&confirmSubmit&&<><button className="cc-primary" disabled={blocked||dirty||!connected||!settings.allocation}
              onClick={()=>{setConfirmSubmit(false); act('submit');}}>{copy(`Confirm: 5 min on one H100 (${settings.allocation})`, `确认：一块 H100，5 分钟（${settings.allocation}）`)}</button>
              <button onClick={()=>setConfirmSubmit(false)}>{copy('Keep as is', '不提交')}</button></>}
            {connected&&!settings.allocation&&<small>{copy('Choose and save an allocation on the Account tab first.', '请先在“账号与连接”中选择并保存 Allocation。')}</small>}
          </div>
          <div className="cc-actions"><button disabled={blocked||!ready} onClick={()=>act('refresh')}>{copy('Refresh', '刷新状态')}</button>
            {data.lastRefresh&&<small>{copy('Updated', '更新于')} {new Date(data.lastRefresh).toLocaleTimeString(language,{hour:'2-digit',minute:'2-digit'})}</small>}
          </div>
        </section>
        {!jobs.length&&<p className="cc-empty">{copy('No jobs yet. Connect, choose an allocation, and run RL-Diffusion from Agent Chat or submit an H100 diagnostic.', '还没有作业。请先连接、选择 Allocation，然后在 Agent Chat 中运行 RL-Diffusion 或提交 H100 诊断作业。')}</p>}
        {jobs.map(job=><article className="cc-card" key={job.id}>
          <div className="cc-job-header"><h2>{job.summary}</h2><span className="cc-status">{job.label}</span></div>
          <p className="cc-job-detail">#{job.slurmID} · {job.user}@{job.cluster} · {job.gpu} · {job.timeLimit}
            {job.elapsed&&` · ${job.elapsed}`}{job.reason&&` · ${job.reason}`}
            {job.hasResult&&` · ${job.candidates} ${copy('candidates','个候选')}`}</p>
          {job.deploymentRevision&&<p className="cc-job-detail" title={job.deploymentPath}>
            {copy('Deployment version', '部署版本')} <code title={job.deploymentRevision}>{job.deploymentRevision.slice(0, 12)}</code>
          </p>}
          <div className="cc-actions">
            <button disabled={blocked||!connected||!job.currentAccount} onClick={()=>act('log',{jobId:job.id})}>{copy('Log', '日志')}</button>
            {!job.finished&&cancelJob!==job.id&&<button disabled={blocked||!connected||!job.currentAccount}
              onClick={()=>setCancelJob(job.id)}>{copy('Cancel job','取消作业')}</button>}
            {!job.finished&&cancelJob===job.id&&<>
              <button disabled={blocked||!connected||!job.currentAccount} onClick={()=>{setCancelJob(null);act('cancelJob',{jobId:job.id});}}>{copy(`Confirm cancel #${job.slurmID}`,`确认取消 #${job.slurmID}`)}</button>
              <button onClick={()=>setCancelJob(null)}>{copy('Keep job','保留作业')}</button>
            </>}
            {job.state==='COMPLETED'&&!job.hasResult&&<button disabled={blocked||!connected||!job.currentAccount} onClick={()=>act('fetch',{jobId:job.id})}>{copy('Download results','拉回结果')}</button>}
            {job.hasResult&&<><button disabled={blocked} onClick={()=>act('openResult',{jobId:job.id})}>{copy('Open results','查看结果')}</button>
              <button disabled={blocked} onClick={()=>act('showInFinder',{jobId:job.id})}>{copy('Show in Finder','在 Finder 中显示')}</button></>}
            {job.finished&&<button disabled={blocked} onClick={()=>act('forget',{jobId:job.id})}>{copy('Remove from list','从列表移除')}</button>}
          </div>
        </article>)}
      </>}
      {data?.busy&&<div className="cc-actions"><p role="status">{data.busy}</p>
        {data.canStopDeployment&&<button disabled={!online||pending} onClick={()=>act('stop')}>{copy('Stop','停止')}</button>}
      </div>}
      {(error||data?.message)&&<p className="cc-notice" role="status">{error||data.message}</p>}
      {data?.log&&<pre className="cc-log" tabIndex={0}>{data.log}</pre>}
    </div>
    {deleteModel&&<PlatformDialog
      title={deleteModel.deployed ? copy(`Delete the ${deleteModel.name} deployment?`,`删除 ${deleteModel.name} 的部署？`)
        : copy(`Clean up incomplete ${deleteModel.name} files?`,`清理 ${deleteModel.name} 的残留文件？`)}
      description={copy('This permanently deletes the model files in this directory, including any Python environment. Job files and results are stored separately.',
        '此操作会永久删除该目录中的模型文件及其中的 Python 环境。作业文件和结果保存在独立目录。')}
      onClose={()=>setDeleteModel(null)}
      actions={<>
        <button className="button" data-dialog-focus onClick={()=>setDeleteModel(null)}>{copy('Cancel', '取消')}</button>
        <button className="button platform-dialog-danger" disabled={blocked||dirty||!connected||data?.destination!==deleteModel.destination}
          onClick={()=>{
            setDeleteModel(null);
            act('deleteDeployment',{modelId:deleteModel.id,deployment:deleteModel});
          }}>{copy('Delete directory', '删除目录')}</button>
      </>}>
      <p className="cc-path-preview"><code>{deleteModel.destination}:{deleteModel.folder}</code></p>
    </PlatformDialog>}
  </section>;
}
