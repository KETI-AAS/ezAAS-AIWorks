import { expect, it } from "vitest"

import type { TrainContractView } from "@/lib/de/client"

import { readDeContract } from "../de/contract-doc"
import { REASON_TEXT } from "./contract-reasons"
import { contractView, lockedFromContract } from "./train-contract"

// 이 시험이 못 보는 것: 실제 엔진이 내는 계약 몸통(끝 시험이 본다). 계약 문서의 예시와 까닭 낱말 목록만 맞댄다.
const HEADING = "### 학습 계약 · 꼴을 빌린 학습"

function docText(): string {
  const { text, source } = readDeContract()
  const doc = text.replace(/\r\n/g, "\n")
  if (!doc.includes(`\n${HEADING}`)) throw new Error(`계약 문서에 「${HEADING}」 소절이 없다: ${source}`)
  return doc
}

function exampleView(doc: string): TrainContractView {
  const rest = doc.slice(doc.indexOf(`\n${HEADING}`) + 1)
  const m = /```json\n([\s\S]*?)\n```/.exec(rest)
  if (!m) throw new Error(`「${HEADING}」 소절에 json 블록이 없다`)
  return JSON.parse(m[1]) as TrainContractView
}

function reasonWordsInDoc(doc: string): string[] {
  const row = doc.split("\n").find((l) => l.startsWith("| `training.model_not_trainable` | `400`"))
  if (!row) throw new Error("계약 문서 오류 표에 training.model_not_trainable 줄이 없다")
  const tail = row.slice(row.indexOf("칸이 없다."))
  // 같은 낱말이 설명 글에서 다시 불려도(algorithm_unknown) 한 번만 센다
  return [...new Set([...tail.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]))]
}

it("계약 줄은 엔진 값 · 순서 그대로이고 까닭 낱말 표는 계약 문서의 낱말과 같다", () => {
  const doc = docText()
  const ok = exampleView(doc)
  const lines = contractView(ok)
  expect(lines).toMatchObject({
    trainable: true,
    reason: null,
    reasonText: null,
    algorithm: "catboost",
    problemType: "binary_classification",
    target: "label",
    labels: ["0", "1"],
    simulated: false,
  })
  expect(lines.features).toEqual([
    { order: 1, name: "count", dtype: "int" },
    { order: 2, name: "temp", dtype: "float" },
  ])
  expect(lockedFromContract(ok)).toEqual({
    versionId: 17,
    algorithm: "catboost",
    problemType: "binary_classification",
    target: "label",
    params: ok.params,
  })

  const bad: TrainContractView = { ...ok, trainable: false, reason: "algorithm_unknown", algorithm: null, target: null, features: [], params: [], provenance: "simulated" }
  const badLines = contractView(bad)
  expect(badLines).toMatchObject({ trainable: false, reason: "algorithm_unknown", algorithm: null, target: null, labels: null, simulated: true })
  expect(badLines.reasonText).toBe(REASON_TEXT.algorithm_unknown)
  expect(lockedFromContract(bad)).toBeNull()

  expect(Object.keys(REASON_TEXT).sort()).toEqual(reasonWordsInDoc(doc).sort())
})
