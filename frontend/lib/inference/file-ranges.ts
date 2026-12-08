// 엔진 계약에 학습 범위가 없는 숫자 칸에, 등록 때 올린 데이터셋 파일의 열 최소 · 최대를 붙인다(0251). 열 이름이 똑같은 칸만. 순수.
import type { ContractResult } from "./contract"

export function withFileRanges(result: ContractResult, ranges: Record<string, [number, number]> | undefined): ContractResult {
  if (!result.ok || !ranges) return result
  const inputs = result.contract.inputs.map((f) => {
    const range = Object.hasOwn(ranges, f.name) ? ranges[f.name] : undefined
    const numeric = f.dtype === "float" || f.dtype === "int"
    if (!range || !numeric || f.trainMin !== undefined || f.trainMax !== undefined) return f
    return { ...f, trainMin: range[0], trainMax: range[1], rangeSource: "file" as const }
  })
  return { ...result, contract: { ...result.contract, inputs } }
}
