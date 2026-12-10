import { build } from "esbuild";
import { appendFile, mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {bundlePackageTrace} from "../../scripts/bundle-license-trace.mjs";
import { distributionNotices, serverNoticeFile, serverPackagePaths } from "../../scripts/distribution-notices.mjs";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "dist");
const root=path.resolve(here,"../..");
const lock=JSON.parse(await readFile(path.join(root,"package-lock.json"),"utf8"));
async function appendNotices(name, result, directory) {
  const trace = bundlePackageTrace(result.metafile, lock);
  if (trace.unmapped_input_count !== 0) throw new Error("UNMAPPED_PACKAGED_DEPENDENCY");
  const notices = distributionNotices(root, lock, trace.packages.map(entry => entry.path));
  await appendFile(path.join(directory, "app.js.LEGAL.txt"), "\n" + notices);
  console.log("CG_CUSTOM_UI_BUNDLE_TRACE:" + JSON.stringify({ bundle: name, ...trace }));
}
const copyResources=directory=>Promise.all([
  copyFile(path.join(here,"index.html"),path.join(directory,"index.html")),
  copyFile(path.join(here,"assets","white-tiger-ink.jpg"),path.join(directory,"white-tiger-ink.jpg"))
]);
await mkdir(out, { recursive: true });
const issueBuild=await build({ absWorkingDir:root,metafile:true,entryPoints: [path.join(here, "main.tsx")], outfile: path.join(out, "app.js"), bundle: true, minify: true, platform: "browser", target: "es2022", jsx: "automatic", legalComments: "linked", define: { "process.env.NODE_ENV": '"production"' } });
await copyResources(out);
await appendNotices("issue", issueBuild, out);

const projectOut=path.join(here,"project-dist");
await mkdir(projectOut,{recursive:true});
const projectBuild=await build({absWorkingDir:root,metafile:true,entryPoints:[path.join(here,"project.tsx")],outfile:path.join(projectOut,"app.js"),bundle:true,minify:true,platform:"browser",target:"es2022",jsx:"automatic",legalComments:"linked",define:{"process.env.NODE_ENV":'"production"'}});
await copyResources(projectOut);

await appendNotices("project", projectBuild, projectOut);
await writeFile(path.join(root, serverNoticeFile), distributionNotices(root, lock, serverPackagePaths));
