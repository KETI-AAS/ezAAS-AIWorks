// 표 파일을 줄로 풀어 보낼지, 파일 그대로 큰 추론에 넣을지 가르는 순수 판단. React 없음.
import { ONLINE_TABLE_HINT_BYTES, type InputLimits } from "./checks"

export type TableFileInput = {
  fileBytes: number
  missingRequired: string[]
  extraColumns: string[]
  errorCount: number
  limits: InputLimits
}

export type TableFilePlan =
  | { route: "rows"; reason?: string }
  | { route: "file-job" }
  | { route: "blocked"; limit: number }

export function tableFilePlan(a: TableFileInput): TableFilePlan {
  if (a.fileBytes <= (a.limits.onlineTable ?? ONLINE_TABLE_HINT_BYTES)) return { route: "rows" }
  if (a.limits.jobInput !== null && a.fileBytes > a.limits.jobInput) return { route: "blocked", limit: a.limits.jobInput }
  if (a.missingRequired.length > 0 || a.errorCount > 0) return { route: "rows" }
  if (a.extraColumns.length > 0) {
    // 엔진은 파일의 모든 열을 모델에 넘기므로 명세 밖 열이 있으면 파일 그대로는 못 넣는다.
    return { route: "rows", reason: `명세에 없는 열(${a.extraColumns.join(", ")})이 있어 파일 그대로 넣지 않고 줄로 보냅니다.` }
  }
  return { route: "file-job" }
}
