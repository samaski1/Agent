import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { jsx, jsxs, Fragment } from 'react/jsx-runtime';
import { jsxDEV } from 'react/jsx-dev-runtime';
import { renderToString } from 'react-dom/server';

const key = '__pmoPlanningControlsTest';
const project = { id: 'p', name: 'Delivery', endDate: '2026-10-30' };
const task = { id: 't', projectId: 'p', title: 'Deliver', status: 'To Do', assigneeId: 'u', remainingHours: null, blockedBy: [], deadline: '2026-10-20' };
const person = { id: 'u', name: 'Member', role: 'user', weeklyCapacityHours: 37.5, availableHours: 30, allocatedHours: 8, outstandingHours: 8, missingEffortTasks: 1, unavailableDates: [] };
const plan = { projects: [project], tasks: [task], capacity: [person], milestones: [], cycles: [], today: '2026-10-08', timezone: 'Asia/Kolkata', assumptions: 'Recorded capacity' };
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };
const runtime = globalThis[key] = { slots: [], refs: [], index: 0, refIndex: 0, role: 'Manager', activeWorkspaceId: 'w', locationSearch: '', calls: [], mutation: null, fail: false, refreshFail: false };
runtime.createElement = createElement;
runtime.jsx = jsx;
runtime.jsxs = jsxs;
runtime.jsxDEV = jsxDEV;
runtime.Fragment = Fragment;
const query = runtime.query = {
  data: plan, workspaceId: 'w', base: '/pmo/workspaces/w', loading: false, error: '',
  reload: async () => { runtime.calls.push(['refresh']); return runtime.refreshFail ? { success: false, error: 'Offline refresh' } : { success: true }; }
};
runtime.send = async (method, path, body) => {
  runtime.calls.push([method, path, body]);
  if (runtime.mutation) await runtime.mutation;
  if (runtime.fail) throw new Error('Server refused save');
  return {};
};
runtime.dispatch = async action => { runtime.calls.push(['dispatch', action]); return { success: true }; };

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-tests/planning',
  server: { middlewareMode: true },
  ssr: { external: ['react', 'react-dom'] },
  esbuild: { jsx: 'automatic' },
  optimizeDeps: { noDiscovery: true, entries: [], include: [] },
  plugins: [{
    name: 'planning-control-fixtures',
    enforce: 'pre',
    transform(code, id) {
      if (id.replaceAll('\\', '/').endsWith('/pages/Planning.jsx')) return code
        .replace("from 'react';", "from 'planning-test-hooks';")
        .replace("from 'react-router-dom';", "from 'planning-test-router';");
    },
    resolveId(source, importer) {
      if (!importer?.replaceAll('\\', '/').endsWith('/pages/Planning.jsx')) return;
      return ({
        'planning-test-hooks': '\0planning-react',
        '../context/AppContext': '\0planning-context',
        '../services/api': '\0planning-api',
        '../components/pmo/PmoUI': '\0planning-query',
        'lucide-react': '\0planning-icons',
        'react/jsx-dev-runtime': '\0planning-jsx-runtime',
        'react/jsx-runtime': '\0planning-jsx-runtime',
        'planning-test-router': '\0planning-router'
      })[source];
    },
    load(id) {
      const r = 'globalThis.' + key;
      if (id === '\0planning-react') return [
        'export const useEffect = effect => ' + r + '.effects.push(effect);',
        'export const useMemo = fn => fn();',
        'export const useState = initial => { const r=' + r + ',i=r.index++; if (!(i in r.slots)) r.slots[i]=initial; return [r.slots[i],value => r.slots[i]=typeof value==="function" ? value(r.slots[i]) : value]; };',
        'export const useRef = value => { const r=' + r + ',i=r.refIndex++; return r.refs[i] ||= {current:value}; };'
      ].join('\n');
      if (id === '\0planning-context') return 'export const useApp=()=>({state:{currentUser:{role:' + r + '.role},activeWorkspaceId:' + r + '.activeWorkspaceId,workspaces:[{id:"w"},{id:"other"}]},dispatch:' + r + '.dispatch});';
      if (id === '\0planning-api') return 'export const api={post:(...args)=>' + r + '.send("post",...args),put:(...args)=>' + r + '.send("put",...args)};';
      if (id === '\0planning-icons') return 'export const AlertTriangle=()=>null,ArrowRight=()=>null,CalendarClock=()=>null,CalendarDays=()=>null,ChevronRight=()=>null,Clock3=()=>null,Gauge=()=>null,Layers3=()=>null,RefreshCw=()=>null,Search=()=>null,ShieldCheck=()=>null,UsersRound=()=>null,X=()=>null;';
      if (id === '\0planning-jsx-runtime') return 'export const Fragment=' + r + '.Fragment; export const jsxDEV=(...args)=>' + r + '.jsxDEV(...args); export const jsx=(...args)=>' + r + '.jsx(...args); export const jsxs=(...args)=>' + r + '.jsxs(...args);';
      if (id === '\0planning-query') return 'export const useWorkspaceData=()=>' + r + '.query; export const WorkspaceRequired=()=>' + r + '.createElement("p",null,"Choose workspace"); export const PmoError=({error})=>error?' + r + '.createElement("p",{role:"alert"},error):null;';
      if (id === '\0planning-router') return 'export const Link=({to,children})=>' + r + '.createElement("a",{href:to},children); export const useLocation=()=>({pathname:"/planning",search:' + r + '.locationSearch}); export const useNavigate=()=>(value,options)=>' + r + '.calls.push(["navigate",value,options]);';
    }
  }]
});

const flatten = node => node == null ? [] : Array.isArray(node) ? node.flatMap(flatten) : typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const text = node => node == null ? '' : Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' ? text(node.props?.children) : String(node);
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };

try {
  const { default: Planning } = await server.ssrLoadModule('/src/pages/Planning.jsx');
  function render(slots = [], reset = true) {
    runtime.index = 0;
    runtime.refIndex = 0;
    runtime.effects = [];
    if (reset) {
      runtime.slots = slots;
      runtime.refs = [];
      runtime.calls = [];
      runtime.fail = false;
      runtime.refreshFail = false;
      runtime.mutation = null;
    }
    return Planning();
  }
  function form(tree) { return flatten(tree).find(node => node.type === 'form'); }
  function button(tree, label) { return flatten(tree).find(node => node.type === 'button' && text(node).trim() === label); }

  const initial = render();
  const html = renderToString(initial);
  for (const label of ['Project outlook', 'Team capacity', 'Task forecasts', 'Milestones', 'How this forecast is calculated']) check(html.includes(label), 'Section is available: ' + label);
  check(html.includes('Needs inputs') && !html.includes('NaN'), 'Missing forecast is displayed without an invalid number');
  check(button(initial, 'Capture baseline'), 'Unbaselined project offers baseline capture');
  button(initial, 'Refresh forecast').props.onClick();
  await flush();
  check(runtime.calls[0][0] === 'refresh', 'Refresh invokes planning reload');

  button(initial, 'Capture baseline').props.onClick();
  let opened = render([], false);
  check(runtime.slots[1].type === 'baseline' && runtime.slots[1].projectId === 'p', 'Baseline editor opens for the selected project');
  form(opened).props.onSubmit({ preventDefault() {} });
  await flush();
  check(runtime.calls.some(call => call[1] === '/pmo/workspaces/w/baselines/p'), 'Baseline save uses the existing endpoint');
  check(runtime.slots[1] === null, 'Successful baseline save closes the editor');

  const capacityView = render(['capacity']);
  const capacityHtml = renderToString(capacityView);
  check(capacityHtml.includes('Member') && capacityHtml.includes('need effort estimates'), 'Capacity card shows person and missing effort');
  button(capacityView, 'Edit capacity').props.onClick();
  opened = render([], false);
  check(runtime.slots[1].type === 'capacity', 'Capacity editor opens');
  const capacityInput = flatten(opened).find(node => node.type === 'input' && node.props.type === 'number');
  check(capacityInput?.props.step === '0.5', 'Fractional weekly capacity is supported');
  capacityInput.props.onChange({ target: { value: '37.5' } });
  runtime.slots[1].leave = '2026-10-12, 2026-10-13';
  form(render([], false)).props.onSubmit({ preventDefault() {} });
  await flush();
  const capacityCall = runtime.calls.find(call => call[1] === '/pmo/workspaces/w/capacity/u');
  check(capacityCall?.[2].weeklyCapacityHours === 37.5 && capacityCall[2].unavailableDates.length === 2, 'Capacity save parses hours and leave dates');
  check(runtime.slots[1] === null && runtime.calls.some(call => call[0] === 'dispatch'), 'Capacity save closes and refreshes');

  const taskView = render(['tasks']);
  check(renderToString(taskView).includes('Deliver'), 'Task forecast is visible');
  button(taskView, 'Update plan').props.onClick();
  runtime.slots[1] = { ...runtime.slots[1], remainingHours: 12.5, plannedStart: '2026-10-12' };
  form(render([], false)).props.onSubmit({ preventDefault() {} });
  await flush();
  const taskCall = runtime.calls.find(call => call[1] === '/tasks/t');
  check(taskCall?.[2].remainingHours === 12.5 && taskCall[2].plannedStart === '2026-10-12', 'Task plan keeps its save payload');

  query.data = { ...plan, projects: [{ ...project, baselineCapturedAt: '2026-10-08' }] };
  const lockedTask = render(['tasks', { ...task, type: 'task', remainingHours: 8, plannedStart: '2026-10-12' }]);
  check(flatten(lockedTask).some(node => node.type === 'input' && node.props.type === 'date' && node.props.disabled), 'Baselined task date remains locked');
  query.data = plan;

  const milestone = { type: 'milestone', projectId: 'p', title: 'Acceptance', dueDate: '2026-10-22', status: 'Completed', taskIds: ['t'], completionEvidence: 'Verified' };
  const milestoneView = render(['milestones']);
  button(milestoneView, 'Add milestone').props.onClick();
  check(runtime.slots[1].projectId === 'p', 'Single-project milestone preselects its project');
  const addTree = render(['milestones', milestone]);
  check(flatten(form(addTree)).some(node => node.type === 'textarea' && node.props.required), 'Completed milestone requires evidence');
  form(addTree).props.onSubmit({ preventDefault() {} });
  await flush();
  check(runtime.calls.some(call => call[0] === 'post' && call[1] === '/pmo/workspaces/w/milestones'), 'Milestone creation uses the existing endpoint');
  const editTree = render(['milestones', { ...milestone, id: 'm' }]);
  form(editTree).props.onSubmit({ preventDefault() {} });
  await flush();
  check(runtime.calls.some(call => call[0] === 'put' && call[1] === '/pmo/workspaces/w/milestones/m'), 'Milestone review uses the update endpoint');

  const failing = render(['capacity', { ...person, type: 'capacity', leave: '' }]);
  runtime.fail = true;
  form(failing).props.onSubmit({ preventDefault() {} });
  await flush();
  check(runtime.slots[1] && runtime.slots[5] === 'Server refused save', 'Failed save retains editor and shows error');

  const refreshFailure = render(['capacity', { ...person, type: 'capacity', leave: '' }]);
  runtime.refreshFail = true;
  form(refreshFailure).props.onSubmit({ preventDefault() {} });
  await flush();
  check(runtime.slots[5].startsWith('Saved, but'), 'Refresh failure is distinguished from save failure');

  const pending = render(['capacity', { ...person, type: 'capacity', leave: '' }]);
  let release;
  runtime.mutation = new Promise(resolve => { release = resolve; });
  form(pending).props.onSubmit({ preventDefault() {} });
  form(pending).props.onSubmit({ preventDefault() {} });
  check(runtime.calls.length === 1, 'Duplicate submissions are prevented');
  release();
  await flush();

  const oldWorkspace = render(['capacity', { ...person, type: 'capacity', leave: '' }]);
  let finishOld;
  runtime.mutation = new Promise(resolve => { finishOld = resolve; });
  form(oldWorkspace).props.onSubmit({ preventDefault() {} });
  query.workspaceId = 'new-workspace';
  runtime.slots[1] = { ...person, id: 'new-member', type: 'capacity', leave: '' };
  render([], false);
  finishOld();
  await flush();
  check(runtime.slots[1].id === 'new-member' && !runtime.calls.some(call => call[0] === 'refresh'), 'Old workspace save does not close or refresh a new editor');
  query.workspaceId = 'w';

  query.data = { ...plan, projects: [{ ...project, baselineCapturedAt: '2026-10-08' }] };
  check(!button(render(), 'Capture baseline'), 'Captured baseline cannot be repeated');
  query.data = plan;
  runtime.role = 'Leadership';
  const readOnly = render(['capacity']);
  check(!button(readOnly, 'Edit capacity') && !form(readOnly), 'Leadership view has no capacity mutation controls');
  runtime.role = 'Manager';
  runtime.locationSearch = '?workspaceId=other&tab=tasks';
  const linked = render();
  check(renderToString(linked).includes('Loading project workspace'), 'Linked workspace does not show the old plan');
  runtime.effects[0]();
  check(runtime.calls.some(call => call[0] === 'dispatch' && call[1].type === 'SET_ACTIVE_WORKSPACE' && call[1].payload.id === 'other'), 'Planning link selects its project workspace');
  runtime.activeWorkspaceId = 'other';
  query.workspaceId = 'other';
  render();
  runtime.effects[0]();
  check(runtime.calls.some(call => call[0] === 'navigate' && call[1].pathname === '/planning' && call[1].search === '?tab=tasks' && call[2]?.replace === true), 'Planning consumes the workspace link without losing other parameters or history');
  runtime.locationSearch = '?tab=tasks';
  runtime.activeWorkspaceId = 'w';
  query.workspaceId = 'w';
  render();
  runtime.effects[0]();
  check(!runtime.calls.some(call => call[0] === 'dispatch' && call[1].type === 'SET_ACTIVE_WORKSPACE'), 'Manual workspace selection is not undone after the link is consumed');
  runtime.locationSearch = '';
  query.workspaceId = null;
  check(renderToString(render()).includes('Choose workspace'), 'No-workspace state is shown');
  console.log('PASS: ' + checks + ' planning UI and save-control assertions.');
} finally {
  delete globalThis[key];
  await server.close();
}
