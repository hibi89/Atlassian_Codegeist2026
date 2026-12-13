// Server-only judge business boundary. Default OFF. Separate from development.
// All product operations reuse existing exact review/approval/write services.
// Client supplies a nonce (lookup hint, never authority) and typed arguments.
import {createPublicKey} from "node:crypto";
import {createIsolatedJudgeAdmission,judgeBinding,judgeMonotonicClock} from "./judge-admission.js";
import {createJudgeKvsStore} from "./judge-endpoint.js";
import {reserveDailySlot} from "../state/daily-budget.js";
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==="string"&&/^[1-9][0-9]{0,29}$/.test(x);
const denied=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
// No inference of non-effect after entering an ambiguous execution path.
function outcomeUnknown(operation,args){
 if(operation==="executeDemoComment"||operation==="reconcileDemoComment")return {ok:false,code:"JUDGE_OUTCOME_ACCESS_UNKNOWN",request_id:args.request_id,status:"UNKNOWN_OUTCOME_REVIEW",authorization:"NONE",execution:"REVIEW_REQUIRED"};
 if(operation==="generateReadOnlyReport")return {ok:false,code:"JUDGE_ADMISSION_CHANGED",request_id:args.request_id,status:"REPORT_OUTCOME_REVIEW_REQUIRED",authorization:"NONE",execution:"REVIEW_REQUIRED"};
 return denied("JUDGE_ADMISSION_CHANGED");
}
const schema=Object.freeze({
 readCurrentIssue:[],previewIntent:["intent"],saveCurrentReview:["intent"],refreshSavedReview:["review_id"],readSavedGraph:["review_id"],revalidateSavedReview:["review_id"],repairSavedDraft:["review_id"],recoverSavedReport:["review_id"],prepareReadOnlyReport:["review_id"],approveReadOnlyReport:["request_id","expected_digest"],generateReadOnlyReport:["request_id"],revokeReadOnlyReport:["request_id"],prepareDemoComment:["review_id"],approveDemoComment:["request_id","expected_digest"],executeDemoComment:["request_id"],revokeDemoComment:["request_id"],reconcileDemoComment:["request_id"]
});
export function judgePayload(operation,args){
 if(typeof operation!=="string"||!Object.hasOwn(schema,operation)||!args||Object.getPrototypeOf(args)!==Object.prototype)return false;
 const required=schema[operation],keys=Object.keys(args);
 // Existing UI includes expected_digest on non-approval actions; it is
 // checked for exact equality, then ignored, never used as a permission.
 if(keys.some(k=>!required.includes(k)&&!(required.includes("request_id")&&k==="expected_digest")))return false;
 if(!required.every(k=>Object.hasOwn(args,k)))return false;
 if(required.includes("intent"))return typeof args.intent==="string"&&args.intent.length>0&&args.intent.length<=300;
 if(required.includes("review_id"))return hex(args.review_id);
 if(required.includes("request_id"))return hex(args.request_id)&&(!Object.hasOwn(args,"expected_digest")||args.expected_digest===args.request_id);
 return keys.length===0;
}
export function judgeConfigReady(enabled,key){
 if(enabled!==true||typeof key!=="string"||key.length>1024||!/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\r?\n?$/.test(key))return false;
 try{return createPublicKey(key).asymmetricKeyType==="ed25519"}catch{return false}
}
// One physical budget across the admission, judge records and business KVS.
// Never share a mutable counter between separate invocations.
export function boundedJudgeKvs(kvs){
 let reads=0,writes=0;
 return {get:async(...args)=>{if(++reads>64)throw Error("JUDGE_TOTAL_READ_LIMIT");return kvs.get(...args)},set:async(...args)=>{if(++writes>12)throw Error("JUDGE_TOTAL_WRITE_LIMIT");return kvs.set(...args)}};
}
export function judgeBusinessStore(store,nonce,{clock=Date.now,expires=()=>0}={}){
 if(!hex(nonce))throw Error("JUDGE_NONCE_INVALID");
 // Service keys contain literal suffixes such as snapshot/receipt/record.
 const scoped=key=>{
  if(typeof key!=="string"||key.length>400||!/^cg:[a-z0-9:-]+$/.test(key))throw Error("JUDGE_BUSINESS_KEY_INVALID");
  if(/^cg:demo-comment-day:\d{4}-\d{2}-\d{2}$/.test(key))return key;
  if(key.startsWith("cg:judge:")||key.startsWith("cg:dev-budget:")||key.startsWith("cg:demo-comment-day:"))throw Error("JUDGE_BUSINESS_KEY_DENIED");
  return "cg:judge-business:"+nonce+":"+key;
 };
 // Repeated ledger reads can exhaust the shared physical KVS budget during
 // report generation. Only positively observed append-only run events are
 // cached in this invocation, never absence, approvals, revocations, source
 // invalidations, or outcome records. The signed session deadline precedes
 // these enrollment-local events' 24h TTL. No cache across invocations.
 const immutableEvents=new Map();
 const eventKey=/^cg:run:([a-f0-9]{64}):([a-f0-9]{64}):([a-f0-9]{64}):(0|[1-9][0-9]?)$/;
 function cacheable(key,value){
  const m=eventKey.exec(key);
  return m&&Number(m[4])<=64&&value?.schema_version==="hae.run.event.v1"&&value.tenant===m[1]&&value.actor===m[2]&&value.run_id===m[3]&&value.seq===Number(m[4]);
 }
 return {
  async get(key){
   const actual=scoped(key),current=Number.isSafeInteger(expires())&&expires()>clock();
   if(current&&immutableEvents.has(key))return structuredClone(immutableEvents.get(key));
   const value=await store.get(actual);
   if(current&&cacheable(key,value))immutableEvents.set(key,structuredClone(value));
   return value;
  },
  async create(key,value){
   const actual=scoped(key);
   // Do not infer absence or cache a failed/ambiguous write.
   const result=await store.create(actual,value);
   if(expires()>clock()&&cacheable(key,value))immutableEvents.set(key,structuredClone(value));
   return result;
  }
 };
}
export function createJudgeBusinessRuntime({enabled=false,campaign=null,publicKey,kvs,observe,clock:sourceClock=Date.now,context,makeStore,dispatch}={}){
 const ready=judgeConfigReady(enabled,publicKey)&&typeof kvs?.get==="function"&&typeof kvs?.set==="function"&&typeof observe==="function"&&typeof makeStore==="function"&&typeof dispatch==="function";
 return async function run(nonce,operation,args){
  if(!ready)return denied("JUDGE_RUNTIME_DISABLED");
  // Preserve the existing synthetic write target in the first portable
  // profile; its actual site and immutable IDs still require signed binding.
  if(context?.extension?.issue?.key!=="HTF-2")return denied("JUDGE_SYNTHETIC_TARGET_REQUIRED");
  if(!hex(nonce)||!judgePayload(operation,args))return denied("JUDGE_BUSINESS_INPUT_INVALID");
  let enteredDispatch=false,input;
  try{
   const clock=judgeMonotonicClock(sourceClock);
   input=structuredClone(args);const physical=boundedJudgeKvs(kvs);
   if(campaign?.revoked.has(nonce))return denied("JUDGE_REVOKED_OR_UNKNOWN");
   const recovery=["reconcileDemoComment","recoverSavedReport","revokeDemoComment","revokeReadOnlyReport"].includes(operation);
   const slot=await reserveDailySlot(physical,clock(),campaign&&!recovery?20:24,clock);
   if(!slot.ok)return {...denied(slot.code),...(slot.retry_at?{retry_at:slot.retry_at}:{})};
   let identity=null,observations=0;
   const tracked=async()=>{
    if(++observations>12)throw Error("JUDGE_OBSERVATION_LIMIT");
    const o=await observe(),binding=judgeBinding(o,clock());
    if(!!campaign!==(o?.campaign===true)||!binding||!id(o.issue_id)||!id(o.project_id)||o.account_id!==context.accountId||o.install_context!==context.installContext)return null;
    const next={...binding,issue_id:o.issue_id,project_id:o.project_id};
    if(identity&&Object.keys(next).some(k=>identity[k]!==next[k]))return null;
    identity=next;return o;
   };
   const service=createIsolatedJudgeAdmission({enabled:true,publicKey,store:createJudgeKvsStore(physical,clock),observe:tracked,clock});
   let expires=0,admissionLost=false;
   const checkAdmission=async()=>{
    if(admissionLost)return false;
    const status=await service.inspect(nonce);
    if(status?.ok!==true||status.status!=="ISOLATED_ENROLLMENT_CURRENT"||!identity||!Number.isSafeInteger(status.expires_at)||status.expires_at<=clock()){expires=0;admissionLost=true;return false;}
    if(expires&&expires!==status.expires_at){expires=0;admissionLost=true;return false;}
    expires=status.expires_at;return true;
   };
   if(!await checkAdmission())return denied("JUDGE_ENROLLMENT_NOT_CURRENT");
   if(campaign&&["prepareDemoComment","prepareReadOnlyReport"].includes(operation)&&expires-clock()<=120000)
    return denied("JUDGE_TOO_CLOSE_TO_EXPIRY");
   const target=Object.freeze({...identity});
   enteredDispatch=true;
   const result=await dispatch({operation,args:input,context,target,store:judgeBusinessStore(makeStore(physical,clock),nonce,{clock,expires:()=>expires}),checkAdmission,admitted:()=>expires>clock()});
   // A write might already have been dispatched. Never convert an ambiguous
   // outcome into a pre-dispatch denial or automatic retry. Suppress data
   // if final authorized access cannot be established.
   if(!await checkAdmission())return outcomeUnknown(operation,input);
   return result;
  }catch{return enteredDispatch?outcomeUnknown(operation,input):denied("JUDGE_RUNTIME_UNKNOWN")}
 };
}
