import {analyzeImpact} from "./impact.js";
import {buildObservedGraph} from "./observed-graph.js";
import {decisionGroups,validDecisionGroups} from "./decision-groups.js";
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const statuses=[["CONFLICT_FOUND","COMPARABLE_VALUES_DIFFER"],["SOURCE_OBSERVED","OBSERVED_FIELD_NOT_CERTIFICATION"],["UNVERIFIED_CLAIM","REPORTED_LABEL_NOT_INDEPENDENT_TEST_OR_POLICY"]];
const missingAllowed=new Set(["requirement.id","test.reported_result","policy.reported_version","ownership.reported_team"]);
const hold=code=>({schema_version:"hae.decision-delta.v1",status:"HOLD",code,authorization:"NONE",execution:"DISABLED"});
// Read-only projection. Called only after immutable review, current scope,
// graph and journal validation; never feeds into the approval/writer path.
export function decisionDelta({p,record,current,projection,stale,invalidation,comparison,digest,canonical,now}){
 try{
  const old=record.graph,g=current.graph,src=current.evidence.sources;
  if(!Number.isSafeInteger(now)||record.expires_at<=now||record.tenant!==p.tenant||record.actor!==p.actor||record.target!==p.target||!Array.isArray(src)||src.length>8||src.some(s=>s.status!=="VERSION_OBSERVED"||!Number.isFinite(Date.parse(s.freshness_deadline))||Date.parse(s.freshness_deadline)<=now)||!comparison||!["CURRENT_OBSERVED","STALE_VERSION"].includes(comparison.status))return hold("DELTA_ACCESS_OR_COMPARISON_UNKNOWN");
  if(stale&&(!projection||!invalidation))return hold("DELTA_INVALIDATION_SCOPE_UNKNOWN");
  const fresh={status:"CURRENT_OBSERVED",changed:[],unchanged:src.map(s=>s.source_ref),unknown:[]};
  if(!analyzeImpact(p,g,fresh).ok||!analyzeImpact(p,old,fresh,record.reverse_index).ok)return hold("DELTA_GRAPH_UNKNOWN");
  const rebound=buildObservedGraph(p,{plan:{...record.plan,plan_hash:record.id}},current.evidence,current.claim_review,current.policy,digest,canonical);
  if(!rebound.ok)return hold("DELTA_GRAPH_UNKNOWN");
  const affected=new Set(projection?.affected??[]),unaffected=new Set(projection?.unaffected??old.nodes.filter(n=>n.kind!=="RECEIPT").map(n=>n.id));
  const savedChecks=new Map(),currentChecks=new Map();
  const decode=n=>statuses.find(pair=>digest(canonical(pair))===n.digest)?.[0]??null;
  for(const [graph,checks] of [[old,savedChecks],[g,currentChecks]]){
   for(const n of graph.nodes.filter(n=>n.kind==="CHECK")){
    if(!hex(n.ref)||checks.has(n.ref)||!decode(n))return hold("DELTA_CHECK_UNKNOWN");
    checks.set(n.ref,{status:decode(n),digest:n.digest});
   }
  }
  let matching="EXACT_REVISION_REF_ONLY";
  let previous=savedChecks,present=currentChecks;
  if(Object.hasOwn(record,"decision_groups")){
   const next=decisionGroups(p,g,current.claim_review,digest,canonical);
   if(!validDecisionGroups(record.decision_groups,old)||next===null)return hold("DELTA_GROUP_COVERAGE_UNKNOWN");
   const convert=(groups,checks)=>new Map(groups.map(m=>[m.group_ref,{...checks.get(m.check_ref),predicate:m.predicate,check_ref:m.check_ref}]));
   previous=convert(record.decision_groups,savedChecks);present=convert(next,currentChecks);
   matching="STABLE_LOGICAL_GROUP";
  }
  const refs=[...new Set([...previous.keys(),...present.keys()])].sort();
  if(refs.length>96)return hold("DELTA_CHECK_BUDGET");
  const checks=refs.map(ref=>{
   const a=previous.get(ref),b=present.get(ref);
   if(a&&b&&a.predicate!==b.predicate)throw Error("DELTA_GROUP_MISMATCH");
   return {ref,predicate:b?.predicate??a?.predicate??null,saved:a?.status??null,current:b?.status??null,saved_check_ref:a?.check_ref??(a?ref:null),current_check_ref:b?.check_ref??(b?ref:null),state:!a?"NEW_CHECK":!b?"NO_CURRENT_MATCH":a.digest===b.digest?"SAME_CLASSIFICATION":"CLASSIFICATION_CHANGED"};
  });
  // One actual directed witness per affected source, using the immutable
  // first-invalidation closure. No claim of a path for policy-only changes.
  const adjacency=new Map(old.nodes.map(n=>[n.id,[]]));
  for(const e of old.edges)adjacency.get(e.from_dependency).push(e.to_dependent);
  const nodeById=new Map(old.nodes.map(n=>[n.id,n]));
  const paths=[];
  for(const root of old.nodes.filter(n=>n.kind==="SOURCE"&&affected.has(n.id))){
   const queue=[root.id],parents=new Map([[root.id,null]]);let endpoint=null;
   for(let i=0;i<queue.length;i++){
    const id=queue[i];if(nodeById.get(id).kind==="POLICY"){endpoint=id;break}
    for(const next of adjacency.get(id))if(affected.has(next)&&!parents.has(next)){parents.set(next,id);queue.push(next)}
   }
   if(!endpoint)return hold("DELTA_PATH_UNKNOWN");
   const path=[];for(let id=endpoint;id!==null;id=parents.get(id))path.unshift({id,kind:nodeById.get(id).kind});
   if(path.length>12)return hold("DELTA_PATH_BUDGET");
   const observed=src.find(s=>s.source_ref===root.ref);
   if(!observed)return hold("DELTA_ACCESS_OR_COMPARISON_UNKNOWN");
   paths.push({source_uri:observed.uri,nodes:path});
  }
  const oldPolicy=old.nodes.filter(n=>n.kind==="POLICY");
  if(oldPolicy.length!==1||oldPolicy[0].digest!==digest(canonical(["ALLOW_PREVIEW","SCOPED_READ_ONLY_DRAFT","NONE"]))||!["ALLOW_PREVIEW","REVIEW","DENY"].includes(current.policy?.decision)||current.policy.authorization!=="NONE")return hold("DELTA_POLICY_UNKNOWN");
  const expired=!Number.isFinite(Date.parse(record.plan.expires_at))||Date.parse(record.plan.expires_at)<=now;
  const reason_codes=[];
  if(comparison.status==="STALE_VERSION")reason_codes.push("SOURCE_VERSION_CHANGED_NOW");
  if(invalidation)reason_codes.push(invalidation.reason);
  if(record.policy_version!==current.policy.policy_version||current.policy.decision!=="ALLOW_PREVIEW")reason_codes.push("POLICY_DIFFERENT_NOW");
  if(rebound.graph_revision!==old.graph_revision)reason_codes.push("DEPENDENCY_GRAPH_DIFFERENT_NOW");
  if(stale)reason_codes.push("OLD_REVIEW_NOT_ELIGIBLE");
  if(expired)reason_codes.push("OLD_PLAN_EXPIRED");
  if(!Array.isArray(current.claim_review?.missing_predicates)||current.claim_review.missing_predicates.some(x=>!missingAllowed.has(x)))return hold("DELTA_CHECK_COVERAGE_UNKNOWN");
  const prerequisites=[];
  if(current.policy.decision!=="ALLOW_PREVIEW")prerequisites.push("RESOLVE_CURRENT_POLICY_REVIEW");
  if(stale||expired)prerequisites.push("CREATE_FRESH_REVIEW");
  prerequisites.push("PREPARE_EXACT_ACTION","OBTAIN_EXPLICIT_APPROVAL","RECHECK_CURRENT_ACCESS_AND_EVIDENCE");
  return {schema_version:"hae.decision-delta.v1",status:stale||expired?"FRESH_REVIEW_REQUIRED":current.policy.decision==="ALLOW_PREVIEW"?"NO_CHANGE_OBSERVED":"HOLD",reason_codes:[...new Set(reason_codes)],comparison_basis:"FIRST_INVALIDATION_VS_CURRENT_OBSERVATION",check_matching:matching,saved_graph_revision:old.graph_revision,current_graph_revision:rebound.graph_revision,affected_count:affected.size,unaffected_count:unaffected.size,checks,paths,policy:{saved:"ALLOW_PREVIEW",current:current.policy.decision,saved_version:record.policy_version,current_version:current.policy.policy_version,current_reason:current.policy.reason},reported_evidence_gaps:[...new Set(current.claim_review.missing_predicates)],prerequisites,approval:"NO_AUTHORITY_FROM_COMPARISON",authorization:"NONE",execution:"DISABLED"};
 }catch{return hold("DELTA_UNKNOWN")}
}
