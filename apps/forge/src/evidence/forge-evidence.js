import {syntheticIssue} from "../security/judge-fixture.js";
import apiModule, { route } from "@forge/api";
import { resolveForgeApi } from "../forge-interop.js";
import { createHash } from "node:crypto";
const api = resolveForgeApi(apiModule);
import { readPage, validPageId } from "../adapters/confluence/reader.js";
import { readIssue } from "../adapters/jira/reader.js";
import { boundedLinks, collectEvidence } from "./bundle.js";
import { demoIssueMatches } from "../security/installation-policy.js";
export const digest = text => createHash("sha256").update(text,"utf8").digest("hex");
// Judge-mode evidence is scoped to the signed immutable synthetic project.
// Do not expose or classify a linked issue from another project.
export async function judgeProjectResponse(response,projectId,fixtureKey=null){
 try{
  if(typeof projectId!=="string"||!/^[1-9][0-9]{0,29}$/.test(projectId))return {status:403};
  if(response?.status!==200)return response;
  const length=response.headers?.get?.("content-length");
  if(length&&Number(length)>131072)return {status:413};
  const body=await response.text();
  if(typeof body!=="string"||Buffer.byteLength(body,"utf8")>131072)return {status:413};
  const raw=JSON.parse(body);
  if((fixtureKey!==null&&!syntheticIssue(raw,fixtureKey))||raw?.fields?.project?.id!==projectId)return {status:403};
  return {status:200,headers:response.headers,text:async()=>body};
 }catch{return {status:403}}
}
// Matching key prefix is only a prefilter, not proof of project identity.
export function judgeLinkedKeyAllowed(rootKey,key){
 const valid=x=>typeof x==="string"&&x.length<=64&&/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(x);
 return valid(rootKey)&&valid(key)&&rootKey.split("-")[0]===key.split("-")[0];
}
export function scopedAdapter(context,{rootIssueId=null,projectId=null,campaign=false,requestJira=(url,opts)=>api.asUser().requestJira(url,opts)}={}){
  if(rootIssueId!==null&&(typeof rootIssueId!=="string"||!/^[1-9][0-9]{0,29}$/.test(rootIssueId)||typeof projectId!=="string"||!/^[1-9][0-9]{0,29}$/.test(projectId)||!context?.extension?.issue?.key))throw Error("JUDGE_ROOT_ID_INVALID");
  if(rootIssueId===null&&projectId!==null)throw Error("JUDGE_ROOT_ID_INVALID");
  const rootKey=context?.extension?.issue?.key;
  const locator=key=>rootIssueId!==null&&key===rootKey?rootIssueId:key;
  let reads=0;
  const budget=()=>{if(++reads>18)throw Error("SOURCE_REQUEST_BUDGET")};
  return {
    // Keys are derived from server context or a visible Jira link, never client payload.
    read: async key => {if(campaign&&key!=="HTF-1"&&key!=="HTF-2")return {ok:false,code:"JUDGE_LINK_SCOPE_DENIED"};if(rootIssueId!==null&&!judgeLinkedKeyAllowed(rootKey,key))return {ok:false,code:"JUDGE_LINK_SCOPE_DENIED"};budget();const result=await readIssue({...context,extension:{issue:{key}}}, async k=>{const res=await requestJira(rootIssueId===null?route`/rest/api/3/issue/${locator(k)}?fields=summary,status,issuetype,updated,labels`:route`/rest/api/3/issue/${locator(k)}?fields=summary,status,issuetype,updated,labels,project`,{method:"GET",headers:{Accept:"application/json"}});return rootIssueId===null?res:judgeProjectResponse(res,projectId,campaign?key:null)},()=>new Date().toISOString(),digest);return rootIssueId!==null&&key===rootKey&&result?.ok&&result.source?.objectId!==rootIssueId?{ok:false,code:"JUDGE_ROOT_ID_CHANGED"}:result},
    page: async()=>{
      if(rootIssueId!==null)return null;
      const cloud=process.env.TRUSTFLOW_DEMO_CLOUD_ID,id=process.env.TRUSTFLOW_DEMO_PAGE_ID;
      if(!id)return null;
      // Optional configured page is a dependency only in the intended demo site/issue.
      if(!demoIssueMatches(context,cloud))return null;
      if(!validPageId(id))return {ok:false,code:"CONFLUENCE_TARGET_INVALID"};
      budget();return readPage(id,pageId=>api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`,{method:"GET",headers:{Accept:"application/json"}}),Date.now,digest);
    },
    links: async (key,expectedObjectId)=>{
      try{if(campaign&&key!=="HTF-1"&&key!=="HTF-2")return {ok:false,code:"JUDGE_LINK_SCOPE_DENIED"};if(rootIssueId!==null&&!judgeLinkedKeyAllowed(rootKey,key))return {ok:false,code:"LINKS_UNKNOWN"};budget();
        const raw=await requestJira(campaign?route`/rest/api/3/issue/${locator(key)}?fields=issuelinks,project,summary,labels`:rootIssueId===null?route`/rest/api/3/issue/${locator(key)}?fields=issuelinks`:route`/rest/api/3/issue/${locator(key)}?fields=issuelinks,project`,{method:"GET",headers:{Accept:"application/json"}});
        const res=rootIssueId===null?raw:await judgeProjectResponse(raw,projectId,campaign?key:null);
        if(res.status!==200)return {ok:false,code:"LINKS_UNKNOWN"};
        const length=res.headers?.get?.("content-length");
        if(length&&Number(length)>131072)return {ok:false,code:"LINKS_UNKNOWN"};
        const body=await res.text();
        if(typeof body!=="string"||Buffer.byteLength(body,"utf8")>131072)return {ok:false,code:"LINKS_UNKNOWN"};
        const json=JSON.parse(body);
        if(json.key!==key||typeof expectedObjectId!=="string"||json.id!==expectedObjectId)return {ok:false,code:"LINKS_UNKNOWN"};
        if(campaign&&(!Array.isArray(json.fields?.issuelinks)||json.fields.issuelinks.some(link=>(link?.inwardIssue??link?.outwardIssue)?.key!==(key==="HTF-2"?"HTF-1":"HTF-2"))))return {ok:false,code:"LINKS_UNKNOWN"};
        return boundedLinks(json.fields?.issuelinks,key);
      }catch{return {ok:false,code:"LINKS_UNKNOWN"}}
    }
  };
}
export function readCurrentEvidence(context){
  return collectEvidence(context,scopedAdapter(context),digest,Date.now);
}
