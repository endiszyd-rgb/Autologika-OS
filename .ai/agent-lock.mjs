import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const [action,agent,id,...args]=process.argv.slice(2);
const fail=m=>{throw new Error(m)};
if(!['Claude','Codex','ChatGPT'].includes(agent))fail('Unknown agent');
if(git('branch','--show-current')!=='ai/workflow-state')fail('Use dedicated workflow-state worktree');
if(git('status','--porcelain'))fail('Worktree must be clean');
git('pull','--ff-only','origin','ai/workflow-state');
const file='.ai/agent-status.json',s=JSON.parse(fs.readFileSync(file,'utf8')),t=s.tasks[id],c=s.claims[id];
const now=Date.now(),active=x=>Date.parse(x.expires)>now;
const overlap=(a,b)=>a===b||a.startsWith(b+'/')||b.startsWith(a+'/');
if(action==='status'){console.log(JSON.stringify(s,null,2));process.exit(0)}
if(!t)fail('Unknown task');
if(action==='claim'){
 const [branch,...paths]=args;
 if(!branch||!paths.length||paths.some(p=>p.startsWith('/')||p.split('/').some(x=>!x||x==='.'||x==='..')||p.includes('\\')))fail('Specify normalized repository paths');
 if(c&&active(c))fail('Task already reserved');
 if(t.status==='DONE'||t.status==='REVIEW')fail('Task not available');
 if(!['TODO','BLOCKED'].includes(t.status))fail('Task not available');
 const previousOwner=t.owner;
 if(c&&!active(c))fail('Expired claim requires explicit recovery after checking branch and PR');
 for(const [key,v] of Object.entries(s.claims))if(v.paths.some(a=>paths.some(b=>overlap(a,b))))fail('File conflict with '+key);
 if(previousOwner!==agent){s.history.push({at:new Date(now).toISOString(),action:'reassign',agent,id,detail:'Previous owner: '+previousOwner});t.owner=agent;t.backup=previousOwner;}
 s.claims[id]={agent,branch,paths,expires:new Date(now+30*60000).toISOString()};t.status='IN_PROGRESS';
}else if(action==='recover'){
 if(!c||active(c)||!args.join(' ').trim())fail('Expired claim and verified recovery evidence required');
 if(agent!==t.owner&&agent!==t.backup)fail('Not assigned');
 delete s.claims[id];t.status='BLOCKED';t.owner=agent;
}else{
 if(!c||c.agent!==agent||!active(c))fail('No active owned claim');
 if(action==='renew')c.expires=new Date(now+30*60000).toISOString();
 else if(['release','handoff','review','done'].includes(action)){
 if(!args.join(' ').trim())fail('Evidence / next step required');
 if(action==='done'&&t.status!=='IN_PROGRESS')fail('Invalid state');
 t.status={release:'TODO',handoff:'BLOCKED',review:'REVIEW',done:'DONE'}[action];delete s.claims[id];
 }else fail('Unknown action');
}
s.history.push({at:new Date(now).toISOString(),action,agent,id,detail:args.join(' ')});
fs.writeFileSync(file,JSON.stringify(s,null,2)+'\n');
git('add',file);git('commit','-m','ai: '+action+' '+id+' '+agent);
try{git('push','origin','HEAD:refs/heads/ai/workflow-state')}catch(e){fail('Push rejected or uncertain: do not edit application; reconcile remote state in a fresh worktree, never force push')}
console.log('Confirmed '+action+' '+id);
