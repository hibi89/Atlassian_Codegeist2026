// Both development and judge dispatch must leave time for an observed
// outcome, not only for issuing the external request. No authority grant.
export function dispatchTimeAllowed(elapsed,remaining){
 return Number.isFinite(elapsed)&&elapsed>=0&&elapsed<15000&&(remaining===undefined||Number.isFinite(remaining)&&remaining>=10000);
}
export function invocationDispatchGuard({monotonicNow,getContext}){
 const started=monotonicNow();
 return ()=>{
  try{
   const context=getContext();
   if(!context||typeof context!=="object")return false;
   const method=context.invocationRemainingTimeInMillis;
   if(method!==undefined&&typeof method!=="function")return false;
   return dispatchTimeAllowed(monotonicNow()-started,method===undefined?undefined:method.call(context));
  }catch{return false}
 };
}
