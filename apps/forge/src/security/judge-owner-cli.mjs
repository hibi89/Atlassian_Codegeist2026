// Offline owner-side command. Never imported by Forge runtime or browser.
// No key creation, upload, network, environment variable secret, or overwrite.
import {createPrivateKey,createPublicKey,verify} from "node:crypto";
import {openSync,closeSync,writeFileSync,fstatSync,lstatSync,realpathSync,constants} from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {judgeGrantBytes} from "./judge-admission.js";
import {signJudgeGrant,signJudgeRevocation} from "./judge-owner-signing.js";
const repo=realpathSync(fileURLToPath(new URL("../../../../",import.meta.url)));
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=code=>{throw Error(code)};
function outside(root,target){
 const relative=path.relative(root,target);
 return relative===".."||relative.startsWith(".."+path.sep)||path.isAbsolute(relative);
}
function protectedPath(filename,root,{output=false}={}){
 if(typeof filename!=="string"||!path.isAbsolute(filename)||filename.length>1024||filename.includes("\0"))fail("JUDGE_FILE_PATH_INVALID");
 const parent=realpathSync(path.dirname(filename)),target=path.join(parent,path.basename(filename));
 if(!outside(root,target))fail("JUDGE_FILE_INSIDE_REPO_DENIED");
 if(output){
  // Resolve the directory before exclusive create; existing files are denied.
  return target;
 }
 const st=lstatSync(target);
 if(!st.isFile()||st.isSymbolicLink())fail("JUDGE_INPUT_FILE_INVALID");
 const resolved=realpathSync(target);
 if(!outside(root,resolved)||resolved!==target)fail("JUDGE_FILE_INSIDE_REPO_DENIED");
 return resolved;
}
function readBounded(filename,root,max,{secret=false}={}){
 const target=protectedPath(filename,root);
 const fd=openSync(target,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const st=fstatSync(fd);
  if(!st.isFile()||st.size<1||st.size>max||st.nlink!==1)fail("JUDGE_INPUT_FILE_INVALID");
  if(secret&&process.platform!=="win32"&&(st.mode&0o077)!==0)fail("JUDGE_PRIVATE_KEY_PERMISSIONS");
  // Read at most max+1 even if the file changes while open.
  const bytes=Buffer.alloc(max+1);
  let offset=0;
  while(offset<bytes.length){
   const count=readFileSyncBound(fd,bytes,offset,bytes.length-offset,null);
   if(!count)break;offset+=count;
  }
  if(offset!==st.size||offset>max)fail("JUDGE_INPUT_FILE_CHANGED");
  return bytes.subarray(0,offset);
 }finally{closeSync(fd)}
}
import {readSync as readFileSyncBound} from "node:fs";
function readJson(filename,root){return JSON.parse(readBounded(filename,root,8192).toString("utf8"));}
function readKey(filename,root){
 const bytes=readBounded(filename,root,8192,{secret:true});
 try{
  const key=createPrivateKey(bytes);
  if(key.type!=="private"||key.asymmetricKeyType!=="ed25519")fail("JUDGE_OWNER_KEY_INVALID");
  return key;
 }finally{bytes.fill(0)}
}
function writeNew(filename,root,value){
 const target=protectedPath(filename,root,{output:true});
 const fd=openSync(target,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|(constants.O_NOFOLLOW??0),0o600);
 try{writeFileSync(fd,JSON.stringify(value,null,2)+"\n",{encoding:"utf8"});}
 finally{closeSync(fd)}
}
export function parseOwnerArgs(args){
 if(!Array.isArray(args)||args.length!==10||!["issue","revoke"].includes(args[0])||args[1]!=="--input"||args[3]!=="--key-file"||args[5]!=="--output"||args[7]!=="--confirm-target"||args[9]!=="--confirm-offline-private-files"||!hex(args[8]))return null;
 return {operation:args[0],input:args[2],keyFile:args[4],output:args[6],target:args[8]};
}
export function runOwnerCommand(args,{root=repo,clock=Date.now}={}){
 const options=parseOwnerArgs(args);
 if(!options)fail("JUDGE_OWNER_ARGS_INVALID");
 const input=readJson(options.input,root),now=clock();
 if(!Number.isSafeInteger(now)||now<0)fail("JUDGE_OWNER_CLOCK_INVALID");
 let grant=null,binding=null;
 if(options.operation==="issue"){
  // The hash envelope is NOT proof of trusted delivery; owner must verify
  // actual judge identity and synthetic target via approved private channel.
  if(!exact(input,["audience","actor_ref","target_ref"])||![input.audience,input.actor_ref,input.target_ref].every(hex)||input.target_ref!==options.target)fail("JUDGE_OWNER_BINDING_INVALID");
  binding=input;
 }else{
  if(!exact(input,["grant","signature"])||input.grant?.target_ref!==options.target||typeof input.signature!=="string"||!/^[A-Za-z0-9_-]{86}$/.test(input.signature))fail("JUDGE_OWNER_GRANT_INVALID");
  judgeGrantBytes(input.grant);grant=input.grant;
 }
 // Confirm input and target before reading local private key.
 const key=readKey(options.keyFile,root);
 let result;
 if(binding)result=signJudgeGrant({binding,privateKey:key,issuedAt:now,confirm:true});
 else{
  const sig=Buffer.from(input.signature,"base64url");
  if(sig.length!==64||sig.toString("base64url")!==input.signature||!verify(null,judgeGrantBytes(grant),createPublicKey(key),sig))fail("JUDGE_OWNER_GRANT_SIGNATURE_INVALID");
  result={grant,grant_signature:input.signature,...signJudgeRevocation({grant,privateKey:key,issuedAt:now,confirm:true})};
 }
 writeNew(options.output,root,result);
 // Return only non-sensitive status. Never print or log key, binding, grant,
 // signature, arbitrary file path, or underlying exception string.
 return {ok:true,status:binding?"OFFLINE_GRANT_FILE_CREATED":"OFFLINE_REVOCATION_FILE_CREATED"};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const result=runOwnerCommand(process.argv.slice(2));console.log(result.status);}
 catch(e){console.error(/^JUDGE_[A-Z_]+$/.test(e?.message??"")?e.message:"JUDGE_OWNER_FILE_OR_KEY_ERROR");process.exitCode=1;}
}
