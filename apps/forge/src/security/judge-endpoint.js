// Judge transport boundary; mounted only by default-off server configuration.
// No production activation, environment variables or existing policy changes.
import {createPublicKey} from "node:crypto";
import {createIsolatedJudgeAdmission,judgeBinding,judgeGrantBytes,judgeRevocationBytes} from "./judge-admission.js";
import {reserveDailySlot} from "../state/daily-budget.js";
const keyPattern=/^cg:judge:isolated:[a-f0-9]{64}:[a-f0-9]{64}:(enrollment|confirmed|revoked)$/;
const denied=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const signature=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{86}$/.test(v);
function validKey(pem){
 if(typeof pem!=="string"||pem.length>1024||!pem.startsWith("-----BEGIN PUBLIC KEY-----"))return false;
 try{return createPublicKey(pem).asymmetricKeyType==="ed25519"}catch{return false}
}
export function createJudgeKvsStore(kvs,clock=Date.now){
 let reads=0,writes=0;
 return {
  async get(key){
   if(typeof key!=="string"||!keyPattern.test(key)||++reads>58)throw Error("JUDGE_STORE_READ_LIMIT");
   const result=await kvs.get(key,{metadataFields:["EXPIRE_TIME"]});
   if(result===undefined)return undefined;
   const expiry=typeof result?.expireTime==="string"?Date.parse(result.expireTime):NaN,now=clock();
   if(!result||typeof result!=="object"||result.key!==key||!Object.hasOwn(result,"value")||result.value==null||!Number.isFinite(expiry)||!Number.isSafeInteger(now)||expiry<=now)throw Error("JUDGE_STORE_EXPIRY_UNKNOWN");
   return result.value;
  },
  async create(key,value){
   if(typeof key!=="string"||!keyPattern.test(key)||++writes>11||!value||Object.getPrototypeOf(value)!==Object.prototype||Buffer.byteLength(JSON.stringify(value),"utf8")>61440)throw Error("JUDGE_STORE_WRITE_LIMIT");
   // Retain revoked and spent markers through every valid grant/enrollment
   // window (max 24h from issuance). No deletion or mutable reset API.
   return kvs.set(key,value,{keyPolicy:"FAIL_IF_EXISTS",ttl:{unit:"DAYS",value:1}});
  }
 };
}
function validPayload(operation,payload){
 try{
  if(operation==="binding")return exact(payload,[]);
  if(operation==="inspect")return exact(payload,["nonce"])&&typeof payload.nonce==="string"&&/^[a-f0-9]{64}$/.test(payload.nonce);
  if(operation==="enroll"){
   if(!exact(payload,["grant","signature"])||!signature(payload.signature))return false;
   judgeGrantBytes(payload.grant);return true;
  }
  if(operation==="revoke"){
   if(!exact(payload,["grant","grant_signature","revocation","signature"])||!signature(payload.signature)||!signature(payload.grant_signature))return false;
   judgeGrantBytes(payload.grant);judgeRevocationBytes(payload.revocation);return true;
  }
  return false;
 }catch{return false}
}
// Dependencies are exclusively server-provided. Payload never selects profile,
// key, storage, clock, context, permissions or operation outside this allowlist.
// The runtime shares the installation daily cap with business
// operations and perform current enrollment/rights checks before each effect.
export function createIsolatedJudgeEndpoint({enabled=false,campaign=null,publicKey,kvs,observe,clock=Date.now}={}){
 const ready=enabled===true&&validKey(publicKey)&&typeof kvs?.get==="function"&&typeof kvs?.set==="function"&&typeof observe==="function";
 return async function handle(operation,payload){
  if(!ready)return denied("JUDGE_ENDPOINT_DISABLED");
  if(!validPayload(operation,payload))return denied("JUDGE_ENDPOINT_INPUT_INVALID");
  try{
   // Copy the fully validated JSON contract before any asynchronous work.
   const input=JSON.parse(JSON.stringify(payload));
   const now=clock();
   const admission=await reserveDailySlot(kvs,now,campaign&&operation!=="revoke"?20:24,clock);
   if(!admission.ok)return {...denied(admission.code),...(admission.retry_at?{retry_at:admission.retry_at}:{})};
   let observations=0;
   const boundedObserve=async()=>{if(++observations>3)throw Error("JUDGE_OBSERVATION_LIMIT");return observe()};
   if(operation==="binding"){
    const b=judgeBinding(await boundedObserve(),clock(),{admin:true});
    return b?{ok:true,status:"ISOLATED_BINDING_OBSERVED",binding:b,authorization:"NONE",execution:"DISABLED"}:denied("JUDGE_SCOPE_OR_ADMIN_UNKNOWN");
   }
   const service=createIsolatedJudgeAdmission({enabled:true,publicKey,store:createJudgeKvsStore(kvs,clock),observe:boundedObserve,clock});
   if(operation==="enroll")return service.enroll(input.grant,input.signature);
   if(operation==="inspect")return service.inspect(input.nonce);
   if(operation==="revoke")return service.revoke(input.grant,input.grant_signature,input.revocation,input.signature);
   return denied("JUDGE_ENDPOINT_INPUT_INVALID");
  }catch{return denied("JUDGE_ENDPOINT_UNKNOWN")}
 };
}
