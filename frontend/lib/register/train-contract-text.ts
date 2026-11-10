// 학습 계약 맞추기 결과를 한 줄 글로 바꾼다. 화면에 보이는 낱말은 이 파일 한 곳.
import type { RegResult, TrainContractSynced } from "@/lib/register/client"

export function trainContractText(r: RegResult<TrainContractSynced>): string {
  if (!r.ok) return `학습 계약 맞추기 실패 — ${r.error.code}`
  switch (r.data.status) {
    case "written":
      return "학습 계약을 데이터셋 판에 적었습니다"
    case "unchanged":
      return "학습 계약이 이미 같습니다"
    case "not_judged":
      return "판정 전이라 적지 않았습니다"
    case "skipped":
      return `학습 계약을 적지 않았습니다 — ${r.data.notice ?? "사유 없음"}`
  }
}
