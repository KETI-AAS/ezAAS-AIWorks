/** 저장해 둔 학습 기록을 들려주는 포트. 값은 하나도 갖지 않고, 시간으로 넘기지 않는다 — read 를 부를 때 한 칸. */
import type { TrainReplay, TrainRunSnapshot } from "@/lib/data-source/contract"

export type TrainPort = {
  start(): TrainRunSnapshot
  read(): TrainRunSnapshot
  cancel(): TrainRunSnapshot
}

export function replayPort(data: TrainReplay, datasetName: string | null): TrainPort {
  let at = 0
  let canceled = false
  const now = (): TrainRunSnapshot => ({ ...(canceled ? data.canceled : data.frames[at]), datasetName })
  return {
    start() {
      at = 0
      canceled = false
      return now()
    },
    read() {
      if (!canceled) at = Math.min(at + 1, data.frames.length - 1)
      return now()
    },
    cancel() {
      if (data.frames[at].job.status !== "succeeded") canceled = true
      return now()
    },
  }
}
