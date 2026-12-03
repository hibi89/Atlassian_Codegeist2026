import {createReviewService} from "../state/review-service.js";
import {createReportService} from "./approval/report-service.js";
import {createCommentService} from "./approval/comment-service.js";
import {judgePayload} from "./judge-business-runtime.js";
const denied=code=>({ok:false,code,authorization:"NONE",execution:"DISABLED"});
const reviewOps=Object.freeze({saveCurrentReview:"save",refreshSavedReview:"refresh",readSavedGraph:"history",revalidateSavedReview:"revalidate",repairSavedDraft:"repairDraft",recoverSavedReport:"recoverReport"});
const reportOps=Object.freeze({prepareReadOnlyReport:"prepare",approveReadOnlyReport:"approve",generateReadOnlyReport:"generate",revokeReadOnlyReport:"revoke"});
const commentOps=Object.freeze({prepareDemoComment:"prepare",approveDemoComment:"approve",executeDemoComment:"execute",revokeDemoComment:"revoke",reconcileDemoComment:"reconcile"});
export function createJudgeDispatch({digest,clock,nonce,readEvidence,preview,makeTransport,canDispatch}){
 return async function run({operation,args,context,target,store,checkAdmission,admitted}){
  if(!judgePayload(operation,args)||!admitted()||context?.extension?.issue?.key!=="HTF-2")return denied("JUDGE_BUSINESS_INPUT_INVALID");
  const scopedPreview=(c,i,record)=>preview(c,i,record,target.issue_id,target.project_id);
  const services={store,clock,digest,preview:scopedPreview,admitted,nonce,checkAdmission};
  if(operation==="readCurrentIssue")return readEvidence(context,target.issue_id,target.project_id);
  if(operation==="previewIntent")return scopedPreview(context,args.intent);
  if(Object.hasOwn(reviewOps,operation))return createReviewService(services)[reviewOps[operation]](context,args.intent??args.review_id);
  if(Object.hasOwn(reportOps,operation))return createReportService(services)[reportOps[operation]](context,args.review_id??args.request_id,args.expected_digest);
  if(Object.hasOwn(commentOps,operation)){
   const transport=makeTransport(target.issue_id,checkAdmission);
   return createCommentService({...services,allowedInstall:c=>c===context,transport,canDispatch})[commentOps[operation]](context,args.review_id??args.request_id,args.expected_digest);
  }
  return denied("JUDGE_OPERATION_DENIED");
 };
}
