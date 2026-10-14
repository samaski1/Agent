import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { renderToString } from 'react-dom/server';
const key = '__pmoPlanningControlsTest';
const project = { id:'p', name:'Delivery', endDate:'2026-10-30' };
const task = { id:'t', projectId:'p', title:'Deliver', status:'To Do', assigneeId:'u', remainingHours:null, blockedBy:[], deadline:'2026-10-20' };
const person = { id:'u', name:'Member', weeklyCapacityHours:37.5, availableHours:30, allocatedHours:8, outstandingHours:8, missingEffortTasks:1, unavailableDates:[] };
const plan = { projects:[project], tasks:[task], capacity:[person], milestones:[], cycles:[], today:'2026-10-08', timezone:'Asia/Kolkata', assumptions:'Recorded capacity' };
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };
const runtime = globalThis[key] = { slots:[], refs:[], index:0, refIndex:0, role:'manager', calls:[], mutation:null, fail:false, refreshFail:false };
const query = runtime.query = { data:plan, workspaceId:'w', base:'/pmo/workspaces/w', loading:false, error:'', reload:async () => { runtime.calls.push(['refresh']); return runtime.refreshFail ? { success:false, error:'Offline refresh' } : {success:true}; } };
runtime.send = async (method, path, body) => { runtime.calls.push([method,path,body]); if (runtime.mutation) await runtime.mutation; if (runtime.fail) throw new Error('Server refused save'); return {}; };
runtime.dispatch = async action => { runtime.calls.push(['dispatch',action]); return {success:true}; };
const server = await createServer({ cacheDir:'node_modules/.vite-tests/planning', server:{middlewareMode:true}, optimizeDeps:{ noDiscovery:true, entries:[], include:[] }, plugins:[{
  name:'planning-control-fixtures', enforce:'pre',
  transform(code, id) {
    if (id.replaceAll('\\','/').endsWith('/pages/Planning.jsx')) return code.replace("from 'react';", "from 'planning-test-hooks';");
  },
  resolveId(source, importer) {
    if (!importer?.replaceAll('\\','/').endsWith('/pages/Planning.jsx')) return;
    return ({'planning-test-hooks':'\0planning-react','../context/AppContext':'\0planning-context','../services/api':'\0planning-api','../components/pmo/PmoUI':'\0planning-query'})[source];
  },
  load(id) {
    const r = `globalThis.${key}`;
    if (id === '\0planning-react') return `export const useEffect = effect => ${r}.effects.push(effect); export const useState = initial => {const r=${r}, i=r.index++; if (!(i in r.slots)) r.slots[i]=initial; return [r.slots[i],value => r.slots[i]=value];}; export const useRef = value => {const r=${r}, i=r.refIndex++; return r.refs[i] ||= {current:value};};`;
    if (id === '\0planning-context') return `export const useApp=()=>({state:{currentUser:{role:${r}.role}},dispatch:${r}.dispatch});`;
    if (id === '\0planning-api') return `export const api={post:(...args)=>${r}.send('post',...args),put:(...args)=>${r}.send('put',...args)};`;
    if (id === '\0planning-query') return `import {createElement} from 'react'; export const useWorkspaceData=()=>${r}.query; export const WorkspaceRequired=()=>createElement('p',null,'Choose workspace'); export const PmoError=({error})=>error?createElement('p',{role:'alert'},error):null; export const PmoLoading=()=>null; export const Badge=({children})=>createElement('span',null,children);`;
  }
}] });
const flatten = node => node == null ? [] : Array.isArray(node) ? node.flatMap(flatten) : typeof node === 'object' ? [node,...flatten(node.props?.children)] : [];
const text = node => node == null ? '' : Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' ? text(node.props?.children) : String(node);
const flush = () => new Promise(resolve => setImmediate(resolve));
try {
  const {default:Planning} = await server.ssrLoadModule('/src/pages/Planning.jsx');
  function render(slots = [], reset = true) { runtime.index=0; runtime.refIndex=0; runtime.effects=[]; if(reset){runtime.slots=slots;runtime.refs=[];runtime.calls=[];runtime.fail=false;runtime.refreshFail=false;runtime.mutation=null;} return Planning(); }
  function form(tree, title) { return flatten(tree).find(node=>node.type==='form' && text(node).includes(title)); }
  const tree = render(); const html = renderToString(tree);
  flatten(tree).find(n=>n.type==='button' && text(n)==='Add milestone').props.onClick();
  const opened=render([],false);
  check(form(opened,'Add milestone') && runtime.slots[2].projectId==='p','Add button opens the editor and preselects a single project');
  let scrolled=false, focused=false; runtime.refs[2].current={scrollIntoView(){scrolled=true;}}; runtime.refs[3].current={focus(){focused=true;}}; runtime.effects.at(-1)();
  check(scrolled && focused,'Opening milestone brings the form into view and focuses its title');
  for(const section of ['Project commitments','available capacity and allocation','Task forecasts','Milestones &amp; acceptance']) check(html.includes(section),'Section renders: '+section);
  check(html.includes('Not recorded') && html.includes('tasks need effort estimates') && !html.includes('NaN'),'Missing effort is clearly shown');
  flatten(tree).find(n=>n.type==='button' && text(n)==='Refresh forecast').props.onClick(); await flush(); check(runtime.calls[0][0]==='refresh','Refresh control invokes forecast reload');
  const capacity = render([null,{...person,leave:'2026-10-12, 2026-10-13'}]);
  check(flatten(capacity).some(n=>n.type==='input' && n.props.type==='number' && n.props.step==='0.5'),'Fractional capacity editor');
  form(capacity,'Capacity for').props.onSubmit({preventDefault(){}}); await flush();
  check(runtime.calls[0][1]==='/pmo/workspaces/w/capacity/u' && runtime.calls[0][2].weeklyCapacityHours===37.5 && runtime.calls[0][2].unavailableDates.length===2,'Capacity save sends parsed hours and leave');
  check(runtime.slots[1]===null && runtime.calls.some(c=>c[0]==='dispatch'),'Successful capacity save closes and refreshes');
  const baseline = render([null,null,null,'p','Approved']); form(baseline,'Capture initial baseline').props.onSubmit({preventDefault(){}}); await flush();
  check(runtime.calls[0][1]==='/pmo/workspaces/w/baselines/p' && runtime.slots[3]==='' && runtime.slots[4]==='','Baseline save uses selected project and clears selection');
  const taskTree = render([{...task,remainingHours:12.5,plannedStart:'2026-10-12'}]); form(taskTree,'Plan:').props.onSubmit({preventDefault(){}}); await flush();
  check(runtime.calls[0][1]==='/tasks/t' && runtime.calls[0][2].remainingHours===12.5 && runtime.slots[0]===null,'Task plan saves effort and dates');
  const milestone = {projectId:'p',title:'Acceptance',dueDate:'2026-10-22',status:'Completed',taskIds:['t'],completionEvidence:'Verified'};
  const addTree=render([null,null,milestone]); const addForm=form(addTree,'Add milestone');
  check(flatten(addForm).some(n=>n.type==='textarea' && n.props.required),'Completed milestone requires evidence');
  addForm.props.onSubmit({preventDefault(){}}); await flush(); check(runtime.calls[0][0]==='post' && runtime.calls[0][1]==='/pmo/workspaces/w/milestones','Add milestone uses create endpoint');
  const editTree=render([null,null,{...milestone,id:'m'}]); form(editTree,'Review milestone').props.onSubmit({preventDefault(){}}); await flush(); check(runtime.calls[0][0]==='put' && runtime.calls[0][1].endsWith('/milestones/m'),'Review uses update endpoint');
  const failedTree=render([null,{...person,leave:''}]); runtime.fail=true; form(failedTree,'Capacity for').props.onSubmit({preventDefault(){}}); await flush(); check(runtime.slots[1] && runtime.slots[6]==='Server refused save','Failed save retains editor and shows error');
  const refreshTree=render([null,{...person,leave:''}]); runtime.refreshFail=true; form(refreshTree,'Capacity for').props.onSubmit({preventDefault(){}}); await flush(); check(runtime.slots[6].startsWith('Saved, but'),'Refresh failure distinguishes a confirmed save');
  const pendingTree=render([null,{...person,leave:''}]); let release; runtime.mutation=new Promise(resolve=>release=resolve); const pendingForm=form(pendingTree,'Capacity for'); pendingForm.props.onSubmit({preventDefault(){}}); pendingForm.props.onSubmit({preventDefault(){}}); check(runtime.calls.length===1,'Duplicate submissions are prevented'); release(); await flush();
  const oldWorkspaceTree=render([null,{...person,leave:''}]); let finishOld; runtime.mutation=new Promise(resolve=>finishOld=resolve); form(oldWorkspaceTree,'Capacity for').props.onSubmit({preventDefault(){}});
  query.workspaceId='new-workspace'; runtime.slots[1]={...person,id:'new-member'}; render([],false); finishOld(); await flush(); check(runtime.slots[1].id==='new-member' && !runtime.calls.some(c=>c[0]==='refresh'),'Old workspace save cannot close or refresh a new workspace editor'); query.workspaceId='w';
  query.data={...plan,projects:[{...project,baselineCapturedAt:'2026-10-08'}]}; check(!form(render(),'Capture initial baseline'),'Captured projects cannot be selected for a replacement baseline'); query.data=plan;
  runtime.role='leadership'; const readOnly=render(); check(!flatten(readOnly).some(n=>n.type==='button' && /Edit capacity|Update plan|Add milestone/.test(text(n))) && !flatten(readOnly).some(n=>n.type==='form'),'Leadership sees no mutation controls');
  query.workspaceId=null; check(renderToString(render()).includes('Choose workspace'),'No workspace state');
  console.log('PASS: '+checks+' planning component and save-control assertions.');
} finally { delete globalThis[key]; await server.close(); }
