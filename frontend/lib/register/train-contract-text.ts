// 학습에 필요한 입력 · 출력 정보 맞추기 결과를 한 줄 글로 바꾼다. 화면에 보이는 낱말은 이 파일 한 곳.
import { contractNoticeWord } from "@/lib/register/code-words"
import type { RegResult, TrainContractSynced } from "@/lib/register/client"

export function trainContractText(r: RegResult<TrainContractSynced>): string {
  if (!r.ok) return `학습에 필요한 입력 · 출력 정보를 맞추지 못했습니다 — ${r.error.code}`
  switch (r.data.status) {
    case "written":
      return "학습에 필요한 입력 · 출력 정보를 데이터셋 등록 버전에 적었습니다"
    case "unchanged":
      return "학습에 필요한 입력 · 출력 정보가 이미 같습니다"
    case "not_judged":
      return "추론 준비 판정 전이라 적지 않았습니다"
    case "skipped":
      return `학습에 필요한 입력 · 출력 정보를 적지 않았습니다 — ${r.data.notice ? contractNoticeWord(r.data.notice) : "사유 없음"}`
  }
}
