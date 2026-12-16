import builtin from './assets/resource-avatars/tools/builtin.webp';
import complexRender from './assets/resource-avatars/tools/complex-render.webp';
import conversion from './assets/resource-avatars/tools/conversion.webp';
import deduplication from './assets/resource-avatars/tools/deduplication.webp';
import moleculeRender from './assets/resource-avatars/tools/molecule-render.webp';
import properties from './assets/resource-avatars/tools/properties.webp';
import proteinRender from './assets/resource-avatars/tools/protein-render.webp';
import similarity from './assets/resource-avatars/tools/similarity.webp';
import substructure from './assets/resource-avatars/tools/substructure.webp';
import validation from './assets/resource-avatars/tools/validation.webp';
import {DATASET_ART} from './datasetAvatarArt';

const MODEL_MODULES = typeof import.meta.glob === 'function'
 ? import.meta.glob('./assets/resource-avatars/models/*.webp', {eager: true, import: 'default'})
 : {};
const MODEL_ART = Object.fromEntries(
 Object.entries(MODEL_MODULES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -5), url]),
);

export const RESOURCE_ART = {
 dataset: DATASET_ART,
 model: MODEL_ART,
 app: {
  builtin,
  'complex-render': complexRender,
  conversion,
  deduplication,
  'molecule-render': moleculeRender,
  properties,
  'protein-render': proteinRender,
  similarity,
  substructure,
  validation,
 },
};
