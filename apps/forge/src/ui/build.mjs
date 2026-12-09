import { build } from "esbuild";
import { mkdir, copyFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {bundlePackageTrace} from "../../scripts/bundle-license-trace.mjs";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "dist");
const root=path.resolve(here,"../..");
const lock=JSON.parse(await readFile(path.join(root,"package-lock.json"),"utf8"));
const trace=(name,result)=>console.log("CG_CUSTOM_UI_BUNDLE_TRACE:"+JSON.stringify({bundle:name,...bundlePackageTrace(result.metafile,lock)}));
const copyResources=directory=>Promise.all([
  copyFile(path.join(here,"index.html"),path.join(directory,"index.html")),
  copyFile(path.join(here,"assets","white-tiger-ink.jpg"),path.join(directory,"white-tiger-ink.jpg"))
]);
await mkdir(out, { recursive: true });
const issueBuild=await build({ absWorkingDir:root,metafile:true,entryPoints: [path.join(here, "main.tsx")], outfile: path.join(out, "app.js"), bundle: true, minify: true, platform: "browser", target: "es2022", jsx: "automatic", legalComments: "linked", define: { "process.env.NODE_ENV": '"production"' } });
await copyResources(out);
trace("issue",issueBuild);

const projectOut=path.join(here,"project-dist");
await mkdir(projectOut,{recursive:true});
const projectBuild=await build({absWorkingDir:root,metafile:true,entryPoints:[path.join(here,"project.tsx")],outfile:path.join(projectOut,"app.js"),bundle:true,minify:true,platform:"browser",target:"es2022",jsx:"automatic",legalComments:"linked",define:{"process.env.NODE_ENV":'"production"'}});
await copyResources(projectOut);

trace("project",projectBuild);
