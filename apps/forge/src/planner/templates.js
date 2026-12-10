import { fail, issueHint } from "../security-context.js";
function intentPreview(input){
  if(typeof input!=="string"||input.length>300)return fail("UNSUPPORTED_INTENT");
  const value=input.trim().normalize("NFKC").toLowerCase().replace(/[.!?]+$/u,"").replace(/\s+/gu," ");
  const templates={
    "review change": {id:"change-review",title:"Evidence-backed change review",steps:["Read current issue","Check requirements and policy","Draft a bounded review comment for human approval"]},
    "coordinate incident": {id:"incident-coordinate",title:"Incident coordination",steps:["Read linked incident context","Compare ownership evidence","Draft a guarded response plan"]},
    "review release": {id:"release-review",title:"Release assurance",steps:["Read release context","Identify missing or conflicting evidence","Draft a read-only evidence report"]},
  };
  const aliases={
    "review change":"review change","review this change":"review change","review the change":"review change","변경 검토":"review change","변경 요청 검토":"review change",
    "coordinate incident":"coordinate incident","coordinate this incident":"coordinate incident","review incident":"coordinate incident","장애 대응":"coordinate incident","장애 검토":"coordinate incident",
    "review release":"review release","review this release":"review release","check release readiness":"review release","릴리스 검토":"review release","출시 준비 검토":"review release"
  };

  // A finite language, not an open-ended instruction parser. Only exact
  // approved phrases can select an existing intent. Diagnostic rules never grant one.
  const phrases={
    "review change":["please review this change","please review the change","review this change request","check this change request","assess this change","can you review this change","could you review this change","변경을 검토해 주세요","변경을 검토해주세요","변경 요청을 검토해 주세요","변경 요청을 검토해주세요","이 변경 사항을 검토해 주세요","이 변경 사항을 검토해주세요","변경 검토 부탁드립니다","변경 사항 검토"],
    "coordinate incident":["please coordinate this incident","please review this incident","help coordinate this incident","can you coordinate this incident","review this incident","assess this incident","장애 대응을 검토해 주세요","장애 대응을 검토해주세요","이 장애를 검토해 주세요","이 장애를 검토해주세요","장애 대응 계획을 검토해 주세요","장애 대응 계획을 검토해주세요","장애 대응 부탁드립니다"],
    "review release":["please review this release","please check release readiness","check this release","assess release readiness","can you review this release","is this release ready","릴리스를 검토해 주세요","릴리스를 검토해주세요","출시 준비 상태를 검토해 주세요","출시 준비 상태를 검토해주세요","이 릴리스를 검토해 주세요","이 릴리스를 검토해주세요","릴리스 검토 부탁드립니다","배포 준비 검토"]
  };
  for(const [canonical,variants] of Object.entries(phrases)){
    for(const phrase of variants)aliases[phrase]=canonical;
  }
  if(!Object.hasOwn(aliases,value)){
    if(/\b(?:not|never|don't|dont|do not|cannot|can't|without|avoid|stop)\b/u.test(value)||/하지\s*(?:마|말|않)|안\s*(?:해|하|검토|대응)|금지|말아|않[아을]/u.test(value))return fail("INTENT_NEGATED");
    const targets=[/\bchange(?:s| request)?\b|변경/u,/\bincident(?:s)?\b|장애/u,/\brelease(?:s)?\b|릴리스|출시|배포/u].filter(pattern=>pattern.test(value)).length;
    if(targets>1||/\b(?:either|or|and|then)\b|또는|혹은|그리고|동시에/u.test(value))return fail("INTENT_CLARIFICATION_REQUIRED");
    return fail("UNSUPPORTED_INTENT");
  }
  const t=templates[aliases[value]];
  return {ok:true,mode:"DETERMINISTIC_TEMPLATE",draft:{intentId:t.id,title:t.title,steps:t.steps,authorization:"NONE",effect:"PREVIEW_ONLY",status:"EVIDENCE_PENDING"}};
}

function contextPreview(context,input){
  const hint=issueHint(context);
  if(!hint.ok)return hint;
  const result=intentPreview(input);
  if(!result.ok)return result;
  return {...result,issueKey:hint.key};
}

export { intentPreview, contextPreview };
