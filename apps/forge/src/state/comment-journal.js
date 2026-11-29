// Scoped, read-only projection over immutable comment attempt and result records.
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);

// Outcome timestamps come from the existing immutable attempt/receipt records.
// A contradictory receipt is unknown, not a new permission or evidence of no effect.
export function receiptTimingValid(attempt,outcome,now){
 return Number.isSafeInteger(now)&&Number.isSafeInteger(attempt?.at)&&attempt.at<=now&&(!outcome||(outcome.at===attempt.at&&Number.isSafeInteger(outcome.observed_at)&&outcome.observed_at>=attempt.at&&outcome.observed_at<=now));
}
// A terminal non-effect state needs evidence of the actual rejection or
// pre-dispatch block. A label alone cannot resolve an ambiguous attempt.
export function validCommentNonEffectEvidence(state,r){
 if(state!=="BLOCKED_BEFORE_DISPATCH"&&state!=="DEFINITE_REJECTION")return false;
 if(!r||["comment_id","known_comment_id","observation_digest","lineage"].some(k=>r[k]!==undefined))return false;
 if(state==="DEFINITE_REJECTION")return [400,401,403,404,405,413,415,422,429].includes(r.http_status);
 return r.http_status===undefined&&typeof r.code==="string"&&/^[A-Z][A-Z0-9_]{0,95}$/.test(r.code);
}

export function rejectionContradictsRemote(outcome,remote){
 return (outcome?.state==="BLOCKED_BEFORE_DISPATCH"||outcome?.state==="DEFINITE_REJECTION")&&(remote!=null||!validCommentNonEffectEvidence(outcome.state,outcome));
}


// Cheap structural screening of stored success records. Full cryptographic
// binding to the saved plan remains the responsibility of history/reconcile.
function successLineageValid(p,r){
 const l=r.lineage;
 if(l?.schema_version!=="hae.comment.lineage.v1"||!hex(l.base_graph_revision)||!Array.isArray(l.nodes)||l.nodes.length!==5||!Array.isArray(l.edges)||l.edges.length!==5)return false;
 const kinds=["PLAN","POLICY","APPROVAL","STEP","RECEIPT"],relations=["BOUND_EVIDENCE_PLAN","WRITE_POLICY","EXACT_APPROVAL","APPROVED_COMMENT","JIRA_READBACK"];
 for(let i=0;i<5;i++){
  const n=l.nodes[i];
  if(n?.kind!==kinds[i]||!hex(n.id)||!hex(n.digest)||n.installation_ref!==p.tenant||n.ref!==r.request_id)return false;
 }
 if(new Set(l.nodes.map(n=>n.id)).size!==5||l.nodes[0].digest!==r.request_id||l.nodes[2].digest!==r.request_id||l.nodes[4].digest!==r.observation_digest)return false;
 for(let i=0;i<5;i++){
  const e=l.edges[i];
  if(e?.relation!==relations[i]||e.to_dependent!==l.nodes[i].id||(i===0?(!hex(e.from_dependency)||l.nodes.some(n=>n.id===e.from_dependency)):e.from_dependency!==l.nodes[i-1].id))return false;
 }
 return true;
}

export async function readCommentJournal(store,p,reviewId,clock=Date.now){
 if(!p||!hex(p.tenant)||!hex(p.actor)||!hex(reviewId))return {status:"JOURNAL_UNKNOWN"};
 try{
  const a=await store.get("cg:comment-review:"+p.tenant+":"+p.actor+":"+reviewId);
  if(a==null)return {status:"NO_COMMENT_ATTEMPT"};
  const scoped=r=>r?.tenant===p.tenant&&r.actor===p.actor&&r.target===p.target&&r.request_id===a.request_id&&r.payload_digest===a.payload_digest;
  if(a.schema_version!=="hae.comment.attempt.v1"||!hex(a.request_id)||!hex(a.payload_digest)||a.review_id!==reviewId||!scoped(a))return {status:"JOURNAL_UNKNOWN"};
  const key=kind=>"cg:comment:"+p.tenant+":"+p.actor+":"+a.request_id+":"+kind;
  const outcome=await store.get(key("outcome")),reconciled=await store.get(key("reconciled")),remote=await store.get(key("remote-id"));
  if(outcome!=null&&(!scoped(outcome)||outcome.schema_version!=="hae.comment.receipt.v1"||outcome.review_id!==reviewId||!["OBSERVED_SUCCESS","DEFINITE_REJECTION","BLOCKED_BEFORE_DISPATCH","UNKNOWN_OUTCOME_REVIEW"].includes(outcome.state)))return {status:"JOURNAL_UNKNOWN"};
  if(!receiptTimingValid(a,outcome,clock())||rejectionContradictsRemote(outcome,remote))return {status:"JOURNAL_UNKNOWN"};
  if(outcome?.known_comment_id!==undefined&&(typeof outcome.known_comment_id!=="string"||!/^[1-9][0-9]{0,30}$/.test(outcome.known_comment_id)||outcome.comment_id!==undefined&&outcome.comment_id!==outcome.known_comment_id))return {status:"JOURNAL_UNKNOWN"};
  if(outcome?.state==="OBSERVED_SUCCESS"&&(!successLineageValid(p,outcome)||!hex(outcome.observation_digest)||typeof outcome.comment_id!=="string"||!/^[1-9][0-9]{0,30}$/.test(outcome.comment_id)))return {status:"JOURNAL_UNKNOWN"};
  if(reconciled!=null&&(!scoped(reconciled)||reconciled.schema_version!=="hae.comment.reconciliation.v1"||!successLineageValid(p,reconciled)||!hex(reconciled.observation_digest)||typeof reconciled.comment_id!=="string"||!/^[1-9][0-9]{0,30}$/.test(reconciled.comment_id)))return {status:"JOURNAL_UNKNOWN"};
  if(reconciled&&(outcome?.known_comment_id!==undefined&&outcome.known_comment_id!==reconciled.comment_id||outcome?.state==="BLOCKED_BEFORE_DISPATCH"||outcome?.state==="DEFINITE_REJECTION"||outcome?.state==="OBSERVED_SUCCESS"&&(outcome.comment_id!==reconciled.comment_id||outcome.observation_digest!==reconciled.observation_digest)))return {status:"JOURNAL_UNKNOWN"};
  if(remote!=null&&(!scoped(remote)||remote.schema_version!=="hae.comment.remote-id.v1"||typeof remote.comment_id!=="string"||!/^[1-9][0-9]{0,30}$/.test(remote.comment_id)||outcome?.comment_id!==undefined&&outcome.comment_id!==remote.comment_id||outcome?.known_comment_id!==undefined&&outcome.known_comment_id!==remote.comment_id||reconciled&&reconciled.comment_id!==remote.comment_id))return {status:"JOURNAL_UNKNOWN"};
  if(reconciled||outcome?.state==="OBSERVED_SUCCESS"||outcome?.state==="DEFINITE_REJECTION"){
   const attempt=await store.get(key("attempt")),dispatch=await store.get(key("dispatch"));
   if(!attempt||!scoped(attempt)||attempt.schema_version!=="hae.comment.attempt.v1"||attempt.review_id!==reviewId||attempt.at!==a.at||!Number.isSafeInteger(a.at)||!dispatch||dispatch.schema_version!=="hae.comment.dispatch.v1"||dispatch.request_id!==a.request_id||dispatch.payload_digest!==a.payload_digest||!Number.isSafeInteger(dispatch.at)||dispatch.at<a.at||dispatch.at>clock()||outcome&&dispatch.at>outcome.observed_at)return {status:"JOURNAL_UNKNOWN"};
  }
  // Historical observation only, not a guarantee that the comment still exists.
  return {status:reconciled?"HISTORICAL_OBSERVED_SUCCESS":outcome?.state==="OBSERVED_SUCCESS"?"HISTORICAL_OBSERVED_SUCCESS":outcome?.state??"UNKNOWN_OUTCOME_REVIEW",request_id:a.request_id};
 }catch{return {status:"JOURNAL_UNKNOWN"}}
}
