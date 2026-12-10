// Deterministic layout of the actual DAG. Never invent edges or hide a failed graph.
export function layoutGraph(nodes,edges){
 if(!Array.isArray(nodes)||!Array.isArray(edges)||!nodes.length||nodes.length>80||edges.length>180)return null;
 const ids=new Set(),depth=new Map(),out=new Map(),incoming=new Map();
 for(const n of nodes){if(!n||typeof n.id!=="string"||ids.has(n.id))return null;ids.add(n.id);depth.set(n.id,0);out.set(n.id,[]);incoming.set(n.id,0)}
 const seen=new Set();
 for(const e of edges){if(!ids.has(e?.from_dependency)||!ids.has(e?.to_dependent))return null;const k=JSON.stringify([e.from_dependency,e.to_dependent]);if(seen.has(k))return null;seen.add(k);out.get(e.from_dependency).push(e.to_dependent);incoming.set(e.to_dependent,incoming.get(e.to_dependent)+1)}
 const order=[...ids].filter(id=>incoming.get(id)===0).sort();
 for(let i=0;i<order.length;i++){const id=order[i];for(const to of out.get(id)){depth.set(to,Math.max(depth.get(to),depth.get(id)+1));incoming.set(to,incoming.get(to)-1);if(incoming.get(to)===0)order.push(to)}}
 if(order.length!==ids.size||Math.max(...depth.values())>12)return null;
 const lanes=new Map(),positions={};let maxRows=0;
 for(const n of nodes){const d=depth.get(n.id);if(!lanes.has(d))lanes.set(d,[]);lanes.get(d).push(n)}
 // Align sparse lanes around the actual graph's vertical center, not at the
 // top of a long column. A deterministic forward/backward barycenter sweep
 // orders nodes by their recorded neighbors; neither nodes nor edges change.
 const levels=[...lanes.keys()].sort((a,b)=>a-b);
 const parents=new Map([...ids].map(id=>[id,[]]));
 for(const e of edges)parents.get(e.to_dependent).push(e.from_dependency);
 for(const group of lanes.values()){group.sort((a,b)=>a.id.localeCompare(b.id));maxRows=Math.max(maxRows,group.length)}
 const rank=new Map();
 const rankLane=group=>group.forEach((n,i)=>rank.set(n.id,(i+.5)/group.length));
 for(const group of lanes.values())rankLane(group);
 const sweep=(sequence,links)=>{for(const d of sequence){const group=lanes.get(d);const score=n=>{const related=links.get(n.id);return related.length?related.reduce((sum,id)=>sum+rank.get(id),0)/related.length:rank.get(n.id)};group.sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id));rankLane(group)}};
 sweep(levels,parents);sweep([...levels].reverse(),out);sweep(levels,parents);
 const columns=[];
 for(const d of levels){const group=lanes.get(d),x=20+d*172;const kinds=[...new Set(group.map(n=>n.kind).filter(k=>typeof k==="string"))];columns.push({x,label:kinds.length===1?kinds[0]:"STAGE "+(d+1)});group.forEach((n,i)=>{Object.defineProperty(positions,n.id,{value:{x,y:42+(maxRows-group.length)*32+i*64},enumerable:true})})}
 return {positions,columns,width:Math.max(220,Math.max(...depth.values())*172+172),height:Math.max(116,maxRows*64+42)};
}

// Presentation only: direct neighbors, never a computed authorization or impact closure.
export function inspectNeighbors(nodes,edges,id){
 const known=new Map(nodes.map(n=>[n.id,n]));
 if(!known.has(id))return {incoming:[],outgoing:[]};
 const incoming=[],outgoing=[];
 for(const e of edges){
  if(!known.has(e.from_dependency)||!known.has(e.to_dependent))continue;
  if(e.to_dependent===id)incoming.push({id:e.from_dependency,label:known.get(e.from_dependency).label,relation:e.relation});
  if(e.from_dependency===id)outgoing.push({id:e.to_dependent,label:known.get(e.to_dependent).label,relation:e.relation});
 }
 return {incoming,outgoing};
}

// Labels are display-only projections of the CURRENT authorized preview.
// Match check nodes by their exact incoming claim IDs, not order or guessed names.
export function describePreviewNodes(graph,evidence,review,policy){
 const nodes=Array.isArray(graph?.nodes)?graph.nodes:[],edges=Array.isArray(graph?.edges)?graph.edges:[];
 const sources=new Map((evidence?.sources??[]).map(s=>[s.source_ref,s.uri]));
 const claims=new Map((evidence?.claims??[]).filter(c=>sources.has(c.source_ref)).map(c=>[c.claim_id,c]));
 const byId=new Map(nodes.map(n=>[n.id,n])),incoming=new Map();
 for(const e of edges)if(e.relation==="COMPARE_CLAIM"&&byId.get(e.from_dependency)?.kind==="CLAIM"&&byId.get(e.to_dependent)?.kind==="CHECK"){
  if(!incoming.has(e.to_dependent))incoming.set(e.to_dependent,[]);
  incoming.get(e.to_dependent).push(byId.get(e.from_dependency).ref);
 }
 const key=ids=>JSON.stringify([...ids].sort());
 const checks=new Map();
 for(const c of review?.checks??[])if(Array.isArray(c.claim_ids)&&c.claim_ids.length&&new Set(c.claim_ids).size===c.claim_ids.length&&c.claim_ids.every(id=>claims.has(id))){
  const k=key(c.claim_ids);checks.set(k,checks.has(k)?null:c);
 }
 const subject=c=>sources.get(c.subject)??((c.predicate?.startsWith("jira.")||c.predicate==="confluence.page_version")?"Observed source":c.subject);
 // Only compact already-authorized fields. Keep exact original labels/details in the inspector.
 const predicateTitles=new Map([["ownership.reported_team","Reported owner"],["test.reported_result","Reported test"],["jira.status","Issue status"],["jira.issue_type","Issue type"],["confluence.page_version","Page version"]]);
 const checkTitles=new Map([["ownership.reported_team","Ownership check"],["test.reported_result","Test result check"],["jira.status","Status check"],["jira.issue_type","Issue type check"],["confluence.page_version","Version check"]]);
 const predicateTitle=predicate=>predicateTitles.get(predicate)??String(predicate??"Claim");
 const checkTitle=predicate=>checkTitles.get(predicate)??"Recorded check";
 return nodes.map((n,i)=>{
  let label=n.kind+" "+(i+1),detail="Observed preview only",state="OBSERVED_PREVIEW",canvasTitle,canvasSubtitle;
  if(n.kind==="SOURCE"){label=sources.get(n.ref)??"Source details unavailable";}
  if(n.kind==="CLAIM"){const c=claims.get(n.ref);if(c){label=c.predicate+" · "+subject(c);detail="Reported value: "+c.value+" · "+c.status;canvasTitle=predicateTitle(c.predicate);canvasSubtitle=String(c.value??"Unknown value");}else{label="Claim details unavailable";state="UNKNOWN_DETAILS";}}
  if(n.kind==="CHECK"){const ids=incoming.get(n.id),c=ids&&new Set(ids).size===ids.length?checks.get(key(ids)):null;if(c){label=c.predicate+" · "+subject(c);detail=c.status+" · "+(c.reason??"Reason unavailable");state=c.status==="CONFLICT_FOUND"?"CONFLICT_FOUND":"OBSERVED_PREVIEW";canvasTitle=checkTitle(c.predicate);canvasSubtitle=String(c.status??"Unknown status").replaceAll("_"," ");}else{label="Check details unavailable";state="UNKNOWN_DETAILS";}}
  if(n.kind==="POLICY"){label="Policy · "+(policy?.decision??"Not assessed");detail=policy?.reason??"Reason unavailable";state=policy?.decision==="DENY"||policy?.decision==="REVIEW"?"POLICY_REVIEW":"OBSERVED_PREVIEW";}
  if(n.kind==="PLAN"){label="Typed review plan";detail="Draft only · no execution authorization";}
  return {id:n.id,kind:n.kind,label,detail,state,...(canvasTitle?{canvasTitle,canvasSubtitle}:{})};
 });
}

// Inspect the returned topology only; not the server's invalidation closure.
export function traceVisibleGraph(nodes,edges,selected,direction){
 if(!Array.isArray(nodes)||!Array.isArray(edges)||nodes.length>620||edges.length>1524||!["upstream","downstream"].includes(direction))return null;
 const ids=new Set(),links=new Map(),degree=new Map(),out=new Map(),pairs=new Set();
 for(const n of nodes){if(typeof n?.id!=="string"||ids.has(n.id))return null;ids.add(n.id);links.set(n.id,[]);out.set(n.id,[]);degree.set(n.id,0)}
 if(!ids.has(selected))return null;
 for(const [i,e] of edges.entries()){
  if(!ids.has(e?.from_dependency)||!ids.has(e?.to_dependent))return null;
  const key=JSON.stringify([e.from_dependency,e.to_dependent,e.relation]);if(pairs.has(key))return null;pairs.add(key);
  const from=e.from_dependency,to=e.to_dependent;out.get(from).push(to);degree.set(to,degree.get(to)+1);
  links.get(direction==="upstream"?to:from).push({id:direction==="upstream"?from:to,index:i});
 }
 const queue=[...ids].filter(id=>degree.get(id)===0);
 for(let i=0;i<queue.length;i++)for(const id of out.get(queue[i])){degree.set(id,degree.get(id)-1);if(degree.get(id)===0)queue.push(id)}
 if(queue.length!==ids.size)return null;
 const visited=new Set([selected]),edgeIndices=new Set(),pending=[selected];
 for(let i=0;i<pending.length;i++)for(const link of links.get(pending[i])){edgeIndices.add(link.index);if(!visited.has(link.id)){visited.add(link.id);pending.push(link.id)}}
 return {nodeIds:[...visited],edgeIndices:[...edgeIndices]};
}

// Local node lookup; a filter never rewrites the graph or the selected node.
export function visibleNodeSearch(nodes,query,kind="all"){
 if(!Array.isArray(nodes)||nodes.length>620||typeof query!=="string"||query.length>160||typeof kind!=="string")return null;
 const ids=new Set(),kinds=new Set();
 for(const n of nodes){if(typeof n?.id!=="string"||typeof n.label!=="string"||typeof n.kind!=="string"||ids.has(n.id))return null;ids.add(n.id);kinds.add(n.kind)}
 if(kind!=="all"&&!kinds.has(kind))return null;
 const needle=query.trim().toLowerCase();
 return {kinds:[...kinds].sort(),matches:nodes.filter(n=>(kind==="all"||n.kind===kind)&&[n.label,n.kind,n.state??"",n.id].join(" ").toLowerCase().includes(needle))};
}

// Fit is a presentation scale, not a graph transformation. Very small screens
// retain bounded internal scrolling rather than rendering illegible zero-size nodes.
export function graphFitZoom(available,width){
 if(!Number.isFinite(available)||!Number.isFinite(width)||width<=0)return 100;
 return Math.max(25,Math.min(100,Math.floor(Math.max(1,available)/width*100)));
}

// Display-only projection of recorded conflict paths. Keep all ancestors and
// descendants of every observed conflicting check, with the original edge
// indices for trace highlighting. Never infer a policy or hide the full graph.
export function conflictPathView(nodes,edges){
 if(!layoutGraph(nodes,edges))return null;
 const roots=nodes.filter(n=>n.kind==="CHECK"&&n.state==="CONFLICT_FOUND");
 if(!roots.length)return null;
 const ids=new Set();
 for(const root of roots)for(const direction of ["upstream","downstream"]){
  const traced=traceVisibleGraph(nodes,edges,root.id,direction);
  if(!traced)return null;
  for(const id of traced.nodeIds)ids.add(id);
 }
 const selectedNodes=nodes.filter(n=>ids.has(n.id));
 const indices=edges.map((e,i)=>ids.has(e.from_dependency)&&ids.has(e.to_dependent)?i:-1).filter(i=>i>=0);
 const selectedEdges=indices.map(i=>edges[i]);
 if(selectedNodes.length===nodes.length||!layoutGraph(selectedNodes,selectedEdges))return null;
 return {nodes:selectedNodes,edges:selectedEdges,indices,rootId:roots[0].id,conflicts:roots.length};
}
