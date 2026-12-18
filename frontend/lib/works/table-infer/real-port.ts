/**
 * 실제 추론 포트 — 같은 출처의 /api/deploy-engine 중계를 통해 DeployEngine 을 부른다(브라우저에서). 주소 · 환경값은 모른다.
 * 돌려주는 꼴은 run.ts 의 InferencePort 와 같고, 견본 포트(replay.ts)와 같은 흐름 시험이 둘 다 돈다.
 * 오류는 엔진이 준 코드 그대로(client.ts 가 messages.ts 로 글을 고른다). 지어낸 성공 없음.
 * 기다리는 타이머와 경과 시간을 다시 그리는 타이머, 단계 시간을 재는 시계는 이 파일에만 둔다(표 갈래 파일들에는 타이머가 없다는 시험이 있다).
 */
import { newClientKey } from "@/lib/client-key"
import * as engine from "@/lib/deploy-engine/client"
import type { DeployEngineResult, InferenceResultBody } from "@/lib/data-source/contract"

import type { InferencePort } from "./run"

export type RealPortOptions = {
  versionId: number
  /** 몸통의 aas_composition_id. 카탈로그 짝 번호. */
  compositionId: number
  /** 다음에 물을 때까지 기다리는 법. 시험이 바꿔 끼운다. */
  pause?: (seconds: number) => Promise<void>
  /** 눌 때마다 하나인 요청 열쇠. 시험이 바꿔 끼운다. */
  newKey?: () => string
  /** 단계 시간을 재는 시계(ms). 시험이 가짜 시계를 끼운다. */
  now?: () => number
  /** 1초마다 부르는 법. 시험이 바꿔 끼운다. */
  watch?: (onTick: () => void) => () => void
}

const sleepFor = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(seconds, 0) * 1000))
const requestKey = () => newClientKey()
const clock = () => Date.now()
const everySecond = (onTick: () => void) => {
  const id = setInterval(onTick, 1000)
  return () => clearInterval(id)
}

export function realPort({ versionId, compositionId, pause = sleepFor, newKey = requestKey, now = clock, watch = everySecond }: RealPortOptions): InferencePort {
  return {
    serving: () => engine.getModelVersion(versionId),
    wake: () => engine.wakeModel(versionId),
    sleep: () => engine.sleepModel(versionId),
    // 숫자는 숫자로 — 줄은 입력 쪽(prepareInput)이 칸 종류대로 만든 그대로 보낸다. 큰 파일 올리기 길은 아직 없어 줄로 보낸다.
    send: (input) => engine.predict(versionId, compositionId, input.rows, newKey()),
    job: (jobId) => engine.getInferenceJob(jobId),
    jobLogs: (jobId, after) => engine.getInferenceJobLogs(jobId, after),
    async result(ref): Promise<DeployEngineResult<InferenceResultBody>> {
      if ("result_id" in ref) return engine.getInferenceResult(ref.result_id)
      // 잡이 끝났다는 것까지만 잡 조회가 알려 준다 — 결과 번호를 받아 결과 본문을 다시 읽는다.
      const made = await engine.getJobResult(ref.job_id)
      if (made.kind !== "ok") return made
      return engine.getInferenceResult(made.data.result_id)
    },
    pause,
    now,
    watch,
  }
}
