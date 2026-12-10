import {indexedDBBackend} from './datasetStore.js';

const store = indexedDBBackend('hulab-chat-uploads');
const images = {png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', gif:'image/gif'};
const textExtensions = ['txt','md','csv','tsv','json','xml','log','smi','smiles'];
export const CHAT_UPLOAD_LIMIT = 1024 * 1024;
export const CHAT_IMAGE_ACCEPT = Object.values(images).join(',');
export const CHAT_FILE_ACCEPT = ['.pdf', ...textExtensions.map(extension=>'.'+extension)].join(',');

export const uploadBytes = uploads => uploads.reduce((total, item)=>total+item.size,0);

export async function prepareChatUpload(file, type) {
  const extension = file.name.split('.').at(-1).toLowerCase();
  const image = Object.hasOwn(images,extension) && images[extension];
  const kind = type==='image' ? (image && 'image') : extension==='pdf' ? 'pdf' : textExtensions.includes(extension) && 'text';
  if (!kind) throw new Error(type==='image'?'Choose a PNG, JPEG, WebP or GIF image.':'Choose a PDF or a UTF-8 text file such as TXT, CSV, or JSON.');
  if (!file.size) throw new Error('This file is empty.');
  if (file.size>CHAT_UPLOAD_LIMIT) throw new Error('Files and images in a conversation can total up to 1 MB.');
  if (kind==='text') await readText(file);
  if (kind==='pdf' && await file.slice(0,5).text()!=='%PDF-') throw new Error('This file is not a valid PDF.');
  const mime = kind==='image'?image:kind==='pdf'?'application/pdf':'text/plain';
  return {meta:{id:crypto.randomUUID(),name:file.name,kind,mime,size:file.size},blob:file.slice(0,file.size,mime)};
}

async function readText(blob) {
  try {
    const text = new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer());
    if (!text.includes('\u0000')) return text;
  } catch { /* A text attachment needs to be valid UTF-8. */ }
  throw new Error('This text file must use UTF-8 encoding.');
}

export async function saveChatUploads(uploads, backend = store) {
  const results = await Promise.allSettled(uploads.map(async ({meta,blob})=>backend.put({meta,content:{id:meta.id,blob}})));
  if (results.some(result=>result.status==='rejected')) {
    await removeChatUploads(uploads.map(({meta})=>meta),backend);
    throw new Error('Could not save the attachments in this browser.');
  }
  return uploads.map(({meta})=>meta);
}

export function removeChatUploads(uploads, backend = store) {
  return Promise.allSettled(uploads.map(async item=>backend.remove(item.id)));
}

async function readBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let start=0;start<bytes.length;start+=8192) binary += String.fromCharCode(...bytes.subarray(start,start+8192));
  return btoa(binary);
}

// The request carries the contents. The saved transcript carries only file metadata.
export function hydrateChatUploads(history, backend = store) {
  return Promise.all(history.map(async message=>{
    if (!message.uploads?.length) return message;
    const uploads = await Promise.all(message.uploads.map(async item=>{
      const record = await backend.get(item.id);
      const blob = record?.content.blob;
      if (!blob) throw new Error(`Attachment unavailable: ${item.name}`);
      return {...item,data:await (item.kind==='text'?readText(blob):readBase64(blob))};
    }));
    return {...message,uploads};
  }));
}

export function anthropicMessage({role,content,uploads}) {
  if (!uploads?.length) return {role,content};
  const blocks = uploads.map(({kind,mime,name,data})=>{
    if (kind==='image') return {type:'image',source:{type:'base64',media_type:mime,data}};
    return {type:'document',title:name,source:{type:kind==='pdf'?'base64':'text',media_type:mime,data}};
  });
  return {role,content:[...(content?[{type:'text',text:content}]:[]),...blocks]};
}
