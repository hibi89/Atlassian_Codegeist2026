// An issue key alone never establishes a synthetic fixture.
export function syntheticIssue(issue,key){
 const labels=issue?.fields?.labels;
 return (key==="HTF-1"||key==="HTF-2")&&issue?.key===key&&
  issue.fields?.summary==="TrustFlow synthetic "+key&&Array.isArray(labels)&&
  labels.includes("tf-judge-synthetic")&&labels.every(label=>typeof label==="string"&&
   /^(tf-judge-synthetic|tf-req-DEMO-[12]|tf-test-DEMO-[12]-(pass|fail)|tf-policy-DEMO-v[12]|tf-owner-DEMO-[12]-(OPS|SEC))$/.test(label));
}
