// Server configuration is default-off. No keys, environment values or
// deployment changes are committed. Never expose private keys or grant secrets.
import {getAppContext} from "@forge/api";
import {randomBytes} from "node:crypto";
import {performance} from "node:perf_hooks";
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
  const publicKey=process.env.TRUSTFLOW_JUDGE_PUBLIC_KEY;
  const production=getAppContext().environmentType==="PRODUCTION";
  const target=principal(context,digest)?.target==="HTF-2";
  return {enabled:production&&target&&judgeConfigReady(process.env.TRUSTFLOW_JUDGE_ENABLED==="true",publicKey),publicKey};
 }catch{return {enabled:false}}
}
export function judgeAvailability(context){
 const c=config(context);
 return {ok:true,enabled:c.enabled,profile:c.enabled?"SYNTHETIC_JUDGE":"DISABLED",authorization:"NONE",execution:"DISABLED"};
}
export async function judgeControl(context,operation,payload){
 const c=config(context);
 if(!c.enabled)return denied("JUDGE_RUNTIME_DISABLED");
 try{return await createIsolatedJudgeEndpoint({...c,kvs:boundedJudgeKvs(getKvs()),observe:isolatedForgeJudgeObserver(context)})(operation,payload)}
 catch{return denied("JUDGE_RUNTIME_UNKNOWN")}
}
// Keep the original conservative local budget and, when the SDK exposes
// its real remaining-time estimate, require a full ten-second reserve.
export function judgeDispatchTimeAllowed(elapsed,remaining){
 return Number.isFinite(elapsed)&&elapsed>=0&&elapsed<15000&&(remaining===undefined||Number.isFinite(remaining)&&remaining>=10000);
}
export async function judgeBusiness(context,nonce,operation,args){
 const c=config(context);
 if(!c.enabled)return denied("JUDGE_RUNTIME_DISABLED");
 try{
  const started=performance.now();
  const dispatch=createJudgeDispatch({digest,clock:Date.now,nonce:()=>randomBytes(32).toString("hex"),
   readEvidence:(ctx,rootIssueId,projectId)=>collectEvidence(ctx,scopedAdapter(ctx,{rootIssueId,projectId}),digest,Date.now),
   preview:(ctx,input,record,rootIssueId,projectId)=>previewWithPolicy(ctx,input,record,{rootIssueId,projectId}),
   makeTransport:(rootIssueId,checkAdmission)=>createForgeCommentTransport({rootIssueId,checkAdmission}),
   canDispatch:()=>{try{const ctx=getAppContext();return judgeDispatchTimeAllowed(performance.now()-started,typeof ctx?.invocationRemainingTimeInMillis==="function"?ctx.invocationRemainingTimeInMillis():undefined)}catch{return false}}
  });
  return await createJudgeBusinessRuntime({...c,kvs:getKvs(),observe:isolatedForgeJudgeObserver(context),context,makeStore:createDevelopmentStore,dispatch})(nonce,operation,args);
 }catch{return denied("JUDGE_RUNTIME_UNKNOWN")}
}
