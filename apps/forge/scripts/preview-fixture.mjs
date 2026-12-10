// Local synthetic fixture generation with actual core logic; no Forge/network.
import {createHash} from "node:crypto";
import {typedTags} from "../src/evidence/typed-claims.js";
import {collectEvidence} from "../src/evidence/bundle.js";
import {guardedPreview} from "../src/security/policy.js";
import {previewTypedIntent} from "../src/core/ir/preview.js";
import {canonical,validatePlan} from "../src/core/ir/plan.js";
import {createReviewService} from "../src/state/review-service.js";
import {createReportService} from "../src/security/approval/report-service.js";
import {loadProjectDashboard} from "../src/dashboard/project-dashboard.js";
const digest=s=>createHash("sha256").update(s,"utf8").digest("hex");
const cloud="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const context={accountId:"local-fixture-actor",accountType:"licensed",installContext:"ari:cloud:jira::site/"+cloud,extension:{issue:{key:"HTF-2"}}};
const instant=Date.parse("2026-12-03T03:00:00Z"),clock=()=>instant;
const names={"change-review":"review change","incident-coordinate":"coordinate incident","release-review":"review release"};
const deny=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
export const previewCases=Object.freeze(["stable","changed","conflict","denied"]);
export async function createPreviewFixture(scenario){
 if(!previewCases.includes(scenario))throw Error("LOCAL_PREVIEW_CASE_INVALID");
 let revision=false,sequence=0;
 const rows=new Map();
 const store={get:async k=>rows.has(k)?structuredClone(rows.get(k)):undefined,create:async(k,v)=>{if(rows.has(k))throw Error("LOCAL_FIXTURE_EXISTS");rows.set(k,structuredClone(v));}};
 const adapter={
  async read(key){
   if(scenario==="denied"||!["HTF-2","HTF-3"].includes(key))return deny("SOURCE_ACCESS_UNKNOWN");
   const root=key==="HTF-2",conflict=!root&&scenario==="conflict";
   const labels=["tf-req-DEMO-1","tf-test-DEMO-1-"+(conflict?"fail":"pass"),"tf-policy-RELEASE-v1","tf-owner-DEMO-1-"+(conflict?"TEAM2":"TEAM1")];
   const version=revision&&root?"2026-12-03T02:30:00.000Z":"2026-12-03T02:00:00.000Z";
   const snapshot={objectId:root?"10002":"10003",key,summary:root?"Synthetic release decision":"Synthetic linked test evidence",status:"Open",issueType:"Task",reportedTags:typedTags(labels),updatedAt:version};
   return {ok:true,snapshot,source:{provider:"jira",objectId:snapshot.objectId,uri:"/browse/"+key,version,retrievedAt:new Date(clock()).toISOString(),visibility:"OBSERVED_AS_USER",contentHash:digest(JSON.stringify(snapshot))}};
  },
  links:async key=>({ok:true,keys:key==="HTF-2"?["HTF-3"]:[],complete:true})
 };
 const preview=(c,input,saved)=>guardedPreview(c,input,{adapter,digest,clock,preview:(ctx,i,now)=>previewTypedIntent(ctx,i,now,()=>"local-fixture-"+(++sequence)),checkPlan:validatePlan,planDigest:p=>digest(canonical(p))},saved);
 const reviews=createReviewService({store,clock,digest,preview,development:()=>true});
 const read=()=>collectEvidence(context,adapter,digest,clock);
 const before={issue:await read(),previews:{},saves:{}},after={issue:null,previews:{},history:{},refresh:{},revalidate:{}};
 for(const [id,input] of Object.entries(names)){
  before.previews[id]=await preview(context,input);
  before.saves[id]=await reviews.save(context,input);
 }
 if(scenario==="changed")revision=true;
 after.issue=await read();
 for(const [id,input] of Object.entries(names))after.previews[id]=await preview(context,input);
 if(scenario==="stable"){
  const releaseId=before.saves["release-review"]?.saved_review?.review_id;
  const reports=createReportService({store,clock,digest,preview,development:()=>true,nonce:()=>digest("local-release-report")});
  const request=await reports.prepare(context,releaseId);
  if(!request.ok)throw Error("LOCAL_RELEASE_REPORT_PREPARATION_FAILED");
  const approval=await reports.approve(context,request.request_id,request.request_id);
  if(!approval.ok)throw Error("LOCAL_RELEASE_REPORT_APPROVAL_FAILED");
  const report=await reports.generate(context,request.request_id);
  if(!report.ok||report.run_state!=="SUCCEEDED")throw Error("LOCAL_RELEASE_REPORT_GENERATION_FAILED");
 }
 for(const result of Object.values(before.saves)){
  if(!result?.ok||!result.saved_review?.review_id)continue;
  const id=result.saved_review.review_id;
  after.refresh[id]=await reviews.refresh(context,id);
  after.history[id]=await reviews.history(context,id);
 }
 const dashboard=await loadProjectDashboard({...context,extension:{type:"jira:projectPage",project:{id:"100",key:"HTF"}}},{
  development:true,cloudId:cloud,digest,clock,admit:async()=>({ok:true}),
  readProjectIssue:async()=>({key:"HTF-2",id:"10002",project_id:"100",project_key:"HTF"}),
  readEvidence:c=>collectEvidence(c,adapter,digest,clock),readStored:store.get,
  queryReviews:async(prefix,limit)=>({results:[...rows.entries()].filter(([k])=>k.startsWith(prefix)).slice(0,limit).map(([key,value])=>({key,value:structuredClone(value),expireTime:new Date(clock()+86400000).toISOString()}))})
 });
 for(const old of Object.keys(after.history)){
  const next=await reviews.revalidate(context,old);
  after.revalidate[old]=next;
  if(next?.ok&&next.saved_review?.review_id){
   const id=next.saved_review.review_id;
   after.refresh[id]=await reviews.refresh(context,id);
   after.history[id]=await reviews.history(context,id);
  }
 }
 return {schema_version:"hae.local-preview.v1",scenario,clock:instant,context:{ok:true,key:"HTF-2"},
  safety:{ok:true,environment:"DEVELOPMENT",synthetic_storage_ready:true,synthetic_readiness:"READY_FOR_SYNTHETIC_REQUESTS",daily_admitted_actions:24,external_ai_config_ready:false,external_attempts_per_utc_day:1,max_record_bytes:61440,retention_hours:24,document_page_configured:false,billing:"LOCAL_FIXTURE_NO_BILLING",paid_fallback:"DISABLED"},
  before,after,dashboard};
}
