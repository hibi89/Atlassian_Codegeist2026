import React,{useState,useRef} from "react";
import {invoke} from "@forge/bridge";
type Reply={ok:boolean;status?:string;code?:string;binding?:{audience:string;actor_ref:string;target_ref:string};expires_at?:number};
const hex=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export function JudgeEnrollment({onActivate}:{onActivate:(nonce:string,expires:number)=>void}){
 const [binding,setBinding]=useState<Reply["binding"]>(),[grant,setGrant]=useState(""),[nonce,setNonce]=useState(""),[revocation,setRevocation]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 const gate=useRef(false);
 async function call(operation:string,args:Record<string,unknown>):Promise<Reply>{return invoke<Reply>("judgeControl",{operation,args})}
 async function run(operation:"binding"|"enroll"|"inspect"|"revoke"){
  if(gate.current)return;gate.current=true;setBusy(true);setStatus("");
  try{
   let args:Record<string,unknown>={},lookup=nonce.trim();
   if(operation==="enroll"||operation==="revoke"){
    const raw=operation==="enroll"?grant:revocation;
    if(!raw||raw.length>8192){setStatus("Invalid signed file");return}
    try{args=JSON.parse(raw)}catch{setStatus("Invalid JSON");return}
    if(!args||typeof args!=="object"||Array.isArray(args)){setStatus("Invalid signed file");return}
    if(operation==="enroll"){
     lookup=(args.grant as {nonce?:string})?.nonce??"";
     if(!hex(lookup)){setStatus("Invalid enrollment reference in signed grant");return}
     // Preserve only the lookup hint before invoking. A lost response can
     // follow a committed enrollment, so never require resubmitting a grant.
     setNonce(lookup);setGrant("");
    }
    else setRevocation("");
   }
   if(operation==="inspect"){if(!hex(lookup)){setStatus("Invalid enrollment reference");return}args={nonce:lookup}}
   const result=await call(operation,args);
   setStatus(result?.ok?result.status??"Observed":result?.code??"Outcome unknown");
   if(operation==="binding"){
    const b=result?.binding;
    if(result.ok&&b&&hex(b.audience)&&hex(b.actor_ref)&&hex(b.target_ref))setBinding(b);
    else setBinding(undefined);
   }
   if(operation==="enroll"&&result.ok&&hex(lookup)){setNonce(lookup);setStatus("Enrollment recorded. Select Verify and open workbench to recheck current access.")}
   if(operation==="inspect"&&result.ok&&result.status==="ISOLATED_ENROLLMENT_CURRENT"&&hex(lookup)&&Number.isSafeInteger(result.expires_at)&&result.expires_at!>Date.now())onActivate(lookup,result.expires_at!);
  }catch{setStatus(operation==="enroll"?"Enrollment outcome unknown. Do not resubmit the signed grant. Verify the exact enrollment reference retained below.":"Outcome unknown. Do not blindly repeat the operation. Verify the exact enrollment reference if available.")}
  finally{gate.current=false;setBusy(false)}
 }
 return <section aria-label="Synthetic judge enrollment"><h2>Judge demo enrollment</h2><p>Open the designated synthetic HTF-2 issue. A project administrator obtains the observed binding and sends it to the owner through an approved private channel. Only an owner-signed grant can enroll this exact actor and target. Never paste a private key or real customer data.</p><button type="button" disabled={busy} onClick={()=>run("binding")}>Observe administrator binding</button>{binding&&<><label htmlFor="judge-binding">Binding for private owner verification</label><textarea id="judge-binding" readOnly value={JSON.stringify(binding,null,2)} rows={5}/></>}<label htmlFor="judge-grant">Owner-signed grant JSON</label><textarea id="judge-grant" value={grant} maxLength={8192} rows={4} disabled={busy} onChange={e=>setGrant(e.target.value)}/><button type="button" disabled={busy||!grant.trim()} onClick={()=>run("enroll")}>Submit exact signed grant</button><label htmlFor="judge-nonce">Enrollment nonce (lookup reference, not a permission)</label><input id="judge-nonce" maxLength={64} value={nonce} disabled={busy} onChange={e=>setNonce(e.target.value)}/><button type="button" disabled={busy||!hex(nonce.trim())} onClick={()=>run("inspect")}>Verify and open workbench</button><details><summary>Revoke a signed enrollment</summary><label htmlFor="judge-revocation">Owner-signed revocation JSON</label><textarea id="judge-revocation" rows={4} value={revocation} maxLength={8192} disabled={busy} onChange={e=>setRevocation(e.target.value)}/><button type="button" disabled={busy||!revocation.trim()} onClick={()=>run("revoke")}>Submit signed revocation</button></details><p role="status">{status}</p><p className="muted">Enrollment is not execution approval. Each action rechecks current scope and requires its own exact approval. 24 admitted requests per UTC day, one comment attempt per UTC day. No external AI in judge mode.</p></section>;
}
