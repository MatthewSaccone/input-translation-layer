// The runnable models, from their manifests (science/models/<id>/model.json via
// scripts/gen-model-registry.mjs). The catalog, `hulab` and the site read models
// through here instead of keeping their own tables.
import {MODEL_MANIFESTS} from './modelRegistry.generated.js';

export {MODEL_MANIFESTS};
export const modelManifest = id => MODEL_MANIFESTS.find(m => m.id === id) || null;
/** Models that run on the user's own machine (desktop app and `hulab run`). */
export const localManifests = () => MODEL_MANIFESTS.filter(m => m.runtime?.local);
/** Models that can run as Compute Canada jobs. */
export const clusterManifests = () => MODEL_MANIFESTS.filter(m => m.runtime?.cluster);

/** The catalog's `runtime` summary, in the shape the site already reads. */
export function catalogRuntime(id) {
  const m = modelManifest(id);
  const local = m?.runtime?.local;
  if (!local) return undefined;
  return {modelId: m.id, environment: local.env, setup: local.setup, runner: 'science/local/' + m.runtime.entry,
    devices: [...local.devices], ...(m.weights?.files ? {files: [...m.weights.files]} : {})};
}
