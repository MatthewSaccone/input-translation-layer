import abtMpnn from './assets/resource-avatars/models/abt-mpnn.webp';
import bscl from './assets/resource-avatars/models/bscl.webp';
import caziMbn from './assets/resource-avatars/models/cazi-mbn.webp';
import clMfap from './assets/resource-avatars/models/cl-mfap.webp';
import cuttlefish from './assets/resource-avatars/models/cuttlefish.webp';
import edtFormer from './assets/resource-avatars/models/edt-former.webp';
import fusionclm from './assets/resource-avatars/models/fusionclm.webp';
import gesPpi from './assets/resource-avatars/models/ges-ppi.webp';
import graphban from './assets/resource-avatars/models/graphban.webp';
import htsChemprop from './assets/resource-avatars/models/hts-chemprop.webp';
import ingnnDti from './assets/resource-avatars/models/ingnn-dti.webp';
import intervalMoe from './assets/resource-avatars/models/interval-moe.webp';
import macAmp from './assets/resource-avatars/models/mac-amp.webp';
import molgraphXlstm from './assets/resource-avatars/models/molgraph-xlstm.webp';
import mosa from './assets/resource-avatars/models/mosa.webp';
import mtbCgipPred from './assets/resource-avatars/models/mtb-cgip-pred.webp';
import mumo from './assets/resource-avatars/models/mumo.webp';
import rlDiffusion from './assets/resource-avatars/models/rl-diffusion.webp';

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

export const RESOURCE_ART = {
 dataset: DATASET_ART,
 model: {
  'abt-mpnn': abtMpnn,
  bscl,
  'cazi-mbn': caziMbn,
  'cl-mfap': clMfap,
  cuttlefish,
  'edt-former': edtFormer,
  fusionclm,
  'ges-ppi': gesPpi,
  graphban,
  'hts-chemprop': htsChemprop,
  'ingnn-dti': ingnnDti,
  'interval-moe': intervalMoe,
  'mac-amp': macAmp,
  'molgraph-xlstm': molgraphXlstm,
  mosa,
  'mtb-cgip-pred': mtbCgipPred,
  mumo,
  'rl-diffusion': rlDiffusion,
 },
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
