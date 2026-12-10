import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {sourceIndexClean,ignoredAppClean,validateArtifacts} from "../../scripts/live-preflight.mjs";

test("preflight rejects hidden tracked source changes in a real temporary Git repository",()=>{
 const dir=mkdtempSync(path.join(tmpdir(),"cg-preflight-"));
 const git=(...args)=>execFileSync("git",args,{cwd:dir,encoding:"utf8",stdio:["ignore","pipe","pipe"]});
 try{
  git("init","-q");
  writeFileSync(path.join(dir,"code.js"),"original");
  git("add","code.js");
  git("-c","user.name=fixture","-c","user.email=fixture@example.invalid","commit","-qm","synthetic");
  assert.equal(sourceIndexClean(git("ls-files","-v","-z","--",".")),true);
  for(const flag of ["assume-unchanged","skip-worktree"]){
   git("update-index","--"+flag,"code.js");
   writeFileSync(path.join(dir,"code.js"),"changed");
   assert.equal(git("status","--porcelain","--untracked-files=no").trim(),"");
   assert.equal(sourceIndexClean(git("ls-files","-v","-z","--",".")),false);
   writeFileSync(path.join(dir,"code.js"),"original");
   git("update-index","--no-"+flag,"code.js");
  }
  assert.equal(sourceIndexClean(git("ls-files","-v","-z","--",".")),true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("preflight ignored source scan excludes dependency/cache directories but detects ignored inputs",()=>{
 const dir=mkdtempSync(path.join(tmpdir(),"cg-preflight-"));
 const git=(...args)=>execFileSync("git",args,{cwd:dir,encoding:"utf8",stdio:["ignore","pipe","pipe"]});
 const put=(name,value="synthetic")=>{const p=path.join(dir,name);mkdirSync(path.dirname(p),{recursive:true});writeFileSync(p,value);};
 const scan=()=>git("ls-files","--others","--ignored","--exclude-standard","-z","--",".",":(exclude)node_modules/**",":(exclude).forge/**");
 try{
  git("init","-q");
  put(".gitignore","node_modules/\n.forge/\n.env\n.env.*\n*.log\nsrc/ui/dist/\nsrc/ui/project-dist/\n");
  put(".env");put(".env.local");put("node_modules/cache");put(".forge/cache");
  put("src/ui/dist/app.js");put("src/ui/project-dist/app.js.LEGAL.txt");
  assert.equal(ignoredAppClean(scan()),true);
  put("src/hidden.log");
  assert.equal(ignoredAppClean(scan()),false);
  rmSync(path.join(dir,"src/hidden.log"));
  put("src/ui/dist/unexpected.js");
  assert.equal(ignoredAppClean(scan()),false);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("preflight source input parsers reject malformed lists and unknown ignored paths",()=>{
 for(const raw of ["","H file","h file\0","S file\0","H \0",null])assert.equal(sourceIndexClean(raw),false);
 for(const raw of ["src/hidden.log\0","src/ui/dist/sub/app.js\0","src/ui/dist/sub/white-tiger-ink.jpg\0",".env.local/child\0",".env\n\0",null])assert.equal(ignoredAppClean(raw),false);
 assert.equal(ignoredAppClean(""),true);
 assert.equal(ignoredAppClean("src/ui/dist/app.css.LEGAL.txt\0src/ui/project-dist/white-tiger-ink.jpg\0.env.local\0"),true);
});
test("preflight checks packaged notices and identical referenced artwork",()=>{
 const dir=mkdtempSync(path.join(tmpdir(),"cg-preflight-artwork-"));
 const issue="src/ui/dist",project="src/ui/project-dist",artwork="white-tiger-ink.jpg";
 const put=(name,value="synthetic")=>{const target=path.join(dir,name);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,value);};
 try{
  put("package-lock.json");
  for(const resource of [issue,project]){
   put(resource+"/index.html");put(resource+"/app.css");put(resource+"/app.js");
  }
  assert.equal(validateArtifacts(dir).length,7);
  assert.throws(()=>validateArtifacts(dir,{requireNotices:true}),/ARTIFACT_MISSING|ENOENT/);
  put("THIRD_PARTY_NOTICES.txt");
  assert.throws(()=>validateArtifacts(dir,{requireNotices:true}),/PACKAGED_CLIENT_NOTICE_MISSING/);
  for(const resource of [issue,project])put(resource+"/app.js.LEGAL.txt");
  assert.equal(validateArtifacts(dir,{requireNotices:true}).length,10);
  for(const resource of [issue,project])put(resource+"/app.js",'"./white-tiger-ink.jpg"');
  assert.throws(()=>validateArtifacts(dir),/ARTWORK_REFERENCE_MISMATCH/);
  const image=Buffer.from("ffd8ff01ffd9","hex");
  for(const resource of [issue,project])put(resource+"/"+artwork,image);
  assert.equal(validateArtifacts(dir).filter(file=>file.file.endsWith(artwork)).length,2);
  put(project+"/"+artwork,Buffer.from("ffd8ff02ffd9","hex"));
  assert.throws(()=>validateArtifacts(dir),/ARTWORK_COPIES_MISMATCH/);
  put(project+"/"+artwork,"not a jpeg");
  assert.throws(()=>validateArtifacts(dir),/ARTWORK_JPEG_INVALID/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
