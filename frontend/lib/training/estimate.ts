// 예상 시간: 같은 모델 판의 지난 학습이 걸린 시간. 순수 모듈.
import type { JobListItem } from "@/lib/de/client"

function secondsOf(j: JobListItem): number | null {
  if (j.started_at === null || j.finished_at === null) return null
  const sec = (Date.parse(j.finished_at) - Date.parse(j.started_at)) / 1000
  return Number.isFinite(sec) && sec >= 0 ? sec : null
}

// 같은 판 · 학습 · 성공 · 시작과 끝이 다 있는 잡 가운데 job_id 가 가장 큰 것의 초. 없으면 null.
export function lastElapsedSeconds(jobs: JobListItem[], versionId: number): number | null {
  let best: { id: number; sec: number } | null = null
  for (const j of jobs) {
    if (j.kind !== "train" || j.status !== "succeeded" || j.ai_model_version_id !== versionId) continue
    const sec = secondsOf(j)
    if (sec === null) continue
    if (best === null || j.job_id > best.id) best = { id: j.job_id, sec }
  }
  return best === null ? null : best.sec
}

export function elapsedText(sec: number): string {
  if (sec < 60) return "1분 안"
  return `약 ${Math.round(sec / 60)}분`
}
