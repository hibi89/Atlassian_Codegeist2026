// Offline owner-side library only. No CLI, key generation, network, Forge
// resolver or automatic issuance. Caller supplies an explicitly selected
// binding and locally held Ed25519 KeyObject. Never store private key here.
import {randomBytes,sign} from "node:crypto";
import {judgeGrantBytes,judgeGrantDigest,judgeRevocationBytes} from "./judge-admission.js";
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function ownerKey(key){if(key?.type!=="private"||key.asymmetricKeyType!=="ed25519")throw Error("JUDGE_OWNER_KEY_INVALID");}
export function signJudgeGrant({binding,privateKey,issuedAt,grantMs=600000,enrollmentMs=86400000,confirm=false}){
 if(confirm!==true)throw Error("JUDGE_OWNER_CONFIRMATION_REQUIRED");
 ownerKey(privateKey);
 if(![binding?.audience,binding?.actor_ref,binding?.target_ref].every(hex)||!Number.isSafeInteger(issuedAt)||!Number.isSafeInteger(grantMs)||!Number.isSafeInteger(enrollmentMs))throw Error("JUDGE_OWNER_BINDING_INVALID");
 const grant={schema_version:"hae.judge.grant.v1",profile:"SYNTHETIC_JUDGE",audience:binding.audience,actor_ref:binding.actor_ref,target_ref:binding.target_ref,nonce:randomBytes(32).toString("hex"),issued_at:issuedAt,expires_at:issuedAt+grantMs,enrollment_expires_at:issuedAt+enrollmentMs};
 return {grant,signature:sign(null,judgeGrantBytes(grant),privateKey).toString("base64url")};
}
export function signJudgeRevocation({grant,privateKey,issuedAt,validMs=600000,confirm=false}){
 if(confirm!==true)throw Error("JUDGE_OWNER_CONFIRMATION_REQUIRED");
 ownerKey(privateKey);
 if(!Number.isSafeInteger(issuedAt)||!Number.isSafeInteger(validMs)||issuedAt<grant?.issued_at||issuedAt>=grant?.enrollment_expires_at)throw Error("JUDGE_OWNER_REVOCATION_INVALID");
 const revocation={schema_version:"hae.judge.revocation.v1",audience:grant.audience,actor_ref:grant.actor_ref,target_ref:grant.target_ref,nonce:grant.nonce,grant_digest:judgeGrantDigest(grant),issued_at:issuedAt,expires_at:Math.min(issuedAt+validMs,grant.enrollment_expires_at)};
 return {revocation,signature:sign(null,judgeRevocationBytes(revocation),privateKey).toString("base64url")};
}
