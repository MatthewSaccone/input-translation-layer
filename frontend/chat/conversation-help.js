import {reviewPresentation} from './simple-flow.js';

// Exact informational phrases only. Never classify generation prompts or
// arbitrary follow-ups as help. Replies are local, not LLM or job requests.
const groups = {
 greeting:['hello','hi','hey','good morning','good afternoon','good evening'],
 thanks:['thanks','thank you','thanks for your help','thank you for your help'],
 capabilities:['help','what can you do','what can i do here','what can this platform do','what does this platform support','what algorithms are supported','which algorithms are supported','what models are supported','what algorithms can i use','how does this work'],
 status:['can you run the algorithms','can you run rl-diffusion','can you run mac-amp','is native execution available','is this a real result','are these real results','did you run the algorithm','did the algorithm run','why are there no results','why didn\'t i get results'],
 explanation:['why was my request rejected','why was my request blocked','why did my request fail','why didn\'t my request work','why do you need clarification','what is missing','what am i missing','what should i do next','what happens next','explain the last review'],
 results:['how do i view previous results','how can i view previous results','how do i view results','where are my saved results','how do i see my results']
};
const phrases=new Map(Object.entries(groups).flatMap(([kind,values])=>values.map(v=>[v,kind])));
export function informationCommand(prompt){
 if(typeof prompt!=='string'||prompt.length>200)return null;
 const normalized=prompt.trim().toLowerCase().replace(/\u2019/g,"'").replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim();
 return phrases.get(normalized)??null;
}
function reviewContext(turn){
 if(!turn)return 'There is no saved request to explain yet. Enter a request to start a review.';
 let status;
 try{status=reviewPresentation(turn.review);}catch{return 'I cannot verify the status of the last saved review. Reopen the conversation to inspect its details.';}
 if(status.kind==='reviewed')return 'Your last request passed review. Native execution is not connected, so this review did not produce new scientific results.';
 if(status.kind==='unsupported')return 'Your last request asked for an operation that the installed demo does not support. Start a different request or consult the research team.';
 if(status.kind==='resource_blocked')return 'The last review is blocked by missing or incompatible resource metadata. Check the existing review details and resource selection under Advanced options.';
 return 'The last request needs clarification. Check the preceding assistant message for the specific review issues and reply to that request. No new scientific results were produced.';
}
export function informationReply(kind,turns){
 switch(kind){
  case 'greeting':return 'Hello! I can review a research request, ask for clarification or show previously observed experiments. What would you like to explore?';
  case 'thanks':return 'You’re welcome. You can continue your previous request or start a new chat.';
  case 'capabilities':return 'HU LAB currently supports request review for MAC-AMP and RL-Diffusion. I can review inputs, ask for clarification, show a MAC-AMP demonstration table and inspect existing RL-Diffusion observations. Native scientific execution is not connected.';
  case 'status':return 'This chat does not run either scientific model. MAC-AMP demonstration rows are placeholders; RL-Diffusion observations refer to earlier standalone experiments. Neither is a new scientific result from this conversation.';
  case 'explanation':return reviewContext(Array.isArray(turns)?turns.at(-1):null);
  case 'results':return 'To inspect existing experiment observations, enter “Show previous RL-Diffusion results”. To see references already viewed in this saved conversation, enter “Show previously viewed experiments”. These are historical observations, not newly generated outputs.';
  default:return null;
 }
}
