// 추론 결과 뒤 「다음에 할 일」(0255). 순수 함수, React 없음.
// 시나리오 순서(등록 → 추론 → 학습 → 다시 추론)를 따라 학습을 주 걸음으로 두고, 나머지는 그 뒤에 둔다.
import { pairEntryId } from "@/lib/registry/catalog-ids"
import { trainHref } from "@/lib/registry/model-links"

import type { InferenceContract } from "./contract"

export type NextStep =
  | { id: "train"; label: string; help: string; href: string; primary: true }
  | { id: "csv"; label: string; help: string; primary: false }
  | { id: "pair"; label: string; help: string; href: string; primary: false }
  | { id: "off"; label: string; help: string; primary: false }

// 연결된 모델 버전 · AI 페어가 있을 때만 그 걸음을 낸다. CSV 는 표 모델일 때만, 끄기는 서빙이 켜져 있을 때만.
export function nextSteps(p: {
  versionId: number | null
  compositionId: number | null
  csv: boolean
  servingOn: boolean
}): NextStep[] {
  const out: NextStep[] = []
  if (p.versionId !== null)
    out.push({ id: "train", label: "이 모델로 학습 (Training)", help: "결과를 봤으면 이 모델을 바탕으로 새로 학습합니다.", href: trainHref(p.versionId), primary: true })
  if (p.csv) out.push({ id: "csv", label: "CSV 로 여러 줄 추론", help: "같은 화면의 CSV 칸으로 돌아가 여러 줄을 한 번에 넣습니다.", primary: false })
  if (p.compositionId !== null)
    out.push({ id: "pair", label: "AI 페어로 돌아가기", help: "모델 · AAS · 데이터셋을 함께 봅니다.", href: `/pairs/${pairEntryId(p.compositionId)}`, primary: false })
  if (p.servingOn) out.push({ id: "off", label: "모델 끄기", help: "더 쓰지 않으면 끕니다 — 켜 둔 동안 GPU 메모리를 차지합니다.", primary: false })
  return out
}

// 입력 칸 가운데 학습 범위(최소 · 최대)가 하나라도 있으면 참. 없으면 「학습 범위 밖」 칸은 늘 0 이라 뜻이 없어 숨긴다.
export function hasTrainRange(contract: Pick<InferenceContract, "inputs">): boolean {
  return contract.inputs.some((i) => i.trainMin !== undefined || i.trainMax !== undefined)
}
