import React, {useEffect,useState} from 'react';
import {Button} from './Button';
import {useLocale} from './i18n';
import {platformOpenAIChanged,platformOpenAISettingsURL} from './platformOpenAI';

async function requestSettings(options) {
  const response = await fetch(platformOpenAISettingsURL, {credentials:'same-origin', ...options});
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data) throw new Error(data?.error || (options.method==='PUT'
    ? 'Could not save the platform OpenAI settings.' : 'Could not load the platform OpenAI settings.'));
  return data;
}

export function AdminOpenAI() {
  const {t,language} = useLocale();
  const [status,setStatus] = useState(null);
  const [loading,setLoading] = useState(true);
  const [draft,setDraft] = useState('');
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [saved,setSaved] = useState(false);

  useEffect(()=>{
    const controller = new AbortController();
    requestSettings({signal:controller.signal})
      .then(setStatus)
      .catch(err=>{if (!controller.signal.aborted) setError(err.message);})
      .finally(()=>{if (!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  },[]);

  async function save(event) {
    event.preventDefault();
    const apiKey = draft.trim();
    if (!apiKey || saving || loading) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const updated = await requestSettings({method:'PUT', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({apiKey})});
      setStatus(updated);
      setDraft('');
      setSaved(true);
      window.dispatchEvent(new Event(platformOpenAIChanged));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="model-settings" aria-labelledby="admin-openai-title">
    <h1 id="admin-openai-title">{t('Platform OpenAI')}</h1>
    <p className="muted">{t('All signed-in users share this OpenAI configuration on the web and in the desktop app.')}</p>
    <div className="platform-openai-panel">
      <dl className="platform-openai-status">
        <div><dt>{t('Status')}</dt><dd>{loading?t('Loading…'):status
          ?<span className={`platform-openai-state${status.configured?' is-configured':''}`}>{t(status.configured?'Key configured':'Key not configured')}</span>
          :t('Unavailable')}</dd></div>
        {status?.updatedAt&&<div><dt>{t('Last updated')}</dt><dd><time dateTime={status.updatedAt}>{new Date(status.updatedAt).toLocaleString(language==='zh'?'zh-CN':'en-CA')}</time></dd></div>}
      </dl>
      <form className="api-key-form" onSubmit={save}>
        <label className="ab-field">
          <span>{t('OpenAI API key')}</span>
          <input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={511}
            placeholder={t(status?.configured?'Enter a replacement key':'Enter API key')}
            disabled={loading||saving} value={draft} onChange={event=>{setDraft(event.target.value);setSaved(false);}}/>
        </label>
        <div className="api-key-actions">
          <Button type="submit" primary disabled={loading||saving||!draft.trim()}>{t(saving?'Saving…':'Save')}</Button>
          <span className="muted">{t('The key is encrypted on the server.')}</span>
        </div>
        {error&&<p role="alert" className="ac-error">{t(error)}</p>}
        {saved&&<p className="api-key-feedback" role="status">{t('Platform OpenAI settings saved.')}</p>}
      </form>
    </div>
  </section>;
}
