// Real installed Chromium + existing synthetic React replay; no live site,
// new dependencies, external network, sandbox bypass or visual acceptance.
import {spawn} from "node:child_process";
import {mkdtemp,rm,readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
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
export async function browserInteraction(browser,{captureDir=null,initialSmoke=null}={}){
 if(typeof browser!=="string"||!path.isAbsolute(browser)||browser.length>1024)throw Error("INTERACTION_BROWSER_PATH_INVALID");
 const profile=await mkdtemp(path.join(tmpdir(),"hae-ui-interaction-")),dirs=[];
 const child=spawn(browser,["--headless=new","--disable-gpu","--disable-background-networking","--disable-component-update","--disable-default-apps","--disable-extensions","--disable-sync","--no-first-run","--no-default-browser-check","--host-resolver-rules=MAP * ~NOTFOUND","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore",windowsHide:true});
 let connection,spawnFailed=false;child.on("error",()=>{spawnFailed=true});
 const cases=[],captures=[];
 if(captureDir!==null&&(!path.isAbsolute(captureDir)||captureDir.length>1024))throw Error("INTERACTION_CAPTURE_PATH_INVALID");
 try{
  const port=await until(async()=>{// Windows Edge may relaunch itself with this private profile and exit zero.
  if(spawnFailed||child.signalCode!==null||(child.exitCode!==null&&child.exitCode!==0)){console.error("Browser startup failed",child.exitCode,child.signalCode);throw Error("INTERACTION_BROWSER_EXITED")}try{const raw=await readFile(path.join(profile,"DevToolsActivePort"),"utf8"),p=raw.split("\n")[0];return /^[0-9]{1,5}$/.test(p)&&+p>0&&+p<65536?p:null}catch{return null}},"INTERACTION_PORT_NOT_READY");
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
  async function enterFocused(){
   await c("Page.bringToFront");
   await c("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:"\r",unmodifiedText:"\r"});
   await c("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
  }
  async function activate(label,keyboard=false){
   const selector=buttonExpr(label);
   await until(()=>ev("Boolean("+selector+"&&!"+selector+".disabled)"),"INTERACTION_BUTTON_NOT_READY");
   if(keyboard){
    await ev("("+selector+").focus()");
    if(!await ev("document.activeElement===("+selector+")"))throw Error("INTERACTION_FOCUS_FAILED");
    await enterFocused();
   }else await ev("("+selector+").click()");
  }
  async function navigate(dir,view,width,height){
   const url=pathToFileURL(path.join(dir,view,"index.html")).href;
   await c("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
   await c("Page.navigate",{url});
   await until(()=>ev("location.href==="+JSON.stringify(url)+"&&document.readyState==='complete'&&!!document.querySelector('#root h1')"),"INTERACTION_PAGE_NOT_READY");
   await waitText("body","LOCAL SYNTHETIC PREVIEW","INTERACTION_BANNER_MISSING");
   await until(()=>ev(`(()=>{const art=document.querySelector('.haechi-hero-art');return art?.complete&&art.naturalWidth===1672&&art.naturalHeight===941&&art.getAttribute('src')==='./haechi-guardian.jpg'})()`),"INTERACTION_LOCAL_HERO_ART_NOT_LOADED");
  }
  async function noOverflow(){
   if(!await ev("document.documentElement.scrollWidth<=window.innerWidth+2"))throw Error("INTERACTION_PAGE_OVERFLOW");
  }
  if(initialSmoke){
   const dir=await exportPreview("changed");dirs.push(dir);
   for(const [view,width,height] of [["issue",420,900],["project",1280,960]]){
    await navigate(dir,view,width,height);
    const html=await ev("document.documentElement.outerHTML");
    const png=await c("Page.captureScreenshot",{format:"png",captureBeyondViewport:false,fromSurface:true});
    initialSmoke(view,width,height,html,Buffer.from(png.data,"base64"));
   }
   return await c("Browser.getVersion");
  }
  if(captureDir)await mkdir(captureDir,{recursive:false});
  async function capture(scenario,view,width,height,selector,suffix=""){
   if(!captureDir)return;
   await c("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
   await ev("(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return true})()");
   const found=await ev("Boolean(document.querySelector("+JSON.stringify(selector)+"))");
   if(!found)throw Error("INTERACTION_CAPTURE_TARGET_MISSING");
   if(view==="issue"&&selector===".trustflow-draft"&&width>=1000&&await ev("Boolean(document.querySelector('.trustflow-proof .graph-scroll svg'))")){
    const all="Array.from(document.querySelectorAll('.trustflow-proof button')).find(b=>b.textContent.trim()==='Fit all')";
    await until(()=>ev("Boolean("+all+"&&!"+all+".disabled)"),"INTERACTION_FIT_ALL_CONTROL_MISSING");
    await ev("("+all+").click()");
    const readAll=()=>ev(`(()=>{const el=document.querySelector('.trustflow-proof .graph-scroll'),svg=el.querySelector('svg'),style=getComputedStyle(el),w=el.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),h=el.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom),box=svg.viewBox.baseVal,expected=Math.max(25,Math.min(100,Math.floor(Math.min(w/box.width,h/box.height)*100)));return {expected,actual:Math.round(svg.getBoundingClientRect().width/box.width*100),pressed:el.closest('.graph-explorer').querySelector('.zoom-controls [aria-pressed="true"]')?.textContent==='Fit all',lanes:svg.querySelectorAll('.graph-lane').length,distinctX:new Set([...svg.querySelectorAll('.graph-node rect')].map(n=>n.getAttribute('x'))).size}})()`);
    await until(async()=>{const state=await readAll();return state.pressed&&state.actual===state.expected&&state.lanes>0&&state.lanes===state.distinctX},"INTERACTION_FIT_ALL_OR_LANES_MISMATCH",3000);
    const fit="Array.from(document.querySelectorAll('.trustflow-proof button')).find(b=>b.textContent.trim()==='Fit width')";
    await until(()=>ev("Boolean("+fit+"&&!"+fit+".disabled)"),"INTERACTION_FIT_CONTROL_MISSING");
    await ev("("+fit+").click()");
    await ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
     const readFit=()=>ev(`(()=>{const el=document.querySelector('.trustflow-proof .graph-scroll'),svg=el.querySelector('svg'),style=getComputedStyle(el),available=el.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),original=svg.viewBox.baseVal.width,expected=Math.max(25,Math.min(100,Math.floor(Math.max(1,available)/original*100)));return {available,original,expected,actual:Math.round(svg.getBoundingClientRect().width/original*100),pressed:el.closest('.graph-explorer').querySelector('.zoom-controls [aria-pressed="true"]')?.textContent==='Fit width'}})()`);
     try{await until(async()=>{const state=await readFit();return state.pressed&&state.actual===state.expected},"INTERACTION_FIT_WIDTH_MISMATCH",3000)}
     catch(error){console.error("CG_LOCAL_FIT_DIAGNOSTIC:"+JSON.stringify({scenario,width,height,...await readFit()}));throw error}
   }
   const scrollTarget=selector===".trustflow-draft"&&width<1000?".trustflow-proof":selector;
   if(selector===".issue-shell"||selector===".shell")await ev("window.scrollTo(0,0)");
   else await ev("document.querySelector("+JSON.stringify(scrollTarget)+").scrollIntoView({block:'start',behavior:'instant'})");
   if(scenario==="judge-window")await ev("window.scrollBy(0,-95)");
   await ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
   await noOverflow();
   const metrics=await ev(`(()=>{const rect=s=>{const el=document.querySelector(s);if(!el)return null;const b=el.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),width:Math.round(b.width),height:Math.round(b.height),scrollWidth:el.scrollWidth}};const grid=document.querySelector('.trustflow-draft-grid');return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,scrollWidth:document.documentElement.scrollWidth,columns:grid?getComputedStyle(grid).gridTemplateColumns:null,plan:rect('.trustflow-plan'),proof:rect('.trustflow-proof'),evidence:rect('.trustflow-evidence'),graph:rect('.trustflow-proof .graph-scroll'),theme:getComputedStyle(document.documentElement).colorScheme}})()`);
   if(metrics.viewport[0]!==width||metrics.viewport[1]!==height||metrics.dpr!==1)throw Error("INTERACTION_CAPTURE_VIEWPORT_MISMATCH");
   if(metrics.theme!=="light")throw Error("INTERACTION_HAECHI_THEME_MISSING");
   if(view==="issue"&&selector===".issue-shell"){
    metrics.desktopRail=await ev(`(()=>{const rail=document.querySelector('.journey-guide'),banner=document.querySelector('.haechi-hero');return !!rail&&!!banner&&getComputedStyle(rail).position==='sticky'&&rail.getBoundingClientRect().right<document.querySelector('.console-body').getBoundingClientRect().left&&banner.getBoundingClientRect().bottom<=rail.getBoundingClientRect().top+1})()`);
    if(!await ev("Array.from(document.querySelectorAll('.rail-modules a')).filter(a=>a.getClientRects().length).length===5"))throw Error("INTERACTION_MODULES_NOT_VISIBLE");
    if(metrics.desktopRail!==(width>=1260))throw Error("INTERACTION_HAECHI_RAIL_LAYOUT_INVALID");
    if(!await ev(`Array.from(document.querySelectorAll('.journey-guide a')).every(link=>document.querySelector(link.hash))`))throw Error("INTERACTION_WORKBENCH_LINK_TARGET_MISSING");
   }
   if(view==="issue"&&selector===".trustflow-draft"){const expected=width>=1380?3:width>=1000?2:1;if(!metrics.columns||metrics.columns.trim().split(/\s+/).length!==expected)throw Error("INTERACTION_CAPTURE_GRID_MISMATCH")}
   if(view==="issue"&&selector===".trustflow-draft"){
    const priority=await ev(`(()=>{const p=document.querySelector('.trustflow-evidence .policy-priority'),chip=p?.querySelector('.status-chip'),source=document.querySelector('.trustflow-evidence .source-grid'),plan=document.querySelector('.trustflow-plan .operation-flow');if(!p||!chip||!plan)return null;const bounds=p.getBoundingClientRect();return {decision:chip.textContent.trim(),top:bounds.top,bottom:bounds.bottom,sourceTop:source?.getBoundingClientRect().top??null,operationsFit:[...plan.querySelectorAll('li>div')].every(el=>el.scrollWidth<=el.clientWidth+2)}})()`);
    if(!priority||!priority.decision||!priority.operationsFit||(priority.sourceTop!==null&&priority.bottom>priority.sourceTop+2))throw Error("INTERACTION_POLICY_PRIORITY_INVALID");
    if(width>=1380&&(priority.top<0||priority.bottom>height))throw Error("INTERACTION_POLICY_ABOVE_FOLD_MISSING");
    metrics.policyPriority=priority;
    const draftNav=await ev(`(()=>{const nav=document.querySelector('.draft-jumps'),reason=document.querySelector('.draft-policy-summary');if(!nav||!reason)return null;const a=nav.getBoundingClientRect(),b=reason.getBoundingClientRect();return {navTop:a.top,navRight:a.right,navBottom:a.bottom,reasonLeft:b.left,reasonTop:b.top,reasonBottom:b.bottom,targetsFit:[...nav.querySelectorAll('a')].every(el=>el.getBoundingClientRect().height>=43.5)}})()`);
    if(!draftNav||!draftNav.targetsFit)throw Error("INTERACTION_DRAFT_NAV_TARGETS_INVALID");
    if(width>=1380&&(Math.abs(draftNav.navTop-draftNav.reasonTop)>2||draftNav.navRight>draftNav.reasonLeft+2))throw Error("INTERACTION_DESKTOP_DRAFT_NAV_ROW_INVALID");
    if(width<1380&&draftNav.navBottom>draftNav.reasonTop+2)throw Error("INTERACTION_NARROW_DRAFT_NAV_ORDER_INVALID");
    metrics.draftNav=draftNav;
    // Record actual platform glyph providers rather than treating fonts.ready
    // as proof of Korean glyph coverage. CDP support differs by browser.
    try {
     await c("DOM.enable");await c("CSS.enable");
     const doc=await c("DOM.getDocument",{depth:0});
     const node=await c("DOM.querySelector",{nodeId:doc.root.nodeId,selector:".draft-heading [lang=ko]"});
     if(!node.nodeId)throw Error("KOREAN_SAMPLE_MISSING");
     const result=await c("CSS.getPlatformFontsForNode",{nodeId:node.nodeId});
     metrics.koreanFontProviders={status:"OBSERVED_NOT_GLYPH_CERTIFIED",fonts:(result.fonts??[]).slice(0,12).map(x=>({familyName:String(x.familyName).slice(0,100),glyphCount:x.glyphCount}))};
    }catch{metrics.koreanFontProviders={status:"NOT_RUN_CDP_UNAVAILABLE"}}


   }
   const raw=await c("Page.captureScreenshot",{format:"png",captureBeyondViewport:false,fromSurface:true});
   const bytes=Buffer.from(raw.data??"","base64");
   if(bytes.length<33||bytes.length>8*1024*1024||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||bytes.readUInt32BE(16)!==width||bytes.readUInt32BE(20)!==height)throw Error("INTERACTION_CAPTURE_PNG_INVALID");
   const file=scenario+"-"+view+"-"+width+"x"+height+suffix+".png";
   await writeFile(path.join(captureDir,file),bytes,{flag:"wx"});
   captures.push({file,scenario,view,width,height,sha256:createHash("sha256").update(bytes).digest("hex"),metrics,scope:"LOCAL_SYNTHETIC_REPLAY_ONLY"});
  }
  for(const scenario of ["stable","changed","conflict","denied"]){
   const dir=await exportPreview(scenario);dirs.push(dir);
   await navigate(dir,"issue",420,900);
   await activate("Read Jira",true);
   if(scenario==="denied"){
    await waitText("#root","Current user access could not be verified","INTERACTION_DENIAL_NOT_VISIBLE");
    await capture(scenario,"issue",420,900,".shell");
    cases.push({scenario,view:"issue",checks:["KEYBOARD_READ","DENIAL_VISIBLE"]});continue;
   }
   await waitText("#root","Synthetic release decision","INTERACTION_ISSUE_NOT_VISIBLE");
   if(scenario==="stable"){
    const sourceDetails="document.querySelector('.issue-sources')";
    await ev(`(${sourceDetails}).querySelector('summary').focus()`);
    await enterFocused();
    await until(()=>ev(`(${sourceDetails}).open&&(${sourceDetails}).querySelectorAll('button').length===2`),"INTERACTION_ISSUE_SOURCES_NOT_REACHABLE");
    await enterFocused();
    await ev(`document.querySelector('.journey-rail a[href="#review-workspace"]').focus()`);
    await enterFocused();
    await until(()=>ev(`location.hash==="#review-workspace"&&document.activeElement?.id==="review-workspace"`),"INTERACTION_WORKBENCH_KEYBOARD_NAVIGATION_FAILED");
   }
   await activate("Preview review");
   await waitText("#root",scenario==="conflict"?"CLAIM_CONFLICT":"ALLOW_PREVIEW","INTERACTION_POLICY_NOT_VISIBLE");
   if(captureDir){
    if(scenario==="conflict"){
     const choice="Array.from(document.querySelectorAll(\'.workflow-choice\')).find(b=>b.querySelector(\'strong\')?.textContent===\'Coordinate incident\')";
     await until(()=>ev("Boolean("+choice+"&&!"+choice+".disabled)"),"INTERACTION_INCIDENT_CHOICE_MISSING");
     await ev("("+choice+").click()");
     await activate("Preview review");
     await waitText("#root","CLAIM_CONFLICT","INTERACTION_INCIDENT_CONFLICT_NOT_VISIBLE");
     await until(()=>ev("Boolean(document.querySelector(\'[aria-label=\\\"Incident coordination assessment\\\"]\'))"),"INTERACTION_INCIDENT_ASSESSMENT_MISSING");
    }
    await capture(scenario,"issue",1672,941,".trustflow-draft");
    if(scenario==="conflict"){
     await waitText(".review-brief","Sources disagree","INTERACTION_GUIDE_MISSING");
     await ev("document.querySelector('.review-brief a').click()");
     await until(()=>ev("document.querySelector('#draft-claims').open"),"INTERACTION_CLAIMS_NOT_OPEN");
     await ev("document.querySelector('#draft-claims').open=false");
    }
    if(scenario==="conflict"){
     await capture(scenario,"issue",1672,941,".issue-shell","-workspace");
     await capture(scenario,"issue",1100,900,".trustflow-draft");
     await activate("All evidence");
     await activate("Conflict paths");
     await capture(scenario,"issue",420,900,".trustflow-draft");
     await capture(scenario,"issue",420,900,".issue-shell","-workspace");
    }
    await c("Emulation.setDeviceMetricsOverride",{width:420,height:900,deviceScaleFactor:1,mobile:false});
    await ev("window.scrollTo(0,0)");
   }
   if(scenario==="conflict"){
    const evidence=await ev(`(()=>{const root=document.querySelector(".trustflow-evidence"),summary=root?.querySelector(".evidence-conflict-summary"),source=root?.querySelector(".source-card"),details=source?.querySelector(".source-metadata");return {conflicts:summary?.querySelectorAll("li").length??0,values:summary?.querySelectorAll(".conflict-values span").length??0,link:summary?.querySelector("a")?.getAttribute("href"),target:!!document.querySelector("#draft-claims"),observation:!!source?.querySelector(".source-observation")?.textContent,metadata:!!details&&!details.open&&details.textContent.includes("Freshness deadline")&&details.textContent.includes("Version")}})()`);
    if(!evidence.conflicts||!evidence.values||evidence.link!=="#draft-claims"||!evidence.target||!evidence.observation||!evidence.metadata)throw Error("INTERACTION_EVIDENCE_INSPECTOR_MISSING");
    await ev('document.querySelector(".trustflow-evidence .source-metadata summary").click()');
    await until(()=>ev('Boolean(document.querySelector(".trustflow-evidence .source-metadata[open]"))'),"INTERACTION_SOURCE_METADATA_UNAVAILABLE");
    const graphView=()=>ev(`(()=>{const g=document.querySelector(".trustflow-proof .graph-explorer"),buttons=g?.querySelectorAll(".graph-view-switch button"),count=g?.querySelectorAll(".graph-node").length;return {focused:g?.classList.contains("conflict-focus"),count,active:[...buttons??[]].filter(b=>b.getAttribute("aria-pressed")==="true").map(b=>b.textContent),tableCount:document.querySelectorAll(".trustflow-proof table tbody tr").length}})()`);
    const labels=await ev(`Array.from(document.querySelectorAll(".trustflow-proof .graph-node")).map(n=>({title:n.querySelector(".node-kind")?.textContent,value:n.querySelector(".node-value")?.textContent}))`);
    if(!labels.some(n=>n.title==="Reported owner"&&n.value==="TEAM1")||!labels.some(n=>n.title==="Reported owner"&&n.value==="TEAM2")||!labels.some(n=>n.title==="Ownership check"&&n.value==="CONFLICT FOUND"))throw Error("INTERACTION_GRAPH_VALUE_LABELS_MISSING");
    const initial=await graphView();
    if(!initial.focused||!initial.count||initial.active[0]!=="Conflict paths"||!initial.tableCount)throw Error("INTERACTION_CONFLICT_FOCUS_MISSING");
    await activate("All evidence",true);
    await until(async()=>{const v=await graphView();return !v.focused&&v.count>initial.count&&v.tableCount===initial.tableCount&&v.active[0]==="All evidence"},"INTERACTION_FULL_EVIDENCE_MISSING");
    await activate("Conflict paths",true);
    await until(async()=>{const v=await graphView();return v.focused&&v.count===initial.count&&v.tableCount===initial.tableCount&&v.active[0]==="Conflict paths"},"INTERACTION_CONFLICT_FOCUS_RESTORE_FAILED");
    const readableZoom=()=>ev(`(()=>{const el=document.querySelector('.trustflow-proof .graph-scroll'),svg=el.querySelector('svg');return svg.getBoundingClientRect().width===svg.viewBox.baseVal.width&&el.scrollWidth>el.clientWidth})()`);
    await until(readableZoom,"INTERACTION_NARROW_DIAGRAM_LABELS_NOT_ACTUAL_SIZE");
    await activate("Fit width",true);
    await until(async()=>!await readableZoom(),"INTERACTION_NARROW_DIAGRAM_FIT_WIDTH_FAILED");
    const selectedLabel=await ev(`(()=>{const graph=document.querySelector(".trustflow-proof"),next=graph?.querySelector(".graph-node:not(.selected)");if(!next)return null;next.dispatchEvent(new MouseEvent("click",{bubbles:true}));return next.querySelector("title")?.textContent??null})()`);
    if(!selectedLabel)throw Error("INTERACTION_GRAPH_SELECTION_MISSING");
    await until(()=>ev(`(()=>{const graph=document.querySelector(".trustflow-proof"),label=graph?.querySelector(".graph-selection strong")?.textContent,detail=graph?.querySelector(".node-inspector h4")?.textContent,title=graph?.querySelector(".graph-node.selected title")?.textContent;return Boolean(label&&label===detail&&title===${JSON.stringify(selectedLabel)})})()`),"INTERACTION_GRAPH_SELECTION_MISMATCH");
    await activate("Inspect selected node",true);
    await until(()=>ev(`(()=>{const p=document.querySelector(".trustflow-proof .node-inspector"),r=p?.getBoundingClientRect();return Boolean(p&&r&&document.activeElement===p&&r.top<innerHeight&&r.bottom>0)})()`),"INTERACTION_GRAPH_INSPECTOR_FOCUS_FAILED");
    // Real keyboard activation of the draft policy jump at narrow width.
    const jump="document.querySelector('.draft-jumps a[href=\"#draft-policy\"]')";
    if(!await ev(`(()=>{const a=${jump},p=document.querySelector("#draft-policy"),summary=document.querySelector(".draft-policy-summary");return Boolean(a&&p&&summary?.textContent.includes("CLAIM_CONFLICT")&&p.textContent.includes("CLAIM_CONFLICT")&&a.getBoundingClientRect().height>=44)})()`))throw Error("INTERACTION_DRAFT_POLICY_JUMP_MISSING");
    await ev(`(${jump}).focus()`);
    await enterFocused();
    await until(()=>ev(`(()=>{const p=document.querySelector("#draft-policy"),r=p.getBoundingClientRect();return location.hash==="#draft-policy"&&document.activeElement===p&&r.top>=0&&r.top<innerHeight})()`),"INTERACTION_DRAFT_POLICY_JUMP_FAILED");
    await noOverflow();
    await c("Emulation.setDeviceMetricsOverride",{width:320,height:850,deviceScaleFactor:1,mobile:false});
    await noOverflow();
    cases.push({scenario,view:"issue",checks:["KEYBOARD_READ","CONFLICT_VISIBLE","AUTHORIZED_GRAPH_VALUE_LABELS","CONFLICT_FOCUS_FULL_TOGGLE","NARROW_ACTUAL_SIZE_AND_FIT_WIDTH","GRAPH_SELECTION_SYNC","KEYBOARD_GRAPH_DETAILS","KEYBOARD_POLICY_JUMP","320PX_NO_PAGE_OVERFLOW"]});continue;
   }
   await activate("Save fresh review");
   const original=await until(()=>ev("document.querySelector('#saved-id')?.value.match(/^[a-f0-9]{64}$/)?.[0]??null"),"INTERACTION_REVIEW_ID_MISSING");
   await activate("Recheck saved review");
   if(scenario==="changed")await waitText("#saved-workspace","Saved review invalidated","INTERACTION_STALE_NOT_VISIBLE");
   if(scenario==="changed"){
     await waitText(".change-signal","Review invalidated","INTERACTION_SIGNAL_MISSING");
     await capture(scenario,"issue",1672,941,".change-signal","-impact");
    }
    await activate("Inspect saved graph and receipts");
   await waitText('[aria-label="Decision Delta"]',scenario==="changed"?"FRESH REVIEW REQUIRED":"Decision Delta","INTERACTION_DELTA_NOT_VISIBLE");
   await noOverflow();
   if(scenario==="changed"){
    await activate("Revalidate affected checks and create new draft");
    await until(()=>ev("document.querySelector('#saved-id')?.value!=="+JSON.stringify(original)+"&&/^[a-f0-9]{64}$/.test(document.querySelector('#saved-id')?.value??'')"),"INTERACTION_REVALIDATION_ID_NOT_CHANGED");
    await waitText("#root","fresh approval required","INTERACTION_REVALIDATION_NOTICE_MISSING");
   }
   if(scenario==="stable"){
    const prepare=buttonExpr("Prepare demo comment");
    await until(()=>ev(`Boolean(${prepare}&&!${prepare}.disabled)`),"INTERACTION_POLICY_REVIEW_COMMENT_NOT_AVAILABLE");
    const completedDir=await exportPreview("stable");dirs.push(completedDir);
    await navigate(completedDir,"issue",420,900);
    await ev(`Array.from(document.querySelectorAll('.workflow-choice')).find(b=>b.querySelector('strong')?.textContent==='Review release').click()`);
    await activate("Save fresh review");
    await until(()=>ev("/^[a-f0-9]{64}$/.test(document.querySelector('#saved-id')?.value??'')"),"INTERACTION_RELEASE_REVIEW_NOT_SAVED");
    await activate("Recheck saved review");
    await waitText("#saved-workspace","HISTORICAL_REPORT_RECEIPT_VERIFIED","INTERACTION_COMPLETED_RELEASE_REPORT_NOT_FOUND");
    await until(()=>ev(`Boolean(${prepare}?.disabled)`),"INTERACTION_COMPLETED_REPORT_COMMENT_STILL_AVAILABLE");
    await waitText("#comment-workspace","This review has finished or was invalidated","INTERACTION_COMMENT_INELIGIBLE_REASON_MISSING");
   }
   cases.push({scenario,view:"issue",checks:["KEYBOARD_READ","PREVIEW","SAVE","RECHECK","DECISION_DELTA","NO_PAGE_OVERFLOW",...(scenario==="changed"?["NEW_REVIEW_ID","FRESH_APPROVAL_NOTICE"]:["KEYBOARD_ISSUE_SOURCES","KEYBOARD_WORKBENCH_NAV","COMPLETED_REPORT_COMMENT_BLOCKED"])]});
   if(scenario==="changed"){
    await navigate(dir,"project",1280,960);
    await activate("Load project overview",true);
    await waitText("#root","Showing 3 of 3 visible sampled reviews","INTERACTION_PROJECT_ROWS_NOT_VISIBLE");
    await capture(scenario,"project",1280,960,".shell");
    await capture(scenario,"project",420,900,".shell");
    await c("Emulation.setDeviceMetricsOverride",{width:320,height:850,deviceScaleFactor:1,mobile:false});
    await noOverflow();
    await ev("Array.from(document.querySelectorAll('.sample-indicators button')).find(b=>b.textContent.includes('Verified historical report')).click()");
    await waitText("#root","Showing 0 of 3 visible sampled reviews","INTERACTION_PROJECT_FILTER_FAILED");
    await noOverflow();
    cases.push({scenario,view:"project",checks:["KEYBOARD_LOAD","THREE_ROWS","REPORT_FILTER_EMPTY","320PX_NO_PAGE_OVERFLOW"]});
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
  const campaignDir=await exportPreview("stable",{judgeRecovery:true,campaign:true});dirs.push(campaignDir);
  await navigate(campaignDir,"issue",360,900);
  await until(()=>ev("Boolean(document.querySelector('#judge-code'))"),"CAMPAIGN_MISSING");
  await noOverflow();
  await waitText("body","Judge sign-in","CAMPAIGN_SIGNIN_MISSING");
  await waitText(judgeSection,"64 characters","CAMPAIGN_FORMAT_MISSING");
  if(await ev("Boolean(document.querySelector('.issue-context'))"))throw Error("CAMPAIGN_PREMATURE_WORKBENCH");
  await capture("judge-window","issue",360,900,judgeSection);
  for(const [action,message] of [["Start today's review","Session outcome unknown"],["Resume today's review","JUDGE_SESSION_NOT_CURRENT"]]){
   await ev("document.querySelector('#judge-code').focus()");
   await c("Input.insertText",{text:"b".repeat(64)});
   await activate(action);
   await waitText(judgeSection,message,"CAMPAIGN_RESPONSE_MISSING");
   if(await ev("document.querySelector('#judge-code').value"))throw Error("CAMPAIGN_CODE_RETAINED");
   await noOverflow();
  }
  cases.push({scenario:"judge-window",view:"issue",checks:["LOST_RESPONSE","RESUME_DENIED","CODE_CLEARED","360PX_NO_PAGE_OVERFLOW"]});
  if(captureDir)await writeFile(path.join(captureDir,"manifest.json"),JSON.stringify({scope:"LOCAL_SYNTHETIC_REPLAY_ONLY",source_sha:process.env.GITHUB_SHA??null,browser:await c("Browser.getVersion"),captures,reference_comparison:"NOT_RUN",live_forge:"NOT_RUN",independent_ux:"NOT_RUN"},null,2),{flag:"wx"});
  return {ok:true,scope:"LOCAL_SYNTHETIC_REPLAY_INTERACTIONS_ONLY",cases,captures:captures.map(x=>({file:x.file,sha256:x.sha256,metrics:x.metrics})),live_forge:"NOT_RUN",reference_comparison:"NOT_RUN",independent_ux:"NOT_RUN"};
 }finally{
  // Close only the browser attached through our newly created private profile.
  if(connection)await connection.call("Browser.close").catch(()=>{});
  connection?.close();
  if(child.exitCode===null&&child.signalCode===null&&!connection)child.kill();
  await until(()=>spawnFailed||child.exitCode!==null||child.signalCode!==null,"INTERACTION_BROWSER_CLEANUP",5000).catch(()=>child.kill("SIGKILL"));
  for(const dir of dirs)await rm(dir,{recursive:true,force:true});
  await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});
 }
}
async function main(args){
 if(![2,4].includes(args.length)||args[0]!=="--browser"||(args.length===4&&args[2]!=="--capture-dir"))return 2;
 try{console.log("CG_LOCAL_BROWSER_INTERACTION:"+JSON.stringify(await browserInteraction(args[1],{captureDir:args[3]??null})));return 0}
 catch(e){console.error("CG_LOCAL_BROWSER_INTERACTION_FAILED:"+(/^[A-Z_]+$/.test(e?.message??"")?e.message:"UNKNOWN"));return 1}
}
if(import.meta.main??(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)))main(process.argv.slice(2)).then(code=>{process.exitCode=code});
