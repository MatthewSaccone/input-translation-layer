// Model IDs verified against the official catalogs on 2026-11-05.
// https://developers.openai.com/api/docs/models
// https://platform.claude.com/docs/en/models/overview
export const LANGUAGE_MODEL_GROUPS = [
  {provider:'anthropic',label:'Claude',models:[
    {id:'claude-opus-5-5',name:'Claude Opus 5.5'},
    {id:'claude-sonnet-5-5',name:'Claude Sonnet 5.5'},
    {id:'claude-haiku-5-5',name:'Claude Haiku 5.5'},
    {id:'claude-fable-5-1',name:'Claude Fable 5.1'},
  ]},
  {provider:'openai',label:'OpenAI',models:[
    {id:'gpt-6.1-sol',name:'GPT-6.1 Sol'},
    {id:'gpt-6.1-terra',name:'GPT-6.1 Terra'},
    {id:'gpt-6-astra',name:'GPT-6 Astra'},
    {id:'gpt-6-luna',name:'GPT-6 Luna'},
  ]},
];

export function configuredModelGroups(configured) {
  return LANGUAGE_MODEL_GROUPS.filter(group=>configured[group.provider]);
}

export function modelProvider(id) {
  if(id?.startsWith('claude-'))return 'anthropic';
  if(id?.startsWith('gpt-'))return 'openai';
  return null;
}
