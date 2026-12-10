// Chat can reference imported tables, verified built-in packages and legacy source bookmarks.
import {datasets} from '../science/js/datasetCatalog.js';
import {builtinId,builtinName,builtinPackage,loadBuiltinRecord} from './builtinDatasets.js';
import {clusterRequest,nativeCluster} from './clusterRequest.js';
import {desktopPreview} from './desktopPreview.js';
import {datasetStore} from './datasetStore.js';
import {readAcquired} from './resourceInventory.js';

export function acquiredDatasetSources(acquired, installed=[]) {
  const ids = new Set(acquired.filter(item => item.kind === 'dataset').map(item => item.id));
  const copies = new Set(installed.filter(meta=>meta.origin==='builtin').map(meta=>meta.source.packageId));
  return datasets.filter(dataset => ids.has(dataset.id) && !copies.has(dataset.id)).map(dataset => ({
    id: 'catalog:' + dataset.id, kind: 'catalog', name: dataset.name,
    description: dataset.description, url: dataset.url,
  }));
}

export async function serverDatasetMetas(zh=true) {
  if (!nativeCluster && !desktopPreview) return [];
  try {
    const {datasets:ids}=await clusterRequest({action:'serverDatasets'});
    return ids.flatMap(id=>{
      const pkg=builtinPackage(id);
      return pkg ? [{id:builtinId(id),name:builtinName(pkg,zh),storage:'server',origin:'builtin',kind:'measurements',
        rowCount:pkg.rows,mapping:{structure:pkg.structure},source:{packageId:id,sha256:pkg.sha256}}] : [];
    });
  } catch { return []; }
}

export function mergeAvailable(local,remote) {
  const localIDs=new Set(local.map(meta=>meta.id));
  return [...local,...remote.filter(meta=>!localIDs.has(meta.id))];
}

export const chatDatasetStore = {
  async list() {
    const [local,remote]=await Promise.all([datasetStore.list(),serverDatasetMetas()]);
    return mergeAvailable(local,remote);
  },
  async load(id) {
    if (!id.startsWith('catalog:')) {
      const record=await datasetStore.load(id);
      return record || (id.startsWith('builtin:') && builtinPackage(id.slice(8)) ? loadBuiltinRecord(id.slice(8)) : null);
    }
    const installed=await datasetStore.load('builtin:'+id.slice('catalog:'.length));
    if(installed)return installed;
    const meta = acquiredDatasetSources(readAcquired()).find(source => source.id === id);
    return meta ? {meta} : null;
  },
  save: datasetStore.save,
};
