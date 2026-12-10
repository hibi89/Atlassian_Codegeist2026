// esbuild output-input evidence, not a legal clearance or deployed bundle attestation.
export function bundlePackageTrace(meta,lock){
 if(!meta?.outputs||!lock?.packages)throw Error("BUNDLE_TRACE_INPUT_INVALID");
 const packages=Object.keys(lock.packages).filter(k=>k.startsWith("node_modules/")).sort((a,b)=>b.length-a.length);
 const counts=new Map(),unmapped=new Set();
 let outputCount=0,dependencyInputCount=0;
 for(const [out,detail] of Object.entries(meta.outputs)){
  if(!/\.(js|css)$/.test(out))continue;
  outputCount++;
  if(!detail?.inputs||typeof detail.inputs!=="object")throw Error("BUNDLE_TRACE_OUTPUT_INVALID");
  for(const [file,info] of Object.entries(detail.inputs)){
   const input=file.replaceAll("\\","/").replace(/^\.\//,"");
   if(!input.includes("node_modules/"))continue;
   if(!Number.isSafeInteger(info?.bytesInOutput)||info.bytesInOutput<0)throw Error("BUNDLE_TRACE_BYTES_INVALID");
   if(!info.bytesInOutput)continue;
   dependencyInputCount++;
   const key=packages.find(p=>input.startsWith(p+"/"));
   // A nested dependency that is absent from the lock cannot be attributed to
   // its enclosing package. Report the gap without logging arbitrary paths.
   if(!key||input.slice(key.length+1).includes("/node_modules/")||input.slice(key.length+1).startsWith("node_modules/")){unmapped.add(input);continue}
   const previous=counts.get(key)??{path:key,version:lock.packages[key].version,bytes_in_output:0,input_contributions:0};
   previous.bytes_in_output+=info.bytesInOutput;previous.input_contributions++;counts.set(key,previous);
  }
 }
 if(!outputCount)throw Error("BUNDLE_TRACE_OUTPUT_MISSING");
 return {scope:"ESBUILD_CUSTOM_UI_OUTPUT_CONTRIBUTIONS_ONLY",output_count:outputCount,dependency_input_contributions:dependencyInputCount,unmapped_input_count:unmapped.size,packages:[...counts.values()].sort((a,b)=>a.path.localeCompare(b.path)),legal_status:"NOT_REVIEWED"};
}
