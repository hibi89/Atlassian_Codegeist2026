// Local preflight: no network, credential reads, package installation, deploy or app writes.
import {spawnSync} from "node:child_process";
import {existsSync,readFileSync,lstatSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {serverNoticeFile} from "./distribution-notices.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
export function parsePreflightArgs(args){
 if(!Array.isArray(args)||![2,3].includes(args.length)||args[0]!=="--expected-sha"||!/^[a-f0-9]{40}$/.test(args[1])||args.length===3&&args[2]!=="--outputs-only")return null;
 return {sha:args[1],outputsOnly:args.length===3};
}
export function nativeTestArgs(script){
 if(typeof script!=="string"||!/^node --test(?: src\/[a-zA-Z0-9_./-]+\.test\.js)+$/.test(script))return null;
 const args=script.split(" ").slice(1);
 if(args.slice(1).some(p=>p.split("/").some(x=>x===".."||x===".")))return null;
 return args;
}
export function trackedClean(status,head,expected){
 return typeof status==="string"&&status.trim()===""&&typeof head==="string"&&head.trim()===expected;
}
// Exclude only the exact outputs of the existing dependency inventory script.
// Other non-ignored untracked app files can change bundler resolution or packaging.
export function untrackedAppClean(raw){
 if(typeof raw!=="string")return false;
 if(raw==="")return true;
 if(!raw.endsWith("\0"))return false;
 const generated=new Set(["dependency-inventory.json","third-party-notices-review.txt"]);
 return raw.slice(0,-1).split("\0").every(p=>generated.has(p));
}
// Git status may suppress assume-unchanged and skip-worktree paths.
export function sourceIndexClean(raw){
 if(typeof raw!=="string"||!raw.endsWith("\0"))return false;
 return raw.slice(0,-1).split("\0").every(p=>p.startsWith("H ")&&p.length>2);
}
// Only explicitly expected generated output and root Forge environment files
// may be ignored. Never read or display environment file contents.
export function ignoredAppClean(raw){
 if(typeof raw!=="string")return false;
 if(raw==="")return true;
 if(!raw.endsWith("\0"))return false;
 return raw.slice(0,-1).split("\0").every(p=>
  p===serverNoticeFile||
  /^\.env(?:\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)?$/.test(p)||
  /^src\/ui\/(?:dist|project-dist)\/(?:index\.html|app\.js|app\.css|app\.js\.LEGAL\.txt|app\.css\.LEGAL\.txt|white-tiger-ink\.jpg)$/.test(p));
}
function verifySourceInputs(){
 if(!sourceIndexClean(command("git",["ls-files","-v","-z","--","."],true,true)))throw Error("SOURCE_INDEX_FLAGS_UNSAFE");
 if(!ignoredAppClean(command("git",["ls-files","--others","--ignored","--exclude-standard","-z","--",".",":(exclude)node_modules/**",":(exclude).forge/**"],true,true)))throw Error("UNEXPECTED_IGNORED_APP_FILES");
}
function command(executable,args,quiet=false,preserveWhitespace=false){
 const r=spawnSync(executable,args,{cwd:root,encoding:"utf8",stdio:quiet?["ignore","pipe","pipe"]:"inherit",windowsHide:true,shell:false,timeout:300000});
 if(r.error||r.status!==0)throw Error("COMMAND_FAILED");
 return quiet?(preserveWhitespace?r.stdout:r.stdout.trim()):"";
}
export function validateArtifacts(base=root,{requireNotices=false}={}){
 const out=[];
 function directory(relative){
  const dir=path.join(base,relative),st=lstatSync(dir);
  if(!st.isDirectory()||st.isSymbolicLink())throw Error("ARTIFACT_DIRECTORY_INVALID");
  return dir;
 }
 function add(file){
  const target=path.join(base,file),st=lstatSync(target);
  if(!st.isFile()||st.isSymbolicLink()||st.size<=0||st.size>10*1024*1024)throw Error("ARTIFACT_MISSING_OR_SIZE_INVALID");
  const bytes=readFileSync(target);
  if(bytes.length!==st.size)throw Error("ARTIFACT_CHANGED_DURING_READ");
  out.push({file,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});
  return bytes;
 }
 add("package-lock.json");
 if(requireNotices||existsSync(path.join(base,serverNoticeFile)))add(serverNoticeFile);
 directory("src");directory("src/ui");
 const artworkName="white-tiger-ink.jpg";
 const required=["index.html","app.js","app.css"],optional=["app.js.LEGAL.txt","app.css.LEGAL.txt"];
 const permitted=new Set([...required,...optional,artworkName]);
 const artworkCopies=[];
 for(const relative of ["src/ui/dist","src/ui/project-dist"]){
  const dir=directory(relative),names=readdirSync(dir);
  if(names.some(n=>!permitted.has(n)))throw Error("UNEXPECTED_RESOURCE_OUTPUT");
  if(required.some(n=>!names.includes(n)))throw Error("ARTIFACT_MISSING_OR_SIZE_INVALID");
  if(requireNotices&&!names.includes("app.js.LEGAL.txt"))throw Error("PACKAGED_CLIENT_NOTICE_MISSING");
  for(const name of required){
   const bytes=add(relative+"/"+name);
   if(name!=="index.html"&&bytes.toString("utf8").includes("For license information please see "+name+".LEGAL.txt")&&!names.includes(name+".LEGAL.txt"))throw Error("LINKED_LEGAL_OUTPUT_MISSING");
   if(name==="app.js"&&bytes.includes(Buffer.from("./"+artworkName))!==names.includes(artworkName))throw Error("ARTWORK_REFERENCE_MISMATCH");
  }
  for(const name of optional)if(names.includes(name))add(relative+"/"+name);
  if(names.includes(artworkName)){
   const artwork=add(relative+"/"+artworkName);
   if(artwork.length<5||artwork.subarray(0,3).toString("hex")!=="ffd8ff"||artwork.subarray(-2).toString("hex")!=="ffd9")throw Error("ARTWORK_JPEG_INVALID");
   artworkCopies.push(artwork);
  }
 }
 if(artworkCopies.length!==0&&(artworkCopies.length!==2||!artworkCopies[0].equals(artworkCopies[1])))throw Error("ARTWORK_COPIES_MISMATCH");
 return out;
}
export function main(args){
 const opts=parsePreflightArgs(args);
 if(!opts){console.error("PREFLIGHT_ARGS_INVALID: --expected-sha <40 lowercase hex> [--outputs-only]");return 2;}
 try{
  if(process.versions.node.split(".")[0]!=="22")throw Error("NODE_22_REQUIRED");
  const head=command("git",["rev-parse","HEAD"],true),status=command("git",["status","--porcelain","--untracked-files=no"],true);
  if(!trackedClean(status,head,opts.sha))throw Error("SOURCE_HEAD_OR_TRACKED_FILES_MISMATCH");
  if(!untrackedAppClean(command("git",["ls-files","--others","--exclude-standard","-z","--","."],true,true)))throw Error("UNTRACKED_APP_FILES_PRESENT");
  verifySourceInputs();
  console.log("SOURCE_SHA="+head);
  console.log("NODE="+process.versions.node);
  if(!opts.outputsOnly){
   const pkg=JSON.parse(readFileSync(path.join(root,"package.json"),"utf8"));
   for(const name of ["test:smoke","test:p2"]){
    const argv=nativeTestArgs(pkg.scripts?.[name]);if(!argv)throw Error("TEST_COMMAND_INVALID");
    command(process.execPath,argv);
   }
   command(process.execPath,["src/ui/build.mjs"]);
  }
  for(const item of validateArtifacts(root,{requireNotices:true}))console.log(JSON.stringify(item));
  const finalHead=command("git",["rev-parse","HEAD"],true),finalStatus=command("git",["status","--porcelain","--untracked-files=no"],true);
  if(!trackedClean(finalStatus,finalHead,opts.sha)||!untrackedAppClean(command("git",["ls-files","--others","--exclude-standard","-z","--","."],true,true)))throw Error("SOURCE_CHANGED_DURING_CHECK");
  verifySourceInputs();
  console.log("LOCAL_PREFLIGHT="+(opts.outputsOnly?"OUTPUTS_ONLY_PASS":"TEST_AND_BUILD_PASS"));
  console.log("FORGE_LINT=NOT_RUN; LIVE_DEPLOY=NOT_RUN; BROWSER=NOT_RUN");
  return 0;
 }catch(e){console.error("LOCAL_PREFLIGHT_FAILED="+(typeof e?.message==="string"&&/^[A-Z0-9_]+$/.test(e.message)?e.message:"LOCAL_CHECK_UNKNOWN"));return 1;}
}
if(import.meta.main??(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)))process.exitCode=main(process.argv.slice(2));
