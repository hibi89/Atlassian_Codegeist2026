import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,randomBytes,createHash,createHmac} from "node:crypto";
import {campaignConfig,openCampaign,opens,closes} from "./judge-window.js";
import {syntheticIssue} from "./judge-fixture.js";
import {createJudgeBusinessRuntime} from "./judge-business-runtime.js";

function fixture(){
 const pair=generateKeyPairSync("ed25519"),publicKey=pair.publicKey.export({format:"pem",type:"spki"});
 const code=randomBytes(32).toString("hex");
 const env={TRUSTFLOW_JUDGE_WINDOW:"codegeist-2026",TRUSTFLOW_INVITE_SHA256:createHash("sha256").update(code).digest("hex"),
  TRUSTFLOW_CAMPAIGN_PKCS8:pair.privateKey.export({format:"der",type:"pkcs8"}).toString("base64")};
 const config=campaignConfig(env,publicKey);
 const rows=new Map(),state={now:opens};
 const kvs={get:async(key,opts)=>opts?rows.get(key):rows.get(key)?.value,set:async(key,value,opts)=>{
  assert.equal(opts.keyPolicy,"FAIL_IF_EXISTS");if(rows.has(key))throw Error("occupied");
  rows.set(key,{key,value,expireTime:new Date(state.now+opts.ttl.value*86400000).toISOString()});
 }};
 const actor={campaign:true,environment_type:"PRODUCTION",app_ari:"ari:app",environment_ari:"ari:env",installation_ari:"ari:install",
  install_context:"ari:cloud:jira::site/00000000-0000-0000-0000-000000000001",account_id:"admin",project_id:"1",issue_id:"2",
  browse_projects:true,issue_access:true,administer_projects:true};
 const observe=async()=>({...actor,observed_at:state.now}),clock=()=>state.now;
 const call=(op,payload={})=>openCampaign({config,kvs,observe,clock},op,payload);
 const prove=async(op,c=code)=>{
  const {challenge,day}=await call("challenge");
  const key=await crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",Buffer.from(c)),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return {day,proof:Buffer.from(await crypto.subtle.sign("HMAC",key,Buffer.from(op+":"+challenge))).toString("hex")};
 };
 const runtime=(profile,observer)=>createJudgeBusinessRuntime({enabled:true,campaign:profile,publicKey,kvs,observe:observer,clock,context:{accountId:"admin",installContext:actor.install_context,extension:{issue:{key:"HTF-2"}}},makeStore:()=>({}),dispatch:async()=>({ok:true})});
 const business=runtime(config,observe),manual=runtime(null,async()=>({...await observe(),campaign:false}));
 return {call,prove,state,actor,rows,env,publicKey,business,manual,config};
}
test("pre-submission acceptance requires the same proof and ends at UTC midnight",async()=>{
 const {call,prove,state}=fixture();
 state.now=Date.parse("2026-12-18T16:20:00Z");
 assert.equal((await call("start",await prove("start","0".repeat(64)))).ok,false);
 const session=await call("start",await prove("start"));
 assert.equal(session.ok,true);
 assert.equal(session.expires_at,Date.parse("2026-12-19T00:00:00Z"));
});
test("campaign defaults off and requires a matching independent signing key",()=>{
 const {env,publicKey}=fixture();
 for(const field of Object.keys(env))assert.equal(campaignConfig({...env,[field]:""},publicKey),null);
 assert.equal(campaignConfig(env,fixture().publicKey),null);
});
test("campaign conditional grant, inspect-only recovery, real business boundary and revocation",async()=>{
 const {call,prove,rows,business,actor,state}=fixture();
 state.now=Date.parse("2027-01-05T21:00:00Z");
 const input=await prove("start"),r=await call("start",input);
 assert.equal(r.ok,true);assert.equal(r.expires_at,Date.parse("2027-01-06T00:00Z"));
 assert.equal((await call("start",input)).ok,false);
 assert.equal((await call("resume",input)).ok,false);
 assert.deepEqual(await call("resume",await prove("resume")),r);
 assert.equal((await business(r.nonce,"readCurrentIssue",{})).ok,true);
 actor.issue_access=false;
 assert.equal((await business(r.nonce,"readCurrentIssue",{})).ok,false);
 actor.issue_access=true;
 const key=[...rows.keys()].find(k=>k.endsWith(":enrollment")).replace(/enrollment$/,"revoked");
 rows.set(key,{key,value:{},expireTime:new Date(closes).toISOString()});
 assert.equal((await business(r.nonce,"readCurrentIssue",{})).ok,false);
 assert.equal((await call("resume",await prove("resume"))).ok,false);
});
test("proof cannot move between actor, installation, issue, day or operation",async()=>{
 const {call,prove,actor,state}=fixture(),p=await prove("start");
 for(const field of ["account_id","installation_ari","issue_id","project_id"]){
  const old=actor[field];actor[field]+="3";assert.equal((await call("start",p)).ok,false);actor[field]=old;
 }
 assert.equal((await call("start",await prove("start","0".repeat(64)))).ok,false);
 actor.administer_projects=false;assert.equal((await call("start",p)).ok,false);actor.administer_projects=true;
 state.now+=86400000;assert.equal((await call("start",p)).ok,false);
 assert.equal((await call("start",await prove("start"))).ok,true);
});
test("window closes mid-day and never admits early or after close",async()=>{
 const {state,call,prove}=fixture();
 state.now=opens-1;assert.equal((await call("challenge")).ok,false);
 state.now=closes-1000;assert.equal((await call("start",await prove("start"))).expires_at,closes);
 state.now=closes;assert.equal((await call("challenge")).ok,false);
});
test("campaign deny list blocks an existing session and rejects invalid configuration",async()=>{
 const {env,config,publicKey,call,prove,business,manual}=fixture();
 assert.equal(campaignConfig({...env,TRUSTFLOW_JUDGE_REVOKED:"invalid"},publicKey),null);
 const result=await call("start",await prove("start"));
 const proof=await prove("resume");
 assert.equal((await manual(result.nonce,"readCurrentIssue",{})).ok,false);
 config.revoked.add(result.nonce);
 assert.equal((await business(result.nonce,"readCurrentIssue",{})).ok,false);
 assert.equal((await call("resume",proof)).code,"JUDGE_REVOKED_OR_UNKNOWN");
});
test("stale reason is shown only for the selected request and never overrides a pending outcome",async()=>{
 const {requestStage}=await import("../ui/overview-state.js");
 const r={request_id:"a".repeat(64)},response={...r,ok:false,code:"WRITE_REVIEW_STALE_OR_UNKNOWN"};
 assert.match(requestStage("comment",r,response,{}).label,/stopped before sending/);
 assert.doesNotMatch(requestStage("comment",r,{...response,request_id:"b".repeat(64)},{}).label,/stopped/);
 assert.equal(requestStage("comment",r,response,{},r.request_id).label,"Reconciliation required");
});
test("shared installation cap is enforced even at the challenge step",async()=>{
 const {call,business,prove}=fixture();
 const {nonce}=await call("start",await prove("start"));
 for(let i=2;i<22;i++)assert.equal((await call("challenge")).ok,true);
 assert.equal((await call("challenge")).code,"DEVELOPMENT_DAILY_BUDGET_EXHAUSTED");
 assert.equal((await business(nonce,"readCurrentIssue",{})).ok,false);
 for(let i=0;i<2;i++)assert.equal((await business(nonce,"reconcileDemoComment",{request_id:"a".repeat(64)})).ok,true);
 assert.equal((await business(nonce,"reconcileDemoComment",{request_id:"a".repeat(64)})).ok,false);
});
test("synthetic identifiers require the exact marker, summary and bounded labels",()=>{
 const issue={key:"HTF-2",fields:{summary:"TrustFlow synthetic HTF-2",labels:["tf-judge-synthetic","tf-policy-DEMO-v2"]}};
 assert.ok(syntheticIssue(issue,"HTF-2"));assert.ok(!syntheticIssue(issue,"HTF-1"));
 issue.fields.labels.push("unrelated");assert.ok(!syntheticIssue(issue,"HTF-2"));
 issue.fields.labels=[];assert.ok(!syntheticIssue(issue,"HTF-2"));
});
