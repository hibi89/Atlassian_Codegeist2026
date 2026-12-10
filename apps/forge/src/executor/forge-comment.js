import apiModule,{route} from "@forge/api";
import {resolveForgeApi} from "../forge-interop.js";
import {localDispatchBlock} from "./dispatch-boundary.js";
import {DEMO_ISSUE} from "../security/write-policy.js";
const api=resolveForgeApi(apiModule);
const headers={Accept:"application/json"};
async function json(res,limit=131072){
 const length=res.headers?.get?.("content-length");
 if(length&&Number(length)>limit)throw Error("COMMENT_RESPONSE_LIMIT");
 const text=await res.text();if(Buffer.byteLength(text,"utf8")>limit)throw Error("COMMENT_RESPONSE_LIMIT");
 return JSON.parse(text);
}
function target(key){if(key!==DEMO_ISSUE)throw Error("DEMO_TARGET_DENIED");return key}
export function createForgeCommentTransport({rootIssueId=null,checkAdmission=async()=>true,clock=Date.now,requestJira=(url,opts)=>api.asUser().requestJira(url,opts)}={}){
 if(rootIssueId!==null&&(typeof rootIssueId!=="string"||!/^[1-9][0-9]{0,29}$/.test(rootIssueId)))throw Error("JUDGE_ROOT_ID_INVALID");
 const locator=key=>{target(key);return rootIssueId??key};
 return {
  async permissions(key){
   const res=await requestJira(rootIssueId===null?route`/rest/api/3/mypermissions?issueKey=${target(key)}&permissions=BROWSE_PROJECTS,ADD_COMMENTS`:route`/rest/api/3/mypermissions?issueId=${locator(key)}&permissions=BROWSE_PROJECTS,ADD_COMMENTS`,{method:"GET",headers});
   if(res.status!==200)return {browse:false,add:false};
   const body=await json(res,32768);
   const allowed=key=>{const p=body?.permissions?.[key];return p?.havePermission===true&&(rootIssueId===null||p.key===key&&p.type==="PROJECT")};
   return {browse:allowed("BROWSE_PROJECTS"),add:allowed("ADD_COMMENTS")};
  },
  async post(key,body,deadline){
   const issue=locator(key);
   if(rootIssueId!==null){
    // Only the known local guard (before invoking Jira) can certify no POST.
    try{if(await checkAdmission()!==true)return localDispatchBlock("JUDGE_ADMISSION_CHANGED")}catch{return localDispatchBlock("JUDGE_ADMISSION_CHANGED")}
    try{
     const now=clock();if(!Number.isSafeInteger(now)||now<0||now>8640000000000000||!deadline||!Number.isSafeInteger(deadline.expiresAt)||now>=deadline.expiresAt||new Date(now).toISOString().slice(0,10)!==deadline.day||typeof deadline.canDispatch!=="function"||deadline.canDispatch()!==true)return localDispatchBlock("JUDGE_DISPATCH_DEADLINE");
    }catch{return localDispatchBlock("JUDGE_DISPATCH_DEADLINE")}
   }
   const res=await requestJira(route`/rest/api/3/issue/${issue}/comment`,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({body})});
   if(res.status!==201)return {status:res.status};
   try{return {status:201,id:String((await json(res)).id??"")}}catch{return {status:201}}
  },
  async get(key,id){
   if(typeof id!=="string"||!/^[1-9][0-9]{0,30}$/.test(id))throw Error("COMMENT_ID_INVALID");
   const res=await requestJira(route`/rest/api/3/issue/${locator(key)}/comment/${id}`,{method:"GET",headers});
   return res.status===200?{status:200,comment:await json(res)}:{status:res.status};
  },
  async recent(key){
   const res=await requestJira(route`/rest/api/3/issue/${locator(key)}/comment?maxResults=20&orderBy=-created`,{method:"GET",headers});
   return res.status===200?{status:200,comments:(await json(res,262144)).comments}:{status:res.status};
  }
 };
}
