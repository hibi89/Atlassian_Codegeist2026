// One invocation-local physical KVS request budget, including daily admission
// and a project's bounded query. No global mutable counter or retry.
export function boundedDevelopmentKvs(kvs){
 let reads=0,writes=0;
 function readSlot(){if(reads>=64)throw Error("DEVELOPMENT_TOTAL_READ_LIMIT");reads++}
 function writeSlot(){if(writes>=12)throw Error("DEVELOPMENT_TOTAL_WRITE_LIMIT");writes++}
 return {
  async get(...args){readSlot();return kvs.get(...args)},
  async set(...args){writeSlot();return kvs.set(...args)},
  async readQuery(query){if(typeof query!=="function")throw Error("DEVELOPMENT_QUERY_INVALID");readSlot();return query(kvs)},
  remainingReads:()=>64-reads,
  remainingWrites:()=>12-writes
 };
}
