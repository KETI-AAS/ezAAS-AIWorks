/**
 * 출처에 맞는 학습 포트 하나. 어느 출처인지는 서버가 정해 내려 준다(components 는 환경값을 읽지 않는다).
 * 견본: 저장해 둔 기록으로 도는 포트(기록이 없으면 연결 없음). 실제: DeployEngine 중계 포트(요청 본문을 못 만들면 연결 없음).
 */
import type { TrainReplay, TrainRunBody } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { realTrainPort } from "@/lib/training/real-port"

import { replayPort, type TrainPort } from "./replay"

export function trainPort(kind: SourceKind, p: { replay: TrainReplay | null; body: TrainRunBody | null; datasetName: string | null }): TrainPort | null {
  if (kind === "real") return p.body ? realTrainPort({ body: p.body, datasetName: p.datasetName }) : null
  return p.replay ? replayPort(p.replay, p.datasetName) : null
}
