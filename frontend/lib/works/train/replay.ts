/**
 * 학습 포트의 꼴과, 저장해 둔 학습 기록을 들려주는 견본 포트. 견본 포트는 값을 하나도 갖지 않고, 시간으로 넘기지 않는다 — read 를 부를 때 한 칸.
 * 실제 포트(lib/training/real-port.ts)와 같은 꼴: 모든 부름이 약속(Promise)이고 DeployEngine 부름 결과 꼴(DeployEngineResult)을 돌려준다.
 */
import type { DeployEngineResult, TrainReplay, TrainRunSnapshot } from "@/lib/data-source/contract"

export type TrainResult = DeployEngineResult<TrainRunSnapshot>

export type TrainPort = {
  start(): Promise<TrainResult>
  read(): Promise<TrainResult>
  cancel(): Promise<TrainResult>
  /**
   * 있으면 화면이 학습이 끝날 때까지 이만큼씩 쉬고 스스로 다시 읽는다. 없으면(견본) 사람이 「상태 새로 읽기」 를 누를 때만 읽는다.
   * 타이머는 이 꼴을 만드는 쪽에만 있고, 화면 코드에는 없다.
   */
  pause?(): Promise<void>
}

export function replayPort(data: TrainReplay, datasetName: string | null): TrainPort {
  let at = 0
  let canceled = false
  const now = (): TrainResult => ({ kind: "ok", status: 200, data: { ...(canceled ? data.canceled : data.frames[at]), datasetName } })
  return {
    async start() {
      at = 0
      canceled = false
      return now()
    },
    async read() {
      if (!canceled) at = Math.min(at + 1, data.frames.length - 1)
      return now()
    },
    async cancel() {
      if (data.frames[at].job.status !== "succeeded") canceled = true
      return now()
    },
  }
}
