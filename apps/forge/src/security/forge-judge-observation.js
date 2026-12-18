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
// Forge may supply a serialized ContextAri instead of an instance with a
// working toString. Accept structured server fields only when both product
// and cloud ID match. A contradictory serialized ARI always wins denial.
function matchesSite(value,expected){
 const full=value?.toString?.(),cloud=expected.split("/").at(-1);
 if(value?.cloudId!==undefined&&value.cloudId!==cloud)return false;
 if(value?.resourceOwner!==undefined&&value.resourceOwner!=="jira")return false;
 if(full===expected)return true;
 if(value?.cloudId!==cloud||value?.resourceOwner!=="jira"||value?.workspaceId)return false;
 // ContextAri exposes product and cloud independently. The canonical
 // context can also have the cloud UUID in the tenancy component.
 return full==="[object Object]"||full==="ari:cloud:jira:"+cloud+":site/"+cloud||
  full==="ari:cloud:jira:"+cloud+":site"||full==="ari:cloud:jira:"+cloud+":context/"+cloud;
}
function matchesInstallation(value,expected){
 const full=value?.toString?.(),id=expected.split("/").at(-1);
 if(value?.installationId!==undefined&&value.installationId!==id)return false;
 return full===expected||(full==="[object Object]"&&value.installationId===id);
}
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
export async function readJudgeObservation(context,{campaign=false,getContext,readIssue,readProjectPermissions,readIssuePermissions,clock=Date.now,diagnose=()=>{}}){
 // Only fixed gate identifiers are logged. Never include context, issue data, credentials or exceptions.
 let stage="CONTEXT";
 const stop=code=>{diagnose(code);return null};
 try{
  const hint=issueHint(context),started=clock();
  if(!hint.ok||!site(context.installContext)||!Number.isSafeInteger(started))return stop("CONTEXT");
  const runtime=getContext(),app=runtime?.appAri?.toString(),env=runtime?.environmentAri?.toString(),installation=runtime?.installationAri?.toString();
  if(runtime?.environmentType!=="PRODUCTION"||!ari("app",app)||!ari("environment",env)||!ari("installation",installation))return stop("RUNTIME_ARI");
  if(!env.startsWith("ari:cloud:ecosystem::environment/"+app.split("/").at(-1)+"/"))return stop("APP_BINDING");
  if(!Array.isArray(runtime.installation?.contexts)||runtime.installation.contexts.length>8)return stop("INSTALLATION_CONTEXTS");
  if(!runtime.installation.contexts.some(c=>matchesSite(c,context.installContext))){
   const items=runtime.installation.contexts;
   if(!items.length)return stop("SITE_EMPTY");
   if(!items.some(c=>c?.cloudId===context.installContext.split("/").at(-1)))return stop("SITE_CLOUD_MISMATCH");
   if(!items.some(c=>c?.resourceOwner==="jira"))return stop("SITE_PRODUCT_MISMATCH");
   const entry=items.find(c=>c?.cloudId===context.installContext.split("/").at(-1)&&c?.resourceOwner==="jira");
   if(!entry)return stop("SITE_SPLIT");
   const repr=entry.toString();
   const shape=repr.replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/ig,"ID");
   const safe=shape.split(/[:/]/).map(segment=>["ari","cloud","jira","site","workspace","context","ID","installation",""].includes(segment)?segment:"OTHER").slice(0,9).join("_").toUpperCase();
   return stop("SITE_SHAPE_"+safe+(entry.workspaceId?"_WORKSPACE":""));
  }
  if(!matchesInstallation(runtime.installation.ari,installation))return stop("INSTALLATION_BINDING");
  if(context.environmentId!==undefined&&context.environmentId!==env.split("/").at(-1))return stop("ENVIRONMENT_BINDING");
  stage="ISSUE_READ";
  const issue=await boundedJson(await readIssue(hint.key));
  if(!issue||issue.key!==hint.key||!id(issue.id)||!id(issue.fields?.project?.id))return stop("ISSUE_SHAPE");
  if(campaign&&!syntheticIssue(issue,"HTF-2"))return stop("FIXTURE");
  const project_id=issue.fields.project.id,issue_id=issue.id;
  if(context.extension?.issue?.id!==undefined&&String(context.extension.issue.id)!==issue_id)return stop("ISSUE_ID");
  if(context.extension?.project?.id!==undefined&&String(context.extension.project.id)!==project_id)return stop("PROJECT_ID");
  // Independent read-only permissions for the same observed IDs; both must pass.
  stage="PERMISSIONS";
  const [project,scoped]=await Promise.all([
   Promise.resolve(readProjectPermissions(project_id)).then(boundedJson),
   Promise.resolve(readIssuePermissions(issue_id)).then(boundedJson)
  ]);
  const administer_projects=permission(project,"ADMINISTER_PROJECTS"),projectBrowse=permission(project,"BROWSE_PROJECTS"),issueBrowse=permission(scoped,"BROWSE_PROJECTS");
  const finished=clock();
  if(!project||!scoped)return stop(!project?"PROJECT_PERMISSIONS_READ":"ISSUE_PERMISSIONS_READ");
  if(campaign&&administer_projects!==true)return stop(administer_projects===null?"ADMIN_SHAPE":"ADMIN_REQUIRED");
  if(projectBrowse===null||issueBrowse===null)return stop("BROWSE_SHAPE");
  if(campaign&&(!projectBrowse||!issueBrowse))return stop("BROWSE_REQUIRED");
  if([administer_projects,projectBrowse,issueBrowse].some(x=>x===null)||!Number.isSafeInteger(finished)||finished<started||finished-started>5000)return stop("CLOCK");
  return {...(campaign?{campaign:true}:{}),environment_type:runtime.environmentType,app_ari:app,environment_ari:env,installation_ari:installation,install_context:context.installContext,account_id:context.accountId,project_id,issue_id,administer_projects,browse_projects:projectBrowse&&issueBrowse,issue_access:true,observed_at:started};
 }catch{return stop(stage)}
}
// Only the server judge resolver constructs this adapter.
// It accepts the server resolver context, never a bridge-supplied context.
export function isolatedForgeJudgeObserver(context,campaign=false){
 const api=resolveForgeApi(apiModule);
 const opts={method:"GET",headers:{Accept:"application/json"}};
 return ()=>readJudgeObservation(context,{
  campaign,getContext:getAppContext,diagnose:gate=>console.warn("TRUSTFLOW_GATE_"+gate),
  readIssue:key=>campaign?api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=project,summary,labels`,opts):api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=project`,opts),
  readProjectPermissions:projectId=>api.asUser().requestJira(route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=ADMINISTER_PROJECTS,BROWSE_PROJECTS`,opts),
  readIssuePermissions:issueId=>api.asUser().requestJira(route`/rest/api/3/mypermissions?issueId=${issueId}&permissions=BROWSE_PROJECTS`,opts)
 });
}
