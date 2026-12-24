#!/usr/bin/env node
// Random two-device histories: node scripts/app-fuzz.mjs [first seed] [how many]. Needs jsdom, like app-sim.mjs.
/**
 * Runs the real index.html in jsdom, as one or two devices sharing a fake Supabase row.
 * Setup:  npm i --no-save jsdom@24.1.3      Run:  node scripts/app-sim.mjs [path/to/index.html]
 * Nothing here touches the real database or the network.
 */
import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";
const TIMES = { Fajr:"06:40", Sunrise:"08:20", Dhuhr:"13:10", Asr:"15:25", Maghrib:"17:45", Isha:"19:15" };
const wait = ms => new Promise(r => setTimeout(r, ms));
class Cloud { constructor(){ this.rows={}; this.n=0; this.offline=false; this.delay=0; }
  client(user){ const c=this; let cb=null;
    const q=()=>{ const f={}; let op="select", payload=null; const run=async()=>{ if(c.delay) await wait(c.delay); if(c.slowReads&&op==="select"){const old=c.rows[f.user_id];const snap=old?JSON.parse(JSON.stringify(old)):null; await wait(c.slowReads); return {data:snap,error:null};} if(c.offline) return {data:null,error:new Error("Failed to fetch")};
        const id=f.user_id||payload?.user_id; const row=c.rows[id];
        if(op==="select") return {data:row?JSON.parse(JSON.stringify({data:row.data,updated_at:row.updated_at})):null,error:null};
        const stamp="v"+(++c.n);
        if(op==="update"){ if(!row||row.updated_at!==f.updated_at) return {data:[],error:null}; c.rows[id]={data:JSON.parse(JSON.stringify(payload.data)),updated_at:stamp}; if(c.loseReply) return {data:null,error:new Error("reply lost")}; return {data:[{updated_at:stamp}],error:null}; }
        c.rows[id]={data:JSON.parse(JSON.stringify(payload.data)),updated_at:stamp}; return {data:{updated_at:stamp},error:null}; };
      const o={ select(){return o}, eq(k,v){f[k]=v;return o}, abortSignal(){return o}, maybeSingle(){return run()}, single(){return run()}, update(p){op="update";payload=p;return o}, upsert(p){op="upsert";payload=p;return o}, then(a,b){return run().then(a,b)} }; return o; };
    return { from:q, auth:{ onAuthStateChange(f){cb=f}, async getSession(){return {data:{session:user?{user}:null},error:null}}, async signOut(){user=null; if(cb) cb("SIGNED_OUT",null); return{error:null}}, async signInWithOAuth(){return{error:null}} } }; }
  get(u,k){ const v=this.rows[u]?.data.keys[k]; return v==null?null:JSON.parse(v); } }
async function device({file, cloud, user={id:"u1",email:"t@example.test"}, now="2026-12-24T14:00:00+03:00", store={}, times=TIMES, net=true, lang="en-US", boot=true, date}){
  const html=fs.readFileSync(file,"utf8"); const vc=new VirtualConsole(); const errors=[]; vc.on("jsdomError",e=>errors.push(String(e.detail||e.message||e))); vc.on("warn",(...a)=>errors.push("warn "+a.join(" ")));vc.on("error",(...a)=>errors.push("error "+a.join(" ")));
  let offset=new Date(now)-Date.now();
  const dom=new JSDOM(html,{url:"https://app.mevazin.test/",runScripts:"dangerously",pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    const D=w.Date; class FD extends D{ constructor(...a){ a.length?super(...a):super(D.now()+offset);} static now(){return D.now()+offset} } w.Date=FD;
    Object.defineProperty(w.navigator,"language",{value:lang}); Object.defineProperty(w.navigator,"languages",{value:[lang]});
    w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","")}; w.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open")};
    w.confirm=()=>true; w.fetch=async(u)=>{ if(!w.__net) throw new Error("offline"); const m=/calendar\/(\d+)\/(\d+)/.exec(u); if(m){ w.__cal++; return {json:async()=>({code:200,data:Array.from({length:new Date(+m[1],+m[2],0).getDate()},()=>({timings:{...times}}))})}} return {json:async()=>({code:200,data:{timings:{...times},meta:{timezone:"Europe/Istanbul"}}})}}; w.__net=net; w.__cal=0;
    for(const[k,v]of Object.entries(store)) w.localStorage.setItem(k,typeof v==="string"?v:JSON.stringify(v)); }});
  const w=dom.window; await wait(60);
  const d={w,errors,dom,
    async sync(ms=1200){await wait(ms)},
    async cloudBoot(){ w.supabase={createClient:()=>cloud.client(user)}; w.bootCloudSync(); await wait(150);},
    ls(k){const v=w.localStorage.getItem(k);return v==null?null:JSON.parse(v)}, dump(){const o={};for(let i=0;i<w.localStorage.length;i++){const k=w.localStorage.key(i);o[k]=w.localStorage.getItem(k)}return o},
    items(){return [...w.document.querySelectorAll("#panel-todo li:not(.empty)")].map(x=>x.textContent)},
    check(t,keep){const li=[...w.document.querySelectorAll("#panel-todo li")].find(x=>x.textContent.includes(t)); if(!li) throw new Error("no item "+t); li.querySelector(".check").click(); if(w.commitAllTicks&&!keep) w.commitAllTicks()},
    del(t){const li=[...w.document.querySelectorAll("#panel-todo li")].find(x=>x.textContent.includes(t)); li.querySelector(".del").click()},
    add(t){w.document.getElementById("input").value=t; w.document.getElementById("form").dispatchEvent(new w.Event("submit",{cancelable:true,bubbles:true}))},
    async focus(){ w.document.dispatchEvent(new w.Event("visibilitychange")); await wait(1200)},
    click(id){w.document.getElementById(id).click()}, at(iso){offset=new Date(iso)-Date.now()}, text(id){return w.document.getElementById(id).textContent}, close(){w.close()}};
  if(cloud&&boot) await d.cloudBoot(); return d; }
const settings=(date="2026-12-24")=>({"todo-app-prayer-settings-v1":{lat:41,lon:29,method:"13",autoTodos:true,notify:false,lastDate:date,times:TIMES,placeLabel:"Istanbul"}});
const file=new URL("../index.html",import.meta.url), LK="todo-app-ledger-v1", R={Fajr:2,Dhuhr:4,Asr:4,Maghrib:3,Isha:4,Witr:3};
function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const base=+process.argv[2]||1, N=+process.argv[3]||6;
async function run(seed){const r=rng(seed),log=[];const c=new Cloud();const o={file,cloud:c,store:settings(),now:"2026-12-24T19:30:00+03:00"};const a=await device(o);await a.sync();const b=await device(o);await b.sync();const d=[a,b];let n=0,q20=0;const added=new Set(),deleted=new Set();
 for(let i=0;i<14;i++){const w=r()<.5?0:1,x=d[w],p=r();
  try{ if(p<.45){const open=x.items().filter(t=>/^Salah/.test(t));if(open.length){const t=open[Math.floor(r()*open.length)];const nm=t.match(/· (\w+?)Athan/)?.[1]||t.match(/Salah · (\w+)/)[1].replace(/(Athan|Yest).*/,"");log.push(w+" tick "+nm);x.check(nm)}}
  else if(p<.6){const t="todo"+(++n)+"x";added.add(t);log.push(w+" add "+t);x.add(t)}
  else if(p<.68){const m=x.items().filter(t=>/^todo/.test(t));if(m.length){const t=m[0].match(/todo\d+x/)[0];deleted.add(t);log.push(w+" del "+t);x.del(t)}}
  else if(p<.78){c.offline=!c.offline;log.push("offline "+c.offline)}
  else if(p<.84){c.loseReply=!c.loseReply;log.push("lose "+c.loseReply)}
  else if(p<.9){const v="19"+(60+Math.floor(r()*30))+"-01-01";log.push(w+" bday "+v);x.w.localStorage.setItem(LK,JSON.stringify({...x.ls(LK),bday:v}))}
  else if(p<.94){q20++;log.push(w+" qada");const l=x.ls(LK)||{};x.w.localStorage.setItem(LK,JSON.stringify({...l,makeup:(l.makeup|0)+20,qadaRegistered:(l.qadaRegistered|0)+20}))}
  else {log.push(w+" focus");await x.focus()} }catch(e){log.push("ERR "+e.message)}
  if(r()<.5) await wait(Math.floor(r()*1000)); }
 c.offline=false;c.loseReply=false; for(let i=0;i<3;i++){await a.focus();await a.sync();await b.focus();await b.sync()} await a.focus();
 const bad=[];const norm=x=>x.items().map(t=>t).sort().join("|"); if(norm(a)!==norm(b)) bad.push(["lists differ",a.items(),b.items()]);
 for(const x of d){const done=new Set((x.ls("todo-app-archive-v1")||[]).filter(q=>/on-time|late/.test(q.status)&&R[q.prayer]).map(q=>q.date+q.prayer+""));let sum=0;for(const k of done)sum+=R[k.slice(10)];const l=x.ls(LK)||{};if((l.onTime|0)+(l.makeup|0)!==sum+q20*20)bad.push(["ledger",l.onTime,l.makeup,"expected",sum]);}
 for(const t of added) if(!deleted.has(t)&&!a.items().some(q=>q.includes(t))) bad.push(["lost",t]); for(const t of deleted) if(a.items().some(q=>q.includes(t))) bad.push(["back",t]);
 if((a.ls(LK)||{}).bday!==(b.ls(LK)||{}).bday) bad.push(["bday differs"]);
 const k=c.n; for(let i=0;i<2;i++){await a.focus();await a.sync();await b.focus();await b.sync()} if(c.n!==k) bad.push(["still saving",k,c.n]);
 const e=[...a.errors,...b.errors].filter(x=>!/not implemented|Could not load|Failed to fetch|reply lost|save failed/i.test(x)); if(e.length) bad.push(["errors",e.slice(0,3)]);
 a.close();b.close(); return {seed,bad,log};}
const res=await Promise.all(Array.from({length:N},(_,i)=>run(base+i)));
for(const x of res) if(x.bad.length) console.log(x.seed,JSON.stringify(x.bad),"\n  ",x.log.join(", ")); console.log("fuzz from",base,":",res.filter(x=>!x.bad.length).length,"of",N,"ok"); process.exit(0);
