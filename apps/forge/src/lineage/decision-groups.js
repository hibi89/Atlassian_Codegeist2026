// Stable metadata-only identity for deterministic check groups. The existing
// graph check ID intentionally includes source revision-specific claim IDs.
// Group identity does not replace any plan/graph/approval integrity check.
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const known=new Set(["jira.status","jira.issue_type","requirement.id","test.reported_result","policy.reported_version","ownership.reported_team","confluence.page_version"]);
export function validDecisionGroups(groups,graph){
 if(!Array.isArray(groups)||groups.length>96||!Array.isArray(graph?.nodes))return false;
 const checks=graph.nodes.filter(n=>n.kind==="CHECK").map(n=>n.ref);
 const refs=new Set(checks);
 if(refs.size!==checks.length||groups.length!==checks.length)return false;
 const ids=new Set(),seen=new Set();
 for(const x of groups){
  if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==3||!hex(x.group_ref)||!hex(x.check_ref)||!known.has(x.predicate)||ids.has(x.group_ref)||seen.has(x.check_ref)||!refs.has(x.check_ref))return false;
  ids.add(x.group_ref);seen.add(x.check_ref);
 }
 return true;
}
export function decisionGroups(p,graph,claimReview,digest,canonical){
 try{
  if(!hex(p?.tenant)||!Array.isArray(claimReview?.checks)||claimReview.checks.length>96)return null;
  const groups=claimReview.checks.map(c=>{
   if(typeof c?.subject!=="string"||c.subject.length>256||!known.has(c.predicate)||!Array.isArray(c.claim_ids)||!c.claim_ids.length||c.claim_ids.length>256||!c.claim_ids.every(hex))throw Error("GROUP_UNKNOWN");
   return {group_ref:digest(canonical(["hae.decision.group.v1",p.tenant,c.subject,c.predicate])),check_ref:digest(canonical([c.subject,c.predicate,[...c.claim_ids].sort()])),predicate:c.predicate};
  }).sort((a,b)=>a.group_ref.localeCompare(b.group_ref));
  return validDecisionGroups(groups,graph)?groups:null;
 }catch{return null}
}
