import { describe, expect, it } from "vitest"

import type { TrainContractView } from "@/lib/de/client"

import { blockedReason, REASON_FIX, type BlockedInput } from "./blocked-reason"
import { REASON_TEXT } from "./contract-reasons"

const view = (patch: Partial<TrainContractView> = {}) =>
  ({
    ai_model_version_id: 7,
    trainable: true,
    reason: null,
    algorithm: "catboost",
    problem_type: "regression",
    features: [],
    target: { name: "y", dtype: "float", labels: null },
    params: [],
    ...patch,
  }) as TrainContractView

const ready: BlockedInput = {
  busy: false,
  algos: { kind: "ok", list: { algorithms: [] } },
  modelBlock: null,
  modelsReachable: true,
  versionId: 7,
  contract: { kind: "ok", view: view() },
  datasets: { kind: "list", items: [] },
}
const of = (patch: Partial<BlockedInput>) => blockedReason({ ...ready, ...patch })

describe("학습 시작이 꺼진 까닭", () => {
  it("다섯 조건이 하나도 안 걸리면 까닭이 없다(단추가 켜진다)", () => {
    expect(blockedReason(ready)).toBeNull()
  })

  it.each<[string, Partial<BlockedInput>, string, string | null]>([
    ["보내는 중", { busy: true }, "요청을 보내는 중", null],
    ["알고리즘 목록 못 받음", { algos: { kind: "fail", message: "시간 초과" } }, "알고리즘 목록을 불러오지 못했습니다. 시간 초과", null],
    ["알고리즘 목록 읽는 중", { algos: { kind: "loading" } }, "알고리즘 목록을 불러오는 중", null],
    ["등록 서버 못 닿음", { modelBlock: "등록 서버에 연결하지 못했습니다.", modelsReachable: false }, "등록 서버", null],
    ["등록한 모델 없음", { modelBlock: "등록한 모델이 없습니다." }, "등록한 모델이 없습니다", "register"],
    ["모델 안 고름", { versionId: null }, "모델을 고르지 않았습니다", "step1"],
    ["학습 스키마 못 읽음", { contract: { kind: "fail", message: "엔진 응답 없음", code: null } }, "학습 스키마를 불러오지 못했습니다. 엔진 응답 없음", null],
    ["다른 버전의 스키마가 남음", { contract: { kind: "ok", view: view({ ai_model_version_id: 6 }) } }, "학습 스키마를 불러오는 중", null],
    ["타깃 없는 모델", { contract: { kind: "ok", view: view({ trainable: false, reason: "target_missing", target: null }) } }, "타깃 열을 하나로 정하지 못했습니다", "register"],
    ["표가 아닌 모델", { contract: { kind: "ok", view: view({ trainable: false, reason: "not_tabular" }) } }, "표 형식 모델만", "step1"],
    ["데이터셋 읽는 중", { datasets: { kind: "loading" } }, "학습 데이터셋 목록을 불러오는 중", null],
    ["데이터셋 0건", { datasets: { kind: "empty", reason: "x" } }, "맞는 학습 데이터셋이 없습니다", null],
    ["데이터셋 거를 근거 없음", { datasets: { kind: "blocked", reason: "엔진이 알려 주지 않아" } }, "엔진이 알려 주지 않아", null],
    ["데이터셋 목록 실패", { datasets: { kind: "fail", message: "502", code: null } }, "학습 데이터셋 목록을 불러오지 못했습니다. 502", null],
  ])("%s", (_name, patch, text, go) => {
    const got = of(patch)
    expect(got?.text).toContain(text)
    expect(got?.go).toBe(go)
    expect(got?.fix.trim()).not.toBe("")
  })

  it("데이터셋이 없을 때는 모델 버전 번호를 알려 주고, 파일을 다시 올리라고 하지 않는다", () => {
    const got = of({ datasets: { kind: "empty", reason: "x" } })
    expect(got?.fix).toContain("모델 버전 번호 7")
    expect(got?.fix).toContain("관리자에게")
    expect(got?.fix).not.toContain("올리세요")
  })

  it("까닭 낱말마다 뜻과 할 일이 짝으로 있다", () => {
    expect(Object.keys(REASON_FIX).sort()).toEqual(Object.keys(REASON_TEXT).sort())
  })
})
