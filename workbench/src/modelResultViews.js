// Which result view belongs to which model. A model without an entry has no result
// view, so callers fall back to their own plain output.
import {MosaSummary,MosaPanel} from './MosaResult';
import {RLDiffusionSummary,RLDiffusionPanel} from './RLDiffusionResult';

import {GraphBANSummary,GraphBANPanel} from './GraphBANResult';

export const MODEL_RESULT_VIEWS={
 graphban:{Summary:GraphBANSummary,Panel:GraphBANPanel,title:{zh:'GraphBAN 相互作用评分',en:'GraphBAN interaction scores'}},
 mosa:{Summary:MosaSummary,Panel:MosaPanel,title:{zh:'MOSA 候选',en:'MOSA candidates'}},
 'rl-diffusion':{Summary:RLDiffusionSummary,Panel:RLDiffusionPanel,title:{zh:'RL-Diffusion 采样',en:'RL-Diffusion samples'}},
};
export const resultView=modelId=>MODEL_RESULT_VIEWS[modelId]||null;
