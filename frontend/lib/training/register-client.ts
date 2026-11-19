// 학습 결과로 모델 판을 한 번에 등록한다(같은 출처 /api/train-runs/<잡>/registration 중계).
import { post, type RegisteredTrain } from "@/lib/register/client"
import type { RegisterDraft } from "./register-view"

export const registerFromTrain = (jobId: number, draft: RegisterDraft) =>
  post<RegisteredTrain>(`/api/train-runs/${jobId}/registration`, undefined, {
    "X-Model-Name": encodeURIComponent(draft.name),
    "X-Task-Type": encodeURIComponent(draft.taskType),
  })
