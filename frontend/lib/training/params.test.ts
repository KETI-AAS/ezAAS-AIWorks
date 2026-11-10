import { expect, it } from "vitest"

import type { TrainParam } from "@/lib/de/client"

import { defaultParamTexts, paramFields, parseParam } from "./params"

// 엔진 설정 칸 정의 → 칸 → 값. 못 보는 것: 실제 엔진이 주는 칸 목록(끝 시험이 본다).
const PARAMS: TrainParam[] = [
  { name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 },
  { name: "learning_rate", type: "float", default: 0.1, minimum: 0, maximum: 1 },
  { name: "boosting", type: "choice", default: "gbdt", choices: ["gbdt", "dart"] },
]

it("엔진 이름 그대로 칸을 만들고, 형 · 범위 · 선택지를 검사해 그 칸의 문구를 낸다", () => {
  const f = paramFields(PARAMS)
  expect(f.map((x) => x.name)).toEqual(["iterations", "learning_rate", "boosting"])
  expect(defaultParamTexts(f)).toEqual({ iterations: "500", learning_rate: "0.1", boosting: "gbdt" })
  expect(parseParam(f[0], "100")).toEqual({ ok: true, value: 100 })
  expect(parseParam(f[1], "0.25")).toEqual({ ok: true, value: 0.25 })
  expect(parseParam(f[2], "dart")).toEqual({ ok: true, value: "dart" })
  const bad = [parseParam(f[0], "1.5"), parseParam(f[0], "0"), parseParam(f[1], "abc"), parseParam(f[1], "2"), parseParam(f[2], "x")]
  for (const b of bad) expect(b.ok).toBe(false)
  expect(bad.map((b) => (b.ok ? "" : b.message))[1]).toContain("iterations")
})
