// Server-only judge observation adapter. No client-supplied identity.
// All reads are asUser, fixed Jira paths, metadata only, no new scope or write.
import {syntheticIssue} from "./judge-fixture.js";
import apiModule,{route,getAppContext} from "@forge/api";
import {resolveForgeApi} from "../forge-interop.js";
import {issueHint} from "../security-context.js";
const id=x=>typeof x==="string"&&/^[1-9][0-9]{0,29}$/.test(x);
const uuid="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ari=(kind,value)=>typeof value==="string"&&new RegExp("^ari:cloud:ecosystem::"+kind+"/"+uuid+(kind==="environment"?"/"+uuid:"")+"$","i").test(value);
const site=value=>typeof value==="string"&&new RegExp("^ari:cloud:jira::site/"+uuid+"$","i").test(value);
const cap=32768;
async function boundedJson(response){
 if(response?.status!==200)return null;
 const length=response.headers?.get?.("content-length");
 if(length!=null&&(!/^[0-9]+$/.test(length)||Number(length)>cap))return null;
 const raw=await response.text();
 if(typeof raw!=="string"||Buffer.byteLength(raw,"utf8")>cap)return null;
 const value=JSON.parse(raw);return value&&Object.getPrototypeOf(value)===Object.prototype?value:null;
}
function permission(value,key){
 const item=value?.permissions?.[key];
 return item?.key===key&&item.type==="PROJECT"&&typeof item.havePermission==="boolean"?item.havePermission:null;
}
export async function readJudgeObservation(context,{campaign=false,getContext,readIssue,readProjectPermissions,readIssuePermissions,clock=Date.now}){
 try{
  const hint=issueHint(context),started=clock();
  if(!hint.ok||!site(context.installContext)||!Number.isSafeInteger(started))return null;
  const runtime=getContext(),app=runtime?.appAri?.toString(),env=runtime?.environmentAri?.toString(),installation=runtime?.installationAri?.toString();
  if(runtime?.environmentType!=="PRODUCTION"||!ari("app",app)||!ari("environment",env)||!ari("installation",installation)||!env.startsWith("ari:cloud:ecosystem::environment/"+app.split("/").at(-1)+"/")||!Array.isArray(runtime.installation?.contexts)||runtime.installation.contexts.length>8||!runtime.installation.contexts.some(c=>c?.toString()===context.installContext)||runtime.installation.ari?.toString()!==installation)return null;
  if(context.environmentId!==undefined&&context.environmentId!==env.split("/").at(-1))return null;
  const issue=await boundedJson(await readIssue(hint.key));
  if(!issue||issue.key!==hint.key||!id(issue.id)||!id(issue.fields?.project?.id))return null;
  if(campaign&&!syntheticIssue(issue,"HTF-2"))return null;
  const project_id=issue.fields.project.id,issue_id=issue.id;
  if(context.extension?.issue?.id!==undefined&&String(context.extension.issue.id)!==issue_id)return null;
  if(context.extension?.project?.id!==undefined&&String(context.extension.project.id)!==project_id)return null;
  // Independent read-only permissions for the same observed IDs; both must pass.
  const [project,scoped]=await Promise.all([
   Promise.resolve(readProjectPermissions(project_id)).then(boundedJson),
   Promise.resolve(readIssuePermissions(issue_id)).then(boundedJson)
  ]);
  const administer_projects=permission(project,"ADMINISTER_PROJECTS"),projectBrowse=permission(project,"BROWSE_PROJECTS"),issueBrowse=permission(scoped,"BROWSE_PROJECTS");
  const finished=clock();
  if(campaign&&administer_projects!==true)return null;
  if([administer_projects,projectBrowse,issueBrowse].some(x=>x===null)||!Number.isSafeInteger(finished)||finished<started||finished-started>5000)return null;
  return {...(campaign?{campaign:true}:{}),environment_type:runtime.environmentType,app_ari:app,environment_ari:env,installation_ari:installation,install_context:context.installContext,account_id:context.accountId,project_id,issue_id,administer_projects,browse_projects:projectBrowse&&issueBrowse,issue_access:true,observed_at:started};
 }catch{return null}
}
// Only the server judge resolver constructs this adapter.
// It accepts the server resolver context, never a bridge-supplied context.
export function isolatedForgeJudgeObserver(context,campaign=false){
 const api=resolveForgeApi(apiModule);
 const opts={method:"GET",headers:{Accept:"application/json"}};
 return ()=>readJudgeObservation(context,{
  campaign,getContext:getAppContext,
  readIssue:key=>campaign?api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=project,summary,labels`,opts):api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=project`,opts),
  readProjectPermissions:projectId=>api.asUser().requestJira(route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=ADMINISTER_PROJECTS,BROWSE_PROJECTS`,opts),
  readIssuePermissions:issueId=>api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${issueId}&permissions=BROWSE_PROJECTS`,opts)
 });
}
