// Separate campaign key pair. The owner's offline signing key never enters Forge.
import {createHash,createHmac,createPrivateKey,createPublicKey,sign,timingSafeEqual} from "node:crypto";
import {judgeBinding,judgeGrantBytes,judgeMonotonicClock,createIsolatedJudgeAdmission} from "./judge-admission.js";
import {createJudgeKvsStore} from "./judge-endpoint.js";
import {reserveDailySlot} from "../state/daily-budget.js";

// Include time for authorized clean-site acceptance before the submission deadline.
export const opens=Date.parse("2026-12-18T16:00:00Z"), closes=Date.parse("2027-02-04T01:00:00Z");
const day=86400000;
const hash=value=>createHash("sha256").update(value).digest();
const deny=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export const inWindow=t=>Number.isSafeInteger(t)&&t>=opens&&t<closes;

export function campaignConfig(env,publicKey){
 try{
  const digest=env.TRUSTFLOW_INVITE_SHA256;
  if(env.TRUSTFLOW_JUDGE_WINDOW!=="codegeist-2026"||!hex(digest))return null;
  const key=createPrivateKey({key:Buffer.from(env.TRUSTFLOW_CAMPAIGN_PKCS8,"base64"),type:"pkcs8",format:"der"});
  if(key.asymmetricKeyType!=="ed25519"||!createPublicKey(key).equals(createPublicKey(publicKey)))return null;
  const revoked=env.TRUSTFLOW_JUDGE_REVOKED===undefined?[]:env.TRUSTFLOW_JUDGE_REVOKED.split(",");
  if(revoked.length>32||!revoked.every(hex))return null;
  return {key,digest,publicKey,revoked:new Set(revoked)};
 }catch{return null}
}

// One immutable reservation per server binding per UTC day. A lost reply
// can be inspected without ever repeating the conditional enrollment write.
export async function openCampaign({config,kvs,observe,clock=Date.now},operation,input){
 if(!config||!["challenge","start","resume"].includes(operation)||!input||Object.getPrototypeOf(input)!==Object.prototype||
    (operation==="challenge"?Object.keys(input).length!==0:(Object.keys(input).length!==2||!Object.hasOwn(input,"proof")||!Object.hasOwn(input,"day")||
    typeof input.proof!=="string"||!/^[a-f0-9]{64}$/.test(input.proof)||!Number.isSafeInteger(input.day))))return deny("JUDGE_INVITATION_INVALID");
 try{
  const tick=judgeMonotonicClock(clock),at=tick(),epoch=Math.floor(at/day);
  if(!inWindow(at)||(operation!=="challenge"&&input.day!==epoch))return deny("JUDGE_WINDOW_CLOSED_OR_DATE_CHANGED");
  // Leave the last two slots for revocation or read-only outcome recovery.
  const slot=await reserveDailySlot(kvs,at,operation==="start"?20:22,tick);
  if(!slot.ok)return {...deny(slot.code),retry_at:slot.retry_at};
  const observation=await observe();
  const binding=observation?.campaign===true&&judgeBinding(observation,tick(),{admin:true});
  if(!binding)return deny("JUDGE_SYNTHETIC_ADMIN_REQUIRED");
  const nonce=hash(JSON.stringify(["cg2026",epoch,binding.audience,binding.actor_ref,binding.target_ref])).toString("hex");
  if(config.revoked.has(nonce))return deny("JUDGE_REVOKED_OR_UNKNOWN");
  if(operation==="challenge")return {ok:true,challenge:nonce,day:epoch,authorization:"NONE",execution:"DISABLED"};
  const expected=createHmac("sha256",Buffer.from(config.digest,"hex")).update(operation+":"+nonce).digest();
  if(!timingSafeEqual(expected,Buffer.from(input.proof,"hex")))return deny("JUDGE_INVITATION_INVALID");
  const service=createIsolatedJudgeAdmission({enabled:true,publicKey:config.publicKey,observe,clock:tick,store:createJudgeKvsStore(kvs,tick)});
  if(operation==="start"){
   const issued_at=tick(),until=Math.min((epoch+1)*day,closes);
   if(issued_at>=until)return deny("JUDGE_WINDOW_CLOSED_OR_DATE_CHANGED");
   const grant={schema_version:"hae.judge.grant.v1",profile:"SYNTHETIC_JUDGE",...binding,nonce,issued_at,
    expires_at:Math.min(issued_at+600000,until),enrollment_expires_at:until};
   const result=await service.enroll(grant,sign(null,judgeGrantBytes(grant),config.key).toString("base64url"));
   if(!result.ok)return result;
  }
  const result=await service.inspect(nonce);
  if(!result.ok||!inWindow(tick())||tick()>=result.expires_at)return deny("JUDGE_SESSION_NOT_CURRENT");
  return {...result,nonce};
 }catch{return deny("JUDGE_CAMPAIGN_UNKNOWN")}
}
