'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const cloud=fs.readFileSync('cloud.js','utf8');
const marker='<script>\n(()=>';
const begin=html.lastIndexOf(marker);
const finish=html.lastIndexOf('</script>');
assert.ok(begin>=0&&finish>begin,'O script principal da ORBITRIP deve existir');
const main=html.slice(begin+8,finish);
const mergeStart=main.indexOf('const ORBI_MERGE_CONFLICT=');
const writeStart=main.indexOf('async function cloudWriteSafely(');
const queueStart=main.indexOf('function queueCloudSave(){');
const loadStart=main.indexOf('async function cloudLoad(){');
assert.ok(mergeStart>=0&&writeStart>mergeStart&&queueStart>writeStart&&loadStart>queueStart);
const helpers=main.slice(mergeStart,writeStart);
const merge=new Function(helpers+'return {cloudMergeValue,ORBI_MERGE_CONFLICT};')();
const copy=x=>JSON.parse(JSON.stringify(x));
const emptyTrip=()=>({id:'t1',title:'RJ',events:[],expenses:[],shopping:[],scenarios:[{id:'s1',name:'Principal'}]});

test('JavaScript do app e cliente Supabase compilam',()=>{
 new vm.Script(main);new vm.Script(cloud);
});
test('Configuração mantém Supabase autenticado e evita chave secreta no frontend',()=>{
 assert.match(cloud,/persistSession:true/);
 assert.match(cloud,/getUser\(\)/);
 assert.match(cloud,/p_expected_revision:revision/);
 assert.doesNotMatch(cloud,/service_role\s*[:=]|sb_secret_/);
});
test('Merge preserva etapas locais e metadados remotos sem perda',()=>{
 const base=emptyTrip(),local=copy(base),remote=copy(base);
 local.events.push({id:'ev1',title:'Hotel'});
 remote.notes='Atualização da nuvem';
 const result=merge.cloudMergeValue(base,local,remote);
 assert.equal(result.events.length,1);
 assert.equal(result.notes,'Atualização da nuvem');
});
test('Merge impede sobrescrita quando ambas as sessões alteram o mesmo campo',()=>{
 const base=emptyTrip(),local={...base,title:'Título local'},remote={...base,title:'Título remoto'};
 assert.equal(merge.cloudMergeValue(base,local,remote),merge.ORBI_MERGE_CONFLICT);
});
function browser({session=false,localMode=false,offline=false}={}){
 const events={},windowEvents={},store={},ss=localMode?{'orbitrip-local-mode':'1'}:{};
 const localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]};
 const sessionStorage={getItem:k=>ss[k]??null,setItem:(k,v)=>ss[k]=v,removeItem:k=>delete ss[k]};
 const app={innerHTML:'',insertAdjacentHTML(){},querySelectorAll(){return []}};
 const document={hidden:false,activeElement:null,body:{classList:{toggle(){},add(){}}},
  getElementById:k=>k==='app'?app:k==='modal-root'?{firstElementChild:null}:null,
  addEventListener:(event,handler)=>(events[event]??=[]).push(handler),
  querySelectorAll(){return []},querySelector(){return null}};
 let started=0,loaded=0;
 const api={configured:true,
  async init(){started++;return session?{id:'u1',email:'test@example.com'}:null},
  async list(){loaded++;if(offline)throw Object.assign(new Error('Failed to fetch'),{status:503});return{trips:[],roles:{}}},
  listen(){},stop(){},getTrip:async()=>null};
 const window={OrbitripCloud:api,sessionStorage,
  addEventListener:(event,handler)=>(windowEvents[event]??=[]).push(handler)};
 const ctx={window,document,localStorage,sessionStorage,navigator:{onLine:!offline},
  location:{hash:'',pathname:'/orbitrip/',search:''},history:{replaceState(){}},URLSearchParams,
  alert(){},confirm:()=>true,setTimeout:()=>1,clearTimeout(){}};
 new Function(...Object.keys(ctx),main)(...Object.values(ctx));
 return{app,info:()=>({started,loaded}),store,windowEvents};
}
async function settle(){for(let i=0;i<60;i++)await Promise.resolve()}
test('Com sessão válida, abre diretamente na Home',async()=>{
 const b=browser({session:true});await settle();
 assert.match(b.app.innerHTML,/v32-homebar/);
 assert.doesNotMatch(b.app.innerHTML,/v35-welcome-title/);
 assert.equal(b.info().loaded,1);
});
test('Sem sessão, mostra capa e não acessa dados privados',async()=>{
 const b=browser();await settle();
 assert.match(b.app.innerHTML,/v35-welcome-title/);
 assert.equal(b.info().loaded,0);
});
test('Modo local não solicita a sessão Supabase',async()=>{
 const b=browser({session:true,localMode:true});await settle();
 assert.match(b.app.innerHTML,/v35-welcome-title/);
 assert.equal(b.info().started,0);
});
test('Sem rede, a gravação preserva o rascunho sem enviar',async()=>{
 const store={},localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]};
 const api={write:async()=>{throw Error('A gravação não deveria ser tentada offline')},getTrip:async()=>null};
 const code=main.slice(mergeStart,loadStart);
 let renders=0;
 const factory=new Function('localStorage','cloudApi','render','navigator','document','setTimeout','clearTimeout',
 `let db={version:1,trips:[{id:'t1',title:'RJ',events:[{id:'ev1'}],expenses:[],shopping:[],scenarios:[{id:'s1'}]}]};
 let cloudUser={id:'u1'},cloudActive=true,cloudBypass=false,cloudRoles={t1:'owner'},
 cloudRevisions=new Map([['t1',1]]),cloudSaved=new Map(),cloudJobs=Promise.resolve(),cloudWrites=0,
 cloudError='',cloudRemoteHint=false,cloudRetryTimer=null,cloudRetryDelay=3000,route='home';
 const alert=()=>{},queueCloudRefresh=()=>{};
 ${code}
 return {save:queueCloudSave,state:()=>({cloudError,cloudWrites})};`);
 const f=factory(localStorage,api,()=>renders++,{onLine:false},{getElementById(){return {firstElementChild:null}}},()=>5,()=>{});
 await f.save();
 assert.ok(localStorage.getItem('orbitrip-unsynced-u1'));
 assert.match(f.state().cloudError,/Sem conexão/);
 assert.equal(f.state().cloudWrites,0);
 assert.ok(renders>0);
});
test('Roteiro tem ações de edição e duplicação sem apagar as existentes',()=>{
 assert.match(main,/duplicateEvent:/);
 assert.match(main,/function duplicateEvent\(id\)/);
 assert.match(main,/cloudRoles\[t\.id\]==="viewer"/);
});

function recoverDraft({base=null,local,remote}){
 const raw={'orbitrip-unsynced-u1':JSON.stringify({version:1,trips:[local]})};
 if(base)raw['orbitrip-sync-base-u1']=JSON.stringify({t1:base});
 const localStorage={getItem:k=>raw[k]??null,setItem:(k,v)=>raw[k]=v,removeItem:k=>delete raw[k]};
 let wrote=0,ids=0;
 const recovery=main.slice(mergeStart,queueStart);
 const f=new Function('localStorage','onSave','uid','initial',
 `let db={version:1,trips:[initial]},cloudUser={id:'u1'},cloudActive=true,cloudBypass=false,
 cloudRoles={t1:'owner'},cloudRevisions=new Map(),cloudSaved=new Map(),cloudWrites=0,
 cloudError='',cloudRemoteHint=false,cloudRetryTimer=null,cloudRetryDelay=3000;
 const queueCloudSave=async()=>{onSave();};
 ${recovery}
 return {resume:cloudResumeDraft,state:()=>({db,cloudError})};`)(
 localStorage,()=>wrote++,()=>`copy-${++ids}`,remote);
 return f.resume().then(()=>({...f.state(),writes:wrote,storage:raw}));
}
test('Rascunho com base conhecida mescla novas etapas sem alterar metadados remotos',async()=>{
 const base=emptyTrip(),local=copy(base),remote=copy(base);
 local.events=[{id:'ev1',title:'Hotel'}];remote.title='Rio atualizado';
 const result=await recoverDraft({base,local,remote});
 assert.equal(result.db.trips.length,1);
 assert.equal(result.db.trips[0].events.length,1);
 assert.equal(result.db.trips[0].title,'Rio atualizado');
 assert.equal(result.writes,1);
});
test('Rascunho antigo contido na nuvem não cria viagem duplicada',async()=>{
 const remote=emptyTrip(),local=copy(remote);remote.events=[{id:'ev1',title:'Hotel'}];
 const result=await recoverDraft({local,remote});
 assert.equal(result.db.trips.length,1);
 assert.equal(result.db.trips[0].events.length,1);
 assert.equal(result.writes,0);
});
test('Conflito verdadeiro mantém viagem da nuvem e recuperação separada',async()=>{
 const base=emptyTrip(),local=copy(base),remote=copy(base);
 local.title='Título do iPhone';remote.title='Título remoto';
 const result=await recoverDraft({base,local,remote});
 assert.equal(result.db.trips.length,2);
 assert.equal(result.db.trips.find(t=>t.id==='t1').title,'Título remoto');
 assert.match(result.db.trips.find(t=>t.id!=='t1').title,/recuperada/);
 assert.equal(result.writes,1);
});
