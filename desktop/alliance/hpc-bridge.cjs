'use strict';
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const path=require('node:path');
const {childEnvironment}=require('../review-shell.cjs');
// One worker, one SSH transport. No shell, arbitrary commands or network listener.
class Bridge {
  constructor(){this.child=null;this.state={phase:'disconnected',jobs:[],message:''};this.timer=null;}
  snapshot(){return structuredClone(this.state);}
  connect(root,profile,database){
    if(this.child)throw new Error('Disconnect the current profile first.');
    if(profile.cluster!=='Nibi'||!profile.account)throw new Error('Save a Nibi profile with a GPU allocation first.');
    const python=process.platform==='win32'?path.join(root,'.venv','Scripts','python.exe'):path.join(root,'.venv','bin','python');
    const child=spawn(python,['-u','-m','core.execution.desktop_hpc'],{cwd:root,env:childEnvironment(),shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
    this.child=child;this.state={phase:'connecting',jobs:[],message:'Establishing SSH…',profileId:profile.id};
    child.stderr.resume(); child.stdin.on('error',()=>{});
    const lines=readline.createInterface({input:child.stdout,crlfDelay:Infinity});
    lines.on('line',line=>{if(this.child!==child)return;try{this.receive(JSON.parse(line));}catch{this.disconnect('Invalid worker response.');}});
    const ended=()=>{if(this.child===child){this.disconnect(this.state.message||'SSH worker exited.');}};
    child.once('error',ended);child.once('exit',ended);
    this.send({...profile,database});this.timeout(240000);return this.snapshot();
  }
  send(value){if(!this.child)throw new Error('Connect first.');this.child.stdin.write(JSON.stringify(value)+'\n');}
  timeout(ms){clearTimeout(this.timer);this.timer=setTimeout(()=>this.disconnect('Operation timed out; check SLURM before retrying a submission.'),ms);}
  receive(m){
    clearTimeout(this.timer);
    if(m.event==='prompt'){this.state={...this.state,phase:'authenticating',prompt:{title:m.title,instructions:m.instructions,questions:m.questions},message:'Authentication required'};this.timeout(180000);}
    else if(m.event==='connected'){this.state={...this.state,phase:'connected',prompt:null,identity:m.identity,jobs:m.jobs,message:'Connected to Nibi'};}
    else if(m.event==='result'||m.event==='error'){this.state={...this.state,phase:'connected',jobs:m.value||m.jobs||this.state.jobs,message:m.message||'Operation completed'};}
    else if(m.event==='fatal'){this.disconnect(m.message);}
    else throw new Error('Unexpected worker event');
  }
  answer(answers){if(this.state.phase!=='authenticating')throw new Error('No authentication prompt.');if(!Array.isArray(answers)||answers.length!==this.state.prompt.questions.length||answers.some(a=>typeof a!=='string'||a.length>4096))throw new Error('Invalid response.');this.send({op:'answer',answers});this.state={...this.state,phase:'connecting',prompt:null,message:'Waiting for authentication…'};this.timeout(240000);}
  operation(op,job,destination){
    if(this.state.phase!=='connected')throw new Error('Connect or wait for the current operation.');
    if(!['submit','list','status','cancel','download'].includes(op))throw new Error('Unsupported operation.');
    if(['status','cancel','download'].includes(op)&&(!/^\d{1,20}$/.test(job)||!this.state.jobs.some(j=>j.job===job)))throw new Error('Unknown job.');
    this.send({op,job,destination});this.state={...this.state,phase:'busy',message:`${op} in progress…`};this.timeout(90000);
  }
  disconnect(message='Disconnected. Submitted jobs continue on Nibi.'){
    clearTimeout(this.timer);const child=this.child;this.child=null;if(child){child.stdin.end();child.kill();}this.state={...this.state,phase:'disconnected',prompt:null,message};return this.snapshot();
  }
}
module.exports={Bridge};
