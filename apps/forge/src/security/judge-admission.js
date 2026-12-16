// Separate judge admission; existing development admission is untouched.
// All identity/permission observations must come from a trusted server adapter,
// never bridge payload. No production authority is returned by this module.
import {createHash,createPublicKey,verify} from "node:crypto";
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==="string"&&/^[1-9][0-9]{0,29}$/.test(x);
const ascii=x=>typeof x==="string"&&x.length>0&&x.length<=256&&/^[A-Za-z0-9:._/-]+$/.test(x);
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const fields=["schema_version","profile","audience","actor_ref","target_ref","nonce","issued_at","expires_at","enrollment_expires_at"];
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const denied=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
const success=(status,expires_at)=>({ok:true,status,expires_at,authorization:"NONE",execution:"DISABLED"});
const MAX_GRANT=600000,MAX_ENROLLMENT=86400000,MAX_OBSERVATION=5000;
// Per-operation clock guard: do not let a rollback or non-finite time revive
// an expired grant, even when it occurs after the last asynchronous read.
export function judgeMonotonicClock(clock){
 let previous=-1;
 return ()=>{
  const now=clock();
  if(!Number.isSafeInteger(now)||now<0||now>8640000000000000||now<previous)throw Error("JUDGE_CLOCK_UNKNOWN");
  previous=now;return now;
 };
}
export function judgeBinding(observation,now,{admin=false}={}){
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(observation?.observed_at)||observation.observed_at>now||now-observation.observed_at>MAX_OBSERVATION||observation.environment_type!=="PRODUCTION"||![observation.app_ari,observation.environment_ari,observation.installation_ari,observation.install_context,observation.account_id].every(ascii)||!id(observation.project_id)||!id(observation.issue_id)||observation.browse_projects!==true||observation.issue_access!==true||(admin&&observation.administer_projects!==true))return null;
 if(!observation.app_ari.startsWith("ari:")||!observation.environment_ari.startsWith("ari:")||!observation.installation_ari.startsWith("ari:")||!/^ari:cloud:jira::site\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(observation.install_context))return null;
 const audience=hash([observation.campaign===true?"hae.judge.codegeist2026.v1":"hae.judge.audience.v1",observation.app_ari,observation.environment_ari,observation.installation_ari,observation.install_context]);
 return {audience,actor_ref:hash(["hae.judge.actor.v1",audience,observation.account_id]),target_ref:hash(["hae.judge.target.v1",audience,observation.project_id,observation.issue_id])};
}
function validGrant(g){
 return exact(g,fields)&&g.schema_version==="hae.judge.grant.v1"&&g.profile==="SYNTHETIC_JUDGE"&&[g.audience,g.actor_ref,g.target_ref,g.nonce].every(hex)&&[g.issued_at,g.expires_at,g.enrollment_expires_at].every(Number.isSafeInteger)&&g.issued_at>=0&&g.expires_at>g.issued_at&&g.expires_at-g.issued_at<=MAX_GRANT&&g.enrollment_expires_at>=g.expires_at&&g.enrollment_expires_at-g.issued_at<=MAX_ENROLLMENT;
}
// Fixed field order, fixed schema, no algorithm selection from input.
export function judgeGrantBytes(grant){
 if(!validGrant(grant))throw Error("JUDGE_GRANT_INVALID");
 return Buffer.from(JSON.stringify(fields.map(k=>grant[k])),"utf8");
}
const revokeFields=["schema_version","audience","actor_ref","target_ref","nonce","grant_digest","issued_at","expires_at"];
function validRevocation(v){
 return exact(v,revokeFields)&&v.schema_version==="hae.judge.revocation.v1"&&[v.audience,v.actor_ref,v.target_ref,v.nonce,v.grant_digest].every(hex)&&Number.isSafeInteger(v.issued_at)&&Number.isSafeInteger(v.expires_at)&&v.issued_at>=0&&v.expires_at>v.issued_at&&v.expires_at-v.issued_at<=MAX_GRANT;
}
export function judgeRevocationBytes(v){
 if(!validRevocation(v))throw Error("JUDGE_REVOCATION_INVALID");
 return Buffer.from(JSON.stringify(revokeFields.map(k=>v[k])),"utf8");
}
export function judgeGrantDigest(g){
 if(!validGrant(g))throw Error("JUDGE_GRANT_INVALID");
 return createHash("sha256").update(judgeGrantBytes(g)).digest("hex");
}
function keyFor(pem){
 if(typeof pem!=="string"||pem.length>1024||!/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\r?\n?$/.test(pem))return null;
 try{const key=createPublicKey(pem);return key.asymmetricKeyType==="ed25519"?key:null}catch{return null}
}
function signed(grant,signature,key){
 if(!key||!validGrant(grant)||typeof signature!=="string"||!/^[A-Za-z0-9_-]{86}$/.test(signature))return false;
 try{const bytes=Buffer.from(signature,"base64url");return bytes.length===64&&bytes.toString("base64url")===signature&&verify(null,judgeGrantBytes(grant),key,bytes)}catch{return false}
}
function signedRevocation(v,signature,key){
 if(!key||!validRevocation(v)||typeof signature!=="string"||!/^[A-Za-z0-9_-]{86}$/.test(signature))return false;
 try{const bytes=Buffer.from(signature,"base64url");return bytes.length===64&&bytes.toString("base64url")===signature&&verify(null,judgeRevocationBytes(v),key,bytes)}catch{return false}
}
function matches(binding,g){return binding&&binding.audience===g.audience&&binding.actor_ref===g.actor_ref&&binding.target_ref===g.target_ref}
const reservationDigest=r=>hash([r.schema_version,fields.map(k=>r.grant[k]),r.signature,r.created_at]);
const enrollmentKey=(g)=>"cg:judge:isolated:"+g.audience+":"+g.nonce+":enrollment";
const confirmedKey=(g)=>"cg:judge:isolated:"+g.audience+":"+g.nonce+":confirmed";
const revokedKey=(g)=>"cg:judge:isolated:"+g.audience+":"+g.nonce+":revoked";
// Storage interface: get returns undefined ONLY for confirmed absence;
// throws on unknown. create must atomically fail if a key already exists.
// The caller must supply a scoped, bounded store and server observations.
export function createIsolatedJudgeAdmission({enabled=false,publicKey,store,observe,clock=Date.now}={}){
 const key=enabled===true?keyFor(publicKey):null;
 const available=()=>!!key&&typeof store?.get==="function"&&typeof store?.create==="function"&&typeof observe==="function";
 const observed=async (admin,tick)=>{tick();const value=await observe();return judgeBinding(value,tick(),{admin})};
 async function enroll(grant,signature){
  if(!available())return denied("JUDGE_ISOLATED_DISABLED");
  try{
   const tick=judgeMonotonicClock(clock);tick();
   if(!signed(grant,signature,key))return denied("JUDGE_SIGNATURE_OR_GRANT_INVALID");
   // Copy verified data before the first await; a caller cannot mutate it.
   const g=Object.freeze({...grant});
   const initial=tick();if(!Number.isSafeInteger(initial)||initial<g.issued_at||initial>=g.expires_at)return denied("JUDGE_GRANT_EXPIRED_OR_NOT_YET_VALID");
   if(!matches(await observed(true,tick),g))return denied("JUDGE_SCOPE_OR_ADMIN_UNKNOWN");
   if(await store.get(revokedKey(g))!==undefined)return denied("JUDGE_REVOKED_OR_UNKNOWN");
   const created_at=tick();if(!Number.isSafeInteger(created_at)||created_at<initial||created_at>=g.expires_at)return denied("JUDGE_GRANT_EXPIRED_OR_NOT_YET_VALID");
   const record={schema_version:"hae.judge.enrollment.v1",grant:g,signature,created_at};
   // Never retry ambiguous or replayed reservation, even with same signature.
   try{await store.create(enrollmentKey(g),record)}catch{return denied("JUDGE_REPLAY_OR_RESERVATION_UNKNOWN")}
   if(await store.get(revokedKey(g))!==undefined)return denied("JUDGE_REVOKED_OR_UNKNOWN");
   if(!matches(await observed(true,tick),g)||tick()>=g.expires_at)return denied("JUDGE_POST_RESERVATION_UNKNOWN");
   // A reservation alone is never an enrolled actor. Confirm only after the
   // second scoped admin observation, bound to the exact signed reservation.
   const confirmed_at=tick();
   if(!Number.isSafeInteger(confirmed_at)||confirmed_at<created_at||confirmed_at>=g.expires_at)return denied("JUDGE_POST_RESERVATION_UNKNOWN");
   try{await store.create(confirmedKey(g),{schema_version:"hae.judge.confirmation.v1",reservation_digest:reservationDigest(record),confirmed_at})}catch{return denied("JUDGE_CONFIRMATION_UNKNOWN")}
   if(!matches(await observed(true,tick),g))return denied("JUDGE_POST_CONFIRMATION_UNKNOWN");
   // Revocation may arrive during the last permission observation.
   const finalRevocation=await store.get(revokedKey(g)),finished=tick();
   if(finalRevocation!==undefined||!Number.isSafeInteger(finished)||finished<confirmed_at||finished>=g.expires_at)return denied("JUDGE_POST_CONFIRMATION_UNKNOWN");
   return success("ISOLATED_ENROLLMENT_VALIDATED",g.enrollment_expires_at);
  }catch{return denied("JUDGE_STORAGE_OR_ACCESS_UNKNOWN")}
 }
 async function inspect(nonce){
  if(!available())return denied("JUDGE_ISOLATED_DISABLED");
  if(!hex(nonce))return denied("JUDGE_NONCE_INVALID");
  try{
   const tick=judgeMonotonicClock(clock);tick();
   const binding=await observed(false,tick);if(!binding)return denied("JUDGE_SCOPE_OR_ACCESS_UNKNOWN");
   const probe={audience:binding.audience,nonce};
   if(await store.get(revokedKey(probe))!==undefined)return denied("JUDGE_REVOKED_OR_UNKNOWN");
   const r=await store.get(enrollmentKey(probe));
   if(!exact(r,["schema_version","grant","signature","created_at"])||r.schema_version!=="hae.judge.enrollment.v1"||!signed(r.grant,r.signature,key)||r.grant.nonce!==nonce||!Number.isSafeInteger(r.created_at)||r.created_at<r.grant.issued_at||r.created_at>=r.grant.expires_at||!matches(binding,r.grant))return denied("JUDGE_ENROLLMENT_UNKNOWN");
   const confirmation=await store.get(confirmedKey(probe));
   if(!exact(confirmation,["schema_version","reservation_digest","confirmed_at"])||confirmation.schema_version!=="hae.judge.confirmation.v1"||confirmation.reservation_digest!==reservationDigest(r)||!Number.isSafeInteger(confirmation.confirmed_at)||confirmation.confirmed_at<r.created_at||confirmation.confirmed_at>=r.grant.expires_at)return denied("JUDGE_CONFIRMATION_UNKNOWN");
   const checkedAt=tick();if(checkedAt<confirmation.confirmed_at||checkedAt>=r.grant.enrollment_expires_at)return denied("JUDGE_ENROLLMENT_EXPIRED");
   if(!matches(await observed(false,tick),r.grant)||tick()>=r.grant.enrollment_expires_at)return denied("JUDGE_ACCESS_OR_EXPIRY_CHANGED");
   const finalRevocation=await store.get(revokedKey(probe)),finished=tick();
   if(finalRevocation!==undefined||finished>=r.grant.enrollment_expires_at)return denied("JUDGE_REVOKED_OR_UNKNOWN");
   return success("ISOLATED_ENROLLMENT_CURRENT",r.grant.enrollment_expires_at);
  }catch{return denied("JUDGE_STORAGE_OR_ACCESS_UNKNOWN")}
 }
 // Owner-signed revocation can be delivered by a scoped project admin even
 // if the enrolled actor has lost access. No permission is granted by it.
 // The marker may precede enrollment: a revoked nonce cannot be enrolled.
 async function revoke(grant,grantSignature,revocation,signature){
  if(!available())return denied("JUDGE_ISOLATED_DISABLED");
  try{
   const tick=judgeMonotonicClock(clock);tick();
   if(!signed(grant,grantSignature,key)||!signedRevocation(revocation,signature,key))return denied("JUDGE_REVOCATION_SIGNATURE_INVALID");
   const g=Object.freeze({...grant}),v=Object.freeze({...revocation});
   if(!matches(v,g)||v.nonce!==g.nonce||v.grant_digest!==judgeGrantDigest(g)||v.issued_at<g.issued_at||v.expires_at>g.enrollment_expires_at)return denied("JUDGE_REVOCATION_BINDING_INVALID");
   const now=tick();
   if(!Number.isSafeInteger(now)||now<g.issued_at||now<v.issued_at||now>=v.expires_at||now>=g.enrollment_expires_at)return denied("JUDGE_REVOCATION_EXPIRED");
   const scope=await observed(true,tick);
   if(!scope||scope.audience!==g.audience||scope.target_ref!==g.target_ref)return denied("JUDGE_REVOCATION_SCOPE_UNKNOWN");
   const markerKey=revokedKey(g);
   const validMarker=m=>exact(m,["schema_version","revocation","signature","recorded_at"])&&m.schema_version==="hae.judge.revoked.v1"&&signedRevocation(m.revocation,m.signature,key)&&matches(m.revocation,g)&&m.revocation.nonce===g.nonce&&m.revocation.grant_digest===judgeGrantDigest(g)&&Number.isSafeInteger(m.recorded_at)&&m.recorded_at>=m.revocation.issued_at&&m.recorded_at<m.revocation.expires_at&&m.recorded_at<g.enrollment_expires_at&&m.recorded_at<=tick();
   let existing=await store.get(markerKey);
   if(existing!==undefined){
    if(!validMarker(existing))return denied("JUDGE_REVOCATION_OUTCOME_UNKNOWN");
    const latest=await observed(true,tick);
    return latest&&latest.audience===g.audience&&latest.target_ref===g.target_ref&&tick()<v.expires_at?success("ISOLATED_REVOCATION_CONFIRMED",g.enrollment_expires_at):denied("JUDGE_REVOCATION_ACCESS_CHANGED");
   }
   const recorded_at=tick();
   if(!Number.isSafeInteger(recorded_at)||recorded_at<now||recorded_at>=v.expires_at||recorded_at>=g.enrollment_expires_at)return denied("JUDGE_REVOCATION_EXPIRED");
   const marker={schema_version:"hae.judge.revoked.v1",revocation:v,signature,recorded_at};
   try{await store.create(markerKey,marker)}catch{/* Read back; never blindly repeat the conditional write. */}
   existing=await store.get(markerKey);
   if(!validMarker(existing))return denied("JUDGE_REVOCATION_OUTCOME_UNKNOWN");
   const latest=await observed(true,tick);
   if(!latest||latest.audience!==g.audience||latest.target_ref!==g.target_ref||tick()>=v.expires_at)return denied("JUDGE_REVOCATION_ACCESS_CHANGED");
   return success("ISOLATED_REVOCATION_CONFIRMED",g.enrollment_expires_at);
  }catch{return denied("JUDGE_STORAGE_OR_ACCESS_UNKNOWN")}
 }
 return {enroll,inspect,revoke};
}
