// Real installed Chromium + existing synthetic React replay; no live site,
// new dependencies, external network, sandbox bypass or visual acceptance.
import {spawn} from "node:child_process";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {pathToFileURL,fileURLToPath} from "node:url";
import path from "node:path";
import {exportPreview} from "./preview-ui.mjs";
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,code,timeout=10000){
 const end=Date.now()+timeout;
 do{const value=await fn();if(value)return value;await pause(100)}while(Date.now()<end);
 throw Error(code);
}
async function connect(url){
 if(!/^ws:\/\/127\.0\.0\.1:[0-9]+\/devtools\/page\/[A-Za-z0-9-]+$/.test(url))throw Error("INTERACTION_LOCAL_SOCKET_REQUIRED");
 const ws=new WebSocket(url),pending=new Map();let seq=0;
 const close=()=>{for(const x of pending.values()){clearTimeout(x.timer);x.reject(Error("INTERACTION_SOCKET_CLOSED"))}pending.clear()};
 ws.addEventListener("close",close);
 ws.addEventListener("message",event=>{
  try{const data=JSON.parse(event.data),x=pending.get(data.id);if(!x)return;pending.delete(data.id);clearTimeout(x.timer);if(data.error)x.reject(Error("INTERACTION_CDP_ERROR"));else x.resolve(data.result)}catch{close()}
 });
 await until(()=>ws.readyState===WebSocket.OPEN,"INTERACTION_SOCKET_NOT_OPEN");
 return {close:()=>ws.close(),call(method,params={}){
  return new Promise((resolve,reject)=>{
   const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("INTERACTION_CDP_TIMEOUT"))},10000);
   pending.set(id,{resolve,reject,timer});
   try{ws.send(JSON.stringify({id,method,params}))}catch{clearTimeout(timer);pending.delete(id);reject(Error("INTERACTION_SOCKET_SEND"))}
  });
 }};
}
export async function browserInteraction(browser){
 if(typeof browser!=="string"||!path.isAbsolute(browser)||browser.length>1024)throw Error("INTERACTION_BROWSER_PATH_INVALID");
 const profile=await mkdtemp(path.join(tmpdir(),"hae-ui-interaction-")),dirs=[];
 const child=spawn(browser,["--headless","--disable-gpu","--disable-background-networking","--disable-component-update","--disable-default-apps","--disable-extensions","--disable-sync","--no-first-run","--no-default-browser-check","--host-resolver-rules=MAP * ~NOTFOUND","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore",windowsHide:true});
 let connection,spawnFailed=false;child.on("error",()=>{spawnFailed=true});
 const cases=[];
 try{
  const port=await until(async()=>{if(spawnFailed||child.exitCode!==null)throw Error("INTERACTION_BROWSER_EXITED");try{const raw=await readFile(path.join(profile,"DevToolsActivePort"),"utf8"),p=raw.split("\n")[0];return /^[0-9]{1,5}$/.test(p)&&+p>0&&+p<65536?p:null}catch{return null}},"INTERACTION_PORT_NOT_READY");
  const list=await (await fetch("http://127.0.0.1:"+port+"/json/list",{signal:AbortSignal.timeout(5000),redirect:"error"})).json();
  const page=list.find(x=>x.type==="page"&&x.url==="about:blank");
  connection=await connect(page?.webSocketDebuggerUrl?.replace("ws://localhost:","ws://127.0.0.1:")??"");
  const c=connection.call.bind(connection),ev=async expression=>{
   const x=await c("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
   if(x.exceptionDetails)throw Error("INTERACTION_SCRIPT_EXCEPTION");
   return x.result?.value;
  };
  const contains=(selector,content)=>ev("Boolean(document.querySelector("+JSON.stringify(selector)+")?.textContent.includes("+JSON.stringify(content)+"))");
  const waitText=async(selector,content,code)=>{
   try{return await until(()=>contains(selector,content),code)}
   catch(e){
    // This browser only sees generated, fictional local fixtures. Keep
    // diagnostics bounded, omit opaque references and any path or URL.
    const observed=await ev("({issue:document.querySelector('[aria-labelledby=issue-heading]')?.innerText?.slice(0,500),alerts:Array.from(document.querySelectorAll('#root [role=alert]')).map(x=>x.innerText.slice(0,200)).slice(0,4),focus:document.activeElement?.tagName,busy:document.querySelector('#root main')?.getAttribute('aria-busy')})").catch(()=>null);
    console.error("CG_LOCAL_FIXTURE_DIAGNOSTIC:"+JSON.stringify({code,observed}).replace(/[a-f0-9]{64}/g,"[fixture-ref]"));
    throw e;
   }
  };
  const buttonExpr=label=>"Array.from(document.querySelectorAll('#root button')).find(b=>b.textContent.trim()==="+JSON.stringify(label)+")";
  async function activate(label,keyboard=false){
   const selector=buttonExpr(label);
   await until(()=>ev("Boolean("+selector+"&&!"+selector+".disabled)"),"INTERACTION_BUTTON_NOT_READY");
   if(keyboard){
    await ev("("+selector+").focus()");
    if(!await ev("document.activeElement===("+selector+")"))throw Error("INTERACTION_FOCUS_FAILED");
    await c("Page.bringToFront");
    await c("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:"\r",unmodifiedText:"\r"});
    await c("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
   }else await ev("("+selector+").click()");
  }
  async function navigate(dir,view,width,height){
   const url=pathToFileURL(path.join(dir,view,"index.html")).href;
   await c("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
   await c("Page.navigate",{url});
   await until(()=>ev("location.href==="+JSON.stringify(url)+"&&document.readyState==='complete'&&!!document.querySelector('#root h1')"),"INTERACTION_PAGE_NOT_READY");
   await waitText("body","LOCAL SYNTHETIC PREVIEW","INTERACTION_BANNER_MISSING");
  }
  async function noOverflow(){
   if(!await ev("document.documentElement.scrollWidth<=window.innerWidth+2"))throw Error("INTERACTION_PAGE_OVERFLOW");
  }
  for(const scenario of ["stable","changed","conflict","denied"]){
   const dir=await exportPreview(scenario);dirs.push(dir);
   await navigate(dir,"issue",420,900);
   await activate("Read Jira",true);
   if(scenario==="denied"){
    await waitText("#root","Current user access could not be verified","INTERACTION_DENIAL_NOT_VISIBLE");
    cases.push({scenario,view:"issue",checks:["KEYBOARD_READ","DENIAL_VISIBLE"]});continue;
   }
   await waitText("#root","Synthetic release decision","INTERACTION_ISSUE_NOT_VISIBLE");
   await activate("Preview review");
   await waitText("#root",scenario==="conflict"?"CLAIM_CONFLICT":"ALLOW_PREVIEW","INTERACTION_POLICY_NOT_VISIBLE");
   if(scenario==="conflict"){
    cases.push({scenario,view:"issue",checks:["KEYBOARD_READ","CONFLICT_VISIBLE"]});continue;
   }
   await activate("Save fresh review");
   const original=await until(()=>ev("document.querySelector('#saved-id')?.value.match(/^[a-f0-9]{64}$/)?.[0]??null"),"INTERACTION_REVIEW_ID_MISSING");
   await activate("Recheck saved review");
   if(scenario==="changed")await waitText("#saved-workspace","Saved review invalidated","INTERACTION_STALE_NOT_VISIBLE");
   await activate("Inspect saved graph and receipts");
   await waitText('[aria-label="Decision Delta"]',scenario==="changed"?"FRESH REVIEW REQUIRED":"Decision Delta","INTERACTION_DELTA_NOT_VISIBLE");
   await noOverflow();
   if(scenario==="changed"){
    await activate("Revalidate affected checks and create new draft");
    await until(()=>ev("document.querySelector('#saved-id')?.value!=="+JSON.stringify(original)+"&&/^[a-f0-9]{64}$/.test(document.querySelector('#saved-id')?.value??'')"),"INTERACTION_REVALIDATION_ID_NOT_CHANGED");
    await waitText("#root","fresh approval required","INTERACTION_REVALIDATION_NOTICE_MISSING");
   }
   cases.push({scenario,view:"issue",checks:["KEYBOARD_READ","PREVIEW","SAVE","RECHECK","DECISION_DELTA","NO_PAGE_OVERFLOW",...(scenario==="changed"?["NEW_REVIEW_ID","FRESH_APPROVAL_NOTICE"]:[])]});
   if(scenario==="changed"){
    await navigate(dir,"project",1280,960);
    await activate("Load project overview",true);
    await waitText("#root","Showing 3 of 3 visible sampled reviews","INTERACTION_PROJECT_ROWS_NOT_VISIBLE");
    await ev("Array.from(document.querySelectorAll('.sample-indicators button')).find(b=>b.textContent.includes('Verified historical report')).click()");
    await waitText("#root","Showing 0 of 3 visible sampled reviews","INTERACTION_PROJECT_FILTER_FAILED");
    await noOverflow();
    cases.push({scenario,view:"project",checks:["KEYBOARD_LOAD","THREE_ROWS","REPORT_FILTER_EMPTY","NO_PAGE_OVERFLOW"]});
   }
  }
  const judgeDir=await exportPreview("stable",{judgeRecovery:true});dirs.push(judgeDir);
  await navigate(judgeDir,"issue",420,900);
  const judgeSection='[aria-label="Synthetic judge enrollment"]';
  await until(()=>ev("Boolean(document.querySelector('#judge-grant'))"),"INTERACTION_JUDGE_ENROLLMENT_MISSING");
  const lookup="a".repeat(64),grant=JSON.stringify({grant:{nonce:lookup},signature:"synthetic-ui-fixture"});
  await ev("document.querySelector('#judge-grant').focus()");
  await c("Input.insertText",{text:grant});
  await activate("Submit exact signed grant");
  await waitText(judgeSection,"Enrollment outcome unknown","INTERACTION_JUDGE_UNKNOWN_NOT_VISIBLE");
  const recovered=await ev("({nonce:document.querySelector('#judge-nonce')?.value,grant:document.querySelector('#judge-grant')?.value})");
  if(recovered?.nonce!==lookup||recovered?.grant!=="")throw Error("INTERACTION_JUDGE_REFERENCE_LOST");
  await activate("Verify and open workbench",true);
  await waitText(judgeSection,"JUDGE_ENROLLMENT_UNKNOWN","INTERACTION_JUDGE_VERIFY_NOT_VISIBLE");
  if(!await ev("Boolean(document.querySelector('#judge-nonce'))&&document.querySelector('#judge-nonce').value==="+JSON.stringify(lookup)))throw Error("INTERACTION_JUDGE_REFERENCE_LOST");
  await noOverflow();
  cases.push({scenario:"judge-recovery",view:"issue",checks:["LOST_RESPONSE_VISIBLE","EXACT_NONCE_RETAINED","GRANT_CLEARED","EXPLICIT_VERIFY_NO_ACTIVATION","NO_PAGE_OVERFLOW"]});
  return {ok:true,scope:"LOCAL_SYNTHETIC_REPLAY_INTERACTIONS_ONLY",cases,live_forge:"NOT_RUN",reference_comparison:"NOT_RUN",independent_ux:"NOT_RUN"};
 }finally{
  connection?.close();child.kill();
  await until(()=>spawnFailed||child.exitCode!==null||child.signalCode!==null,"INTERACTION_BROWSER_CLEANUP",5000).catch(()=>child.kill("SIGKILL"));
  for(const dir of dirs)await rm(dir,{recursive:true,force:true});
  await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});
 }
}
async function main(args){
 if(args.length!==2||args[0]!=="--browser")return 2;
 try{console.log("CG_LOCAL_BROWSER_INTERACTION:"+JSON.stringify(await browserInteraction(args[1])));return 0}
 catch(e){console.error("CG_LOCAL_BROWSER_INTERACTION_FAILED:"+(/^[A-Z_]+$/.test(e?.message??"")?e.message:"UNKNOWN"));return 1}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).then(code=>{process.exitCode=code});
