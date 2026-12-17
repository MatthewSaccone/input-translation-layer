import React, {useState} from 'react';
import {Button} from './Button';
import {PlatformIcon} from './PlatformIcon';
import {useLocale} from './i18n';
import {useApiKey,writeApiKey} from './apiKeys';
import {ComputeCanadaPanel, computeCanadaJobsRoute, computeCanadaRoute, isComputeCanadaRoute} from './ComputeCanadaPanel';
import {AdminUsers} from './AdminUsers';
import {AdminOpenAI} from './AdminOpenAI';
import {useRepositoryAuth} from './Repository';
import {platformOpenAINotConfigured} from './platformOpenAI';
import './model-settings.css';
import {LocalReviewSummary} from './LocalReviewSummary';
import {OwnerResourceInventory} from './OwnerResourceInventory.jsx';
import {MacAmpConnection} from './MacAmpConnection.js';
import {RlDiffusionConnection} from './RlDiffusionConnection.jsx';
import {PersonalProviderKeys} from './PersonalProviderKeys.jsx';

export function ApiKeyField({provider,label,onSaved}) {
  const {t} = useLocale();
  const reviewOnly = import.meta.env.VITE_LOCAL_REVIEW === 'true';
  const storedKey = useApiKey(provider);
  const configured = Boolean(storedKey);
  const suffix = storedKey.length > 4 ? storedKey.slice(-4) : '';
  const [draft,setDraft] = useState('');
  const [error,setError] = useState(false);
  const [feedback,setFeedback] = useState('');

  function save(value) {
    if (reviewOnly || !writeApiKey(provider,value)) {
      setFeedback('');
      setError(true);
      return;
    }
    setDraft('');
    setError(false);
    setFeedback(value?'API key saved.':'API key removed.');
    onSaved?.();
  }

  return <form className="api-key-form" onSubmit={event=>{
    event.preventDefault();
    if (draft.trim()) save(draft.trim());
  }}>
    <label className="ab-field">
      <span>{t(label)}</span>
      <input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false}
        placeholder={t(configured?'Enter a replacement key':'Enter API key')}
        disabled={reviewOnly} value={draft} onChange={event=>setDraft(event.target.value)}/>
    </label>
    <div className="api-key-actions">
      <Button type="submit" primary disabled={reviewOnly || !draft.trim()}>{t('Save')}</Button>
      {configured&&<Button type="button" onClick={()=>save('')}>{t('Remove key')}</Button>}
      <span className="muted">
        {t(configured?'Key configured':'Key not configured')}
        {configured&&<> · <code>••••{suffix}</code></>}
      </span>
    </div>
    {error&&<p role="alert" className="ac-error">{t('Could not update the API key in local storage.')}</p>}
    <p className="api-key-feedback" role="status">{t(feedback)}</p>
  </form>;
}

export function ModelSettings({embedded = false}) {
  const {t,language} = useLocale();
  const reviewOnly=import.meta.env.VITE_LOCAL_REVIEW==='true';
  const ownerMode=import.meta.env.VITE_HULAB_OWNER==='true';
  if(ownerMode)return <section className={embedded?'model-settings':'page-pad model-settings'} aria-labelledby={embedded?undefined:'model-settings-title'}>
    {!embedded&&<h1 id="model-settings-title">{t('Model API keys')}</h1>}
    <PersonalProviderKeys/>
    <RlDiffusionConnection/>
    <MacAmpConnection/>
    <OwnerResourceInventory/>
  </section>;
  return <section className={embedded?'model-settings':'page-pad model-settings'} aria-labelledby={embedded?undefined:'model-settings-title'}>
    {!embedded&&<h1 id="model-settings-title">{t('Model API keys')}</h1>}
    <p className="muted">{reviewOnly?(language==='zh'?'本地审查预览已禁用提供商密钥。':'Provider keys are disabled in this local review preview.'):t('Claude settings are stored in this app or browser profile.')}</p>
    <PlatformOpenAIAvailability/>
    <ApiKeyField provider="anthropic" label="Claude API key"/>
    {reviewOnly&&(import.meta.env.VITE_HULAB_OWNER==='true'?<OwnerResourceInventory/>:<LocalReviewSummary/>)}
  </section>;
}

export function PlatformOpenAIAvailability() {
  const {t} = useLocale();
  const {user,openAIConfigured} = useRepositoryAuth();
  return <div className="platform-openai-availability">
    <strong>OpenAI</strong>
    <p className="muted">{t(openAIConfigured === undefined?'Checking platform OpenAI status…':
      openAIConfigured === null?'Could not check platform OpenAI status.':
      openAIConfigured?'OpenAI is provided by the platform.':platformOpenAINotConfigured)}</p>
    {user?.role==='admin'&&<a href="#admin/openai">{t('Manage platform OpenAI')}</a>}
  </div>;
}

export function SettingsPage({path, clusterAvailable, signedIn = true}) {
  const {t, language} = useLocale();
  const clusterPage = isComputeCanadaRoute(path);
  const isAdmin = useRepositoryAuth()?.user?.role === 'admin';
  const rolesPage = signedIn && path === 'admin/users';
  const openAIPage = signedIn && isAdmin && path === 'admin/openai';
  let settings = openAIPage ? <AdminOpenAI/> : rolesPage ? <AdminUsers/> : <ModelSettings/>;
  if (clusterPage) {
    settings = clusterAvailable
      ? <ComputeCanadaPanel language={language} tab={path===computeCanadaJobsRoute?'jobs':'account'}/>
      : <section className="model-settings" aria-labelledby="desktop-cluster-title">
        <h1 id="desktop-cluster-title">Compute Canada</h1>
        <p className="muted">{language==='zh'
          ? '请打开 HU LAB 桌面应用连接 Compute Canada、部署模型或查看作业。'
          : 'Open the HU LAB desktop app to connect to Compute Canada, deploy models, or view jobs.'}</p>
      </section>;
  }
  return <div className="settings-page">
    <nav className="settings-nav" aria-label={t('Settings')}>
      <p>{t('Settings')}</p>
      {signedIn
        ? <a href="#settings" aria-current={!clusterPage&&!rolesPage&&!openAIPage?'page':undefined}><PlatformIcon name="ShieldLock" size={18}/>{t('Model API keys')}</a>
        : <a href="#home"><PlatformIcon name="ChevronLeft" size={18}/>{t('Home')}</a>}
      <a href={`#${computeCanadaRoute}`} aria-current={clusterPage?'page':undefined}><PlatformIcon name="Server" size={18}/>Compute Canada</a>
      {signedIn&&isAdmin&&<a href="#admin/users" aria-current={rolesPage?'page':undefined}><PlatformIcon name="UserCheck" size={18}/>{language==='zh'?'用户角色':'User roles'}</a>}
      {signedIn&&isAdmin&&<a href="#admin/openai" aria-current={openAIPage?'page':undefined}><PlatformIcon name="Plug" size={18}/>{t('Platform OpenAI')}</a>}
    </nav>
    <div className="settings-content">{settings}</div>
  </div>;
}
