/** 다섯 단계 사이의 규칙: 갈 수 있는 단계 · 열 짝 · 학습 기록 줄. 순수 함수. */
import type { TrainModelInfo, TrainRunSnapshot } from "@/lib/data-source/contract"

import type { FileRead } from "./file-read"
import { countValue, type TrainForm } from "./settings"

export type Step = "model" | "data" | "prep" | "train" | "result"

export const STEPS: { key: Step; label: string }[] = [
  { key: "model", label: "모델 선택" },
  { key: "data", label: "데이터 업로드" },
  { key: "prep", label: "자동 전처리" },
  { key: "train", label: "추가 학습" },
  { key: "result", label: "학습 결과" },
]

export function reachable(step: Step, p: { hasFile: boolean; run: TrainRunSnapshot | null; resultLink: boolean }): boolean {
  switch (step) {
    case "model":
    case "data":
      return true
    case "prep":
    case "train":
      return p.hasFile
    case "result":
      return p.resultLink || p.run?.job.status === "succeeded"
  }
}

/** 모델 입력 이름 → 올린 파일의 열. */
export type Mapping = Record<string, string>

/** 처음 짝: 머리줄에 같은 이름의 열이 있는 입력만 잇는다. 뜻을 짐작하지 않는다. */
export function initialMapping(info: TrainModelInfo | null, read: FileRead | null): Mapping {
  if (!info || read?.kind !== "ok") return {}
  const names = info.contract.target ? [...info.contract.features.map((f) => f.name), info.contract.target.name] : info.contract.features.map((f) => f.name)
  return Object.fromEntries(names.filter((n) => read.headers.includes(n)).map((n) => [n, n]))
}

export type MappingRow = { name: string; role: "input" | "target"; column: string | null }

/** 모델 입력 줄, 맞히는 열은 맨 아래. */
export function mappingRows(info: TrainModelInfo | null, mapping: Mapping): MappingRow[] {
  if (!info) return []
  const row = (name: string, role: MappingRow["role"]): MappingRow => ({ name, role, column: mapping[name] || null })
  return [...info.contract.features.map((f) => row(f.name, "input")), ...(info.contract.target ? [row(info.contract.target.name, "target")] : [])]
}

/**
 * 학습이 「완료」 로 읽혔을 때 마이페이지 기록에 넘길 값. 반복 횟수는 사람이 적는 값이라 방식은 「정밀」(횟수를 직접 정함)이다.
 * 횟수를 모르면 null — 기록 줄을 만들지 않는다.
 */
export function historyEntry(p: {
  model: { id: string; name: string }
  version: string | undefined
  fileName: string
  form: TrainForm
  algorithm: string | null
}) {
  const epoch = countValue(p.form, p.algorithm)
  if (epoch === null || !p.version) return null
  return { modelId: p.model.id, modelName: p.model.name, version: p.version, fileName: p.fileName, mode: "precise" as const, epoch, splitRatio: p.form.split }
}
