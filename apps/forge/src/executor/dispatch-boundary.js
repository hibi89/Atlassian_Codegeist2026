// In-process proof of a known local block before the Jira request is called.
// An HTTP response or arbitrary exception cannot manufacture this symbol.
const localBlock=Symbol("local dispatch block");
const allowed=new Set(["JUDGE_ADMISSION_CHANGED","JUDGE_DISPATCH_DEADLINE"]);
export function localDispatchBlock(code){
 if(!allowed.has(code))throw Error("LOCAL_BLOCK_CODE_INVALID");
 return Object.freeze({[localBlock]:true,code});
}
export function localDispatchBlockCode(value){
 return value?.[localBlock]===true&&allowed.has(value.code)?value.code:null;
}
