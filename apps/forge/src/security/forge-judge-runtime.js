// Server configuration is default-off. No keys, environment values or
// deployment changes are committed. Never expose private keys or grant secrets.
import {campaignConfig,inWindow,openCampaign} from "./judge-window.js";
import {getAppContext} from "@forge/api";
import {randomBytes} from "node:crypto";
import {performance} from "node:perf_hooks";
import {dispatchTimeAllowed,invocationDispatchGuard} from "../executor/invocation-time.js";
import {principal,collectEvidence} from "../evidence/bundle.js";
import {digest,scopedAdapter} from "../evidence/forge-evidence.js";
import {previewWithPolicy} from "./forge-policy.js";
import {isolatedForgeJudgeObserver} from "./forge-judge-observation.js";
import {createIsolatedJudgeEndpoint} from "./judge-endpoint.js";
import {createJudgeBusinessRuntime,judgeConfigReady,boundedJudgeKvs} from "./judge-business-runtime.js";
import {createJudgeDispatch} from "./judge-business-dispatch.js";
import {getKvs,createDevelopmentStore} from "../state/forge-review.js";
import {createForgeCommentTransport} from "../executor/forge-comment.js";
const denied=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
function config(context){
 try{
  const publicKey=process.env.TRUSTFLOW_JUDGE_PUBLIC_KEY?.replaceAll("\\n","\n");
  const production=getAppContext().environmentType==="PRODUCTION";
  const target=principal(context,digest)?.target==="HTF-2";
  const requested=["TRUSTFLOW_JUDGE_WINDOW","TRUSTFLOW_CAMPAIGN_PKCS8","TRUSTFLOW_INVITE_SHA256","TRUSTFLOW_JUDGE_REVOKED"].some(k=>Object.hasOwn(process.env,k));
  const campaign=requested&&production&&target?campaignConfig(process.env,publicKey):null;
  return {campaign,enabled:(requested?!!campaign&&inWindow(Date.now()):process.env.TRUSTFLOW_JUDGE_MODE==="manual")&&production&&target&&judgeConfigReady(process.env.TRUSTFLOW_JUDGE_ENABLED==="true",publicKey),publicKey};
 }catch{return {enabled:false}}
}
export function judgeAvailability(context){
 const c=config(context);
 return {ok:true,enabled:c.enabled,selfService:c.enabled&&!!c.campaign,profile:c.enabled?"SYNTHETIC_JUDGE":"DISABLED",authorization:"NONE",execution:"DISABLED"};
}
export async function judgeControl(context,operation,payload){
 const c=config(context);
 if(!c.enabled)return denied("JUDGE_RUNTIME_DISABLED");
 try{
  if(c.campaign){
   const observe=isolatedForgeJudgeObserver(context,true);
   if(operation==="challenge"||operation==="start"||operation==="resume")return await openCampaign({config:c.campaign,kvs:boundedJudgeKvs(getKvs()),observe},operation,payload);
   if(c.campaign.revoked.has(payload?.nonce))return denied("JUDGE_REVOKED_OR_UNKNOWN");
   if(operation!=="revoke"&&operation!=="inspect")return denied("JUDGE_CAMPAIGN_OPERATION_DENIED");
  }
  return await createIsolatedJudgeEndpoint({...c,kvs:boundedJudgeKvs(getKvs()),observe:isolatedForgeJudgeObserver(context,!!c.campaign)})(operation,payload)}
 catch{return denied("JUDGE_RUNTIME_UNKNOWN")}
}
// Keep the original conservative local budget and, when the SDK exposes
// its real remaining-time estimate, require a full ten-second reserve.
export const judgeDispatchTimeAllowed=dispatchTimeAllowed;
export async function judgeBusiness(context,nonce,operation,args){
 const c=config(context);
 if(!c.enabled)return denied("JUDGE_RUNTIME_DISABLED");
 try{
  if(c.campaign?.revoked.has(nonce))return denied("JUDGE_REVOKED_OR_UNKNOWN");
  const canDispatch=invocationDispatchGuard({monotonicNow:()=>performance.now(),getContext:getAppContext});
  const dispatch=createJudgeDispatch({digest,clock:Date.now,nonce:()=>randomBytes(32).toString("hex"),
   readEvidence:(ctx,rootIssueId,projectId)=>collectEvidence(ctx,scopedAdapter(ctx,{rootIssueId,projectId,campaign:!!c.campaign}),digest,Date.now),
   preview:(ctx,input,record,rootIssueId,projectId)=>previewWithPolicy(ctx,input,record,{rootIssueId,projectId,campaign:!!c.campaign}),
   makeTransport:(rootIssueId,checkAdmission)=>createForgeCommentTransport({rootIssueId,checkAdmission}),
   canDispatch
  });
  return await createJudgeBusinessRuntime({...c,kvs:getKvs(),observe:isolatedForgeJudgeObserver(context,!!c.campaign),context,makeStore:createDevelopmentStore,dispatch})(nonce,operation,args);
 }catch{return denied("JUDGE_RUNTIME_UNKNOWN")}
}
