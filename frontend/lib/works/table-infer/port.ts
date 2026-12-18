/**
 * 출처에 맞는 추론 포트 하나. 어느 출처인지는 서버가 정해 내려 준다(components 는 환경값을 읽지 않는다).
 * 견본: 저장해 둔 답으로 도는 포트(replay 가 없으면 연결 없음). 실제: DeployEngine 중계 포트(짝 번호를 모르면 연결 없음).
 */
import type { InferenceTable } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"

import { realPort } from "./real-port"
import { replayPort } from "./replay"
import type { InferencePort } from "./run"

export function inferencePort(kind: SourceKind, table: InferenceTable): InferencePort | null {
  const versionId = table.spec.ai_model_version_id
  if (kind === "real") return typeof table.compositionId === "number" ? realPort({ versionId, compositionId: table.compositionId }) : null
  return table.replay ? replayPort(table.replay, versionId) : null
}
