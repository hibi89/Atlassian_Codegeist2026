// Offline export of actual React components; no live Forge bridge or deployment.
import {build} from "esbuild";
import {mkdtemp,mkdir,readFile,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createPreviewFixture,previewCases} from "./preview-fixture.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const ui=path.join(root,"src/ui");
// Serialized function closes only over arguments. No host or network APIs.
function createReplay(f,intentPreview){
 let post=false,judgeEnrollmentAttempts=0;
 const denied=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
 const invoke=async(operation,payload={})=>{
  if(operation==="getPanelContext")return structuredClone(f.context);
  if(operation==="getSafetySettings")return f.judgeRecovery?{ok:true,environment:"DISABLED"}:structuredClone(f.safety);
  if(operation==="judgeAvailability"&&f.judgeRecovery)return {ok:true,enabled:true,selfService:!!f.campaign};
  if(operation==="judgeControl"&&f.judgeRecovery){
   if(f.campaign&&payload.operation==="challenge")return {ok:true,challenge:"a".repeat(64),day:1};
   if(f.campaign&&payload.operation==="start"&&/^[a-f0-9]{64}$/.test(payload.args.proof)&&!payload.args.code)throw Error("lost response");
   if(f.campaign&&payload.operation==="resume")return {ok:false,code:"JUDGE_SESSION_NOT_CURRENT"};
   // Test-only bridge fault injection. No enrollment is authorized or
   // persisted; inspect returns unknown even for the exact synthetic hint.
   if(payload.operation==="enroll"&&payload.args?.grant?.nonce==="a".repeat(64)){
    judgeEnrollmentAttempts++;throw Error("LOCAL_SYNTHETIC_RESPONSE_LOST");
   }
   if(payload.operation==="inspect"&&payload.args?.nonce==="a".repeat(64)&&judgeEnrollmentAttempts===1)return denied("JUDGE_ENROLLMENT_UNKNOWN");
   return denied("LOCAL_FIXTURE_OPERATION_DISABLED");
  }
  if(operation==="readCurrentIssue")return structuredClone(post?f.after.issue:f.before.issue);
  if(operation==="readProjectDashboard")return structuredClone(f.dashboard);
  if(operation==="previewIntent"||operation==="saveCurrentReview"){
   const parsed=intentPreview(payload?.intent);if(!parsed.ok)return parsed;
   if(operation==="saveCurrentReview"&&post)return denied("LOCAL_FIXTURE_REPLAY_ONLY");
   const data=operation==="saveCurrentReview"?f.before.saves:(post?f.after.previews:f.before.previews);
   return structuredClone(data[parsed.draft.intentId]??denied("LOCAL_FIXTURE_MISSING"));
  }
  if(["refreshSavedReview","readSavedGraph","revalidateSavedReview"].includes(operation)){
   const data=operation==="refreshSavedReview"?f.after.refresh:operation==="readSavedGraph"?f.after.history:f.after.revalidate;
   const id=payload?.review_id;
   if(typeof id!=="string"||!Object.hasOwn(data,id))return denied("REVIEW_UNAVAILABLE");
   post=true;return structuredClone(data[id]);
  }
  return denied("LOCAL_FIXTURE_OPERATION_DISABLED");
 };
 const unavailable=async()=>{throw Error("LOCAL_FIXTURE_NO_NAVIGATION")};
 return {invoke,router:{open:unavailable,navigate:unavailable}};
}
export function previewBridge(fixture){
 const raw=JSON.stringify(fixture).replaceAll("\u2028","\\u2028").replaceAll("\u2029","\\u2029");
 const code="import {intentPreview} from '../planner/templates.js';\nconst createReplay="+createReplay.toString()+";\nexport const {invoke,router}=createReplay("+raw+",intentPreview);";
 return {name:"local-fixture-bridge",setup(builder){
  builder.onResolve({filter:/^@forge\/bridge$/},()=>({path:"bridge",namespace:"local-fixture"}));
  builder.onLoad({filter:/.*/,namespace:"local-fixture"},()=>({contents:code,loader:"js",resolveDir:ui}));
 }};
}
export async function buildPreview(scenario,view,{judgeRecovery=false,campaign=false}={}){
 if(!previewCases.includes(scenario)||!["issue","project"].includes(view))throw Error("LOCAL_PREVIEW_ARGS_INVALID");
 const f=await createPreviewFixture(scenario);
 if(judgeRecovery===true&&scenario==="stable"&&view==="issue")f.judgeRecovery=true;
 if(campaign&&f.judgeRecovery)f.campaign=true;
 const result=await build({absWorkingDir:root,entryPoints:[path.join(ui,view==="issue"?"main.tsx":"project.tsx")],outfile:path.join(root,"app.js"),write:false,bundle:true,format:"iife",platform:"browser",target:"es2022",jsx:"automatic",metafile:true,legalComments:"linked",define:{"process.env.NODE_ENV":'"production"'},plugins:[previewBridge(f)]});
 if(!Object.keys(result.metafile.inputs).some(p=>p==="local-fixture:bridge")||Object.keys(result.metafile.inputs).some(p=>p.replaceAll("\\","/").includes("node_modules/@forge/bridge/"))||Object.values(result.metafile.outputs).some(o=>o.imports.some(i=>i.external)))throw Error("LOCAL_PREVIEW_BRIDGE_ISOLATION_FAILED");
 const outputs=new Map(result.outputFiles.map(o=>[path.basename(o.path),o.contents]));
 if(!outputs.has("app.js")||!outputs.has("app.css")||[...outputs.keys()].some(k=>!["app.js","app.css","app.js.LEGAL.txt","app.css.LEGAL.txt"].includes(k)))throw Error("LOCAL_PREVIEW_OUTPUT_INVALID");
 const html="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'\"><title>LOCAL SYNTHETIC PREVIEW</title><link rel=\"stylesheet\" href=\"./app.css\"><style>body>.fixture-banner{padding:12px;background:#fff0d6;color:#492b00;border-bottom:2px solid #9a6515;font:600 14px system-ui;position:sticky;top:0;z-index:1000}</style></head><body><div class=\"fixture-banner\" role=\"note\">LOCAL SYNTHETIC PREVIEW · "+scenario.toUpperCase()+" · No Jira connection, real approval, or external effect. Fixed fixture replay; not submission evidence.</div><div id=\"root\"></div><script defer src=\"./app.js\"></script></body></html>";
 outputs.set("index.html",Buffer.from(html,"utf8"));
 outputs.set("haechi-guardian.jpg",await readFile(path.join(ui,"assets","haechi-guardian.jpg")));
 return outputs;
}
export async function exportPreview(scenario,options={}){
 const target=await mkdtemp(path.join(tmpdir(),"hae-trustflow-preview-"));
 for(const view of ["issue","project"]){
  const outputs=await buildPreview(scenario,view,options),dir=path.join(target,view);await mkdir(dir);
  for(const [name,bytes] of outputs)await writeFile(path.join(dir,name),bytes,{flag:"wx"});
 }
 return target;
}
async function main(args){
 if(args.length!==1||!previewCases.includes(args[0])){console.error("Usage: node scripts/preview-ui.mjs stable|changed|conflict|denied");return 2;}
 try{console.log("LOCAL_PREVIEW_DIRECTORY="+await exportPreview(args[0]));console.log("BROWSER_CAPTURE=NOT_RUN; LIVE_FORGE=NOT_RUN; VISUAL_REFERENCE=NOT_SELECTED");return 0;}
 catch{console.error("LOCAL_PREVIEW_BUILD_FAILED");return 1;}
}
if(import.meta.main??(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)))main(process.argv.slice(2)).then(code=>{process.exitCode=code});
