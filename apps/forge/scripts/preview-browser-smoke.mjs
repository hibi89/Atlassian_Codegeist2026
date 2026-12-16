// Optional exploratory browser smoke. Existing installed Chromium only.
// No dependency installation, external URLs, Forge, production, or visual
// acceptance. Build/fixture is separate from deployable manifest resources.
import {spawnSync} from "node:child_process";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {lstatSync} from "node:fs";
import {tmpdir} from "node:os";
import {pathToFileURL,fileURLToPath} from "node:url";
import path from "node:path";
import {createHash} from "node:crypto";
import {exportPreview} from "./preview-ui.mjs";
const cap=8*1024*1024;
function execute(browser,args,timeout=20000){
 const result=spawnSync(browser,args,{encoding:"utf8",timeout,maxBuffer:cap,shell:false,windowsHide:true,stdio:["ignore","pipe","pipe"]});
 if(result.error||result.status!==0||typeof result.stdout!=="string"){
  console.error("CG_LOCAL_BROWSER_PROCESS_FAILURE:"+JSON.stringify({status:result.status,signal:result.signal,error:result.error?.code??null,phase:args.includes("--dump-dom")?"DOM":args.some(a=>a.startsWith("--screenshot="))?"PNG":"VERSION"}));
  throw Error("LOCAL_BROWSER_EXECUTION_FAILED");
 }
 return result.stdout;
}
function windowsBrowserVersion(browser){
 const ps=path.join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe");
 const probe=spawnSync(ps,["-NoProfile","-NonInteractive","-Command",'$v=(Get-Item -LiteralPath $env:TRUSTFLOW_BROWSER_FILE).VersionInfo; Write-Output ($v.ProductName+" "+$v.ProductVersion)'],
  {env:{...process.env,TRUSTFLOW_BROWSER_FILE:browser},encoding:"utf8",windowsHide:true,timeout:20000});
 return probe.status===0?probe.stdout.trim():"";
}
export function renderedFixture(html,view){
 if(typeof html!=="string"||html.length>cap||!["issue","project"].includes(view))return false;
 const root=html.indexOf('<div id="root">');
 if(root<0||!html.includes("LOCAL SYNTHETIC PREVIEW"))return false;
 // Rendered content must be inside the root; the static banner alone is not evidence.
 const body=html.slice(root);
 return view==="issue"?
  body.includes("<h1>HAE TrustFlow</h1>")&&body.includes("Review workspace")&&body.includes("Read Jira"):
  body.includes("<h1>Decision assurance</h1>")&&body.includes("Review snapshots")&&body.includes("Load project overview");
}
function pngSize(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<33||bytes.length>cap||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||bytes.toString("ascii",12,16)!=="IHDR")throw Error("LOCAL_BROWSER_PNG_INVALID");
 return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
}
export async function browserSmoke(browser){
 if(typeof browser!=="string"||!path.isAbsolute(browser)||browser.length>1024||!lstatSync(browser).isFile()&&!lstatSync(browser).isSymbolicLink())throw Error("LOCAL_BROWSER_PATH_INVALID");
 // A slow runner may delay even the read-only executable version probe.
 // Keep an explicit bounded timeout; any failure still fails the job.
 // GUI browsers on Windows may open the default profile for --version.
 const version=process.platform==="win32"?windowsBrowserVersion(browser):execute(browser,["--version"],20000).trim();
 if(!/^(?:Google Chrome|Chromium|Microsoft Edge)\b/.test(version)||version.length>200)throw Error("LOCAL_BROWSER_VERSION_UNKNOWN");
 if(process.platform==="win32"){
  // The Windows GUI launcher may re-exec without forwarding --dump-dom stdout.
  const {browserInteraction}=await import("./preview-browser-interaction.mjs");
  const evidence=[];
  const actual=await browserInteraction(browser,{initialSmoke(view,width,height,html,png){
   if(!renderedFixture(html,view))throw Error("LOCAL_BROWSER_REACT_ROOT_NOT_RENDERED");
   const size=pngSize(png);
   if(size.width!==width||size.height!==height)throw Error("LOCAL_BROWSER_VIEWPORT_MISMATCH");
   evidence.push({view,width,height,dpr:1,png_sha256:createHash("sha256").update(png).digest("hex"),dom:"RENDERED_ROOT_OBSERVED",scope:"EXPLORATORY_SYNTHETIC_INITIAL_STATE_ONLY"});
  }});
  if(evidence.length!==2||!actual?.product)throw Error("LOCAL_BROWSER_SMOKE_INCOMPLETE");
  return {ok:true,browser:version,product:actual.product,scenario:"changed",evidence,process_failures:[],reference_comparison:"NOT_RUN",live_forge:"NOT_RUN",interaction:"NOT_RUN",visual_review:"NOT_RUN",screenshot_retention:"TEMPORARY_DELETED"};
 }
 const target=await exportPreview("changed"),profile=await mkdtemp(path.join(tmpdir(),"hae-browser-profile-"));
 const evidence=[],processFailures=[];
 async function isolatedLaunch(flags,phase,url){
  for(let attempt=1;attempt<=2;attempt++){
   const dir=await mkdtemp(path.join(profile,"launch-"));
   try{return execute(browser,[...flags,"--user-data-dir="+dir,phase,url],30000)}
   catch(e){if(e?.message!=="LOCAL_BROWSER_EXECUTION_FAILED")throw e;processFailures.push({phase:phase==="--dump-dom"?"DOM":"PNG",attempt});if(attempt===2)throw e;}
  }
  throw Error("LOCAL_BROWSER_EXECUTION_FAILED");
 }
 try{
  for(const view of ["issue","project"]){
   const width=view==="issue"?420:1280,height=view==="issue"?900:960;
   const url=pathToFileURL(path.join(target,view,"index.html")).href;
   const flags=["--headless=new","--disable-gpu","--disable-background-networking","--disable-component-update","--disable-default-apps","--disable-extensions","--disable-sync","--no-first-run","--no-default-browser-check","--host-resolver-rules=MAP * ~NOTFOUND","--force-device-scale-factor=1","--window-size="+width+","+height,"--virtual-time-budget=3000"];
   const html=await isolatedLaunch(flags,"--dump-dom",url);
   if(!renderedFixture(html,view))throw Error("LOCAL_BROWSER_REACT_ROOT_NOT_RENDERED");
   const screenshot=path.join(profile,view+".png");
   await isolatedLaunch(flags,"--screenshot="+screenshot,url);
   const bytes=await readFile(screenshot),size=pngSize(bytes);
   if(size.width!==width||size.height!==height)throw Error("LOCAL_BROWSER_VIEWPORT_MISMATCH");
   evidence.push({view,width,height,dpr:1,png_sha256:createHash("sha256").update(bytes).digest("hex"),dom:"RENDERED_ROOT_OBSERVED",scope:"EXPLORATORY_SYNTHETIC_INITIAL_STATE_ONLY"});
  }
  return {ok:true,browser:version,scenario:"changed",evidence,process_failures:processFailures,reference_comparison:"NOT_RUN",live_forge:"NOT_RUN",interaction:"NOT_RUN",visual_review:"NOT_RUN",screenshot_retention:"TEMPORARY_DELETED"};
 }finally{await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});await rm(target,{recursive:true,force:true})}
}
async function main(args){
 if(args.length!==2||args[0]!=="--browser"){console.error("Usage: node scripts/preview-browser-smoke.mjs --browser <absolute installed Chromium path>");return 2;}
 try{console.log("CG_LOCAL_BROWSER_SMOKE:"+JSON.stringify(await browserSmoke(args[1])));return 0}
 catch(e){console.error("CG_LOCAL_BROWSER_SMOKE_FAILED:"+(/^[A-Z_]+$/.test(e?.message??"")?e.message:"UNKNOWN"));return 1}
}
if(import.meta.main??(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)))main(process.argv.slice(2)).then(code=>{process.exitCode=code});
