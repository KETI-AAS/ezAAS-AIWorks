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
    ["데이터셋 0건", { datasets: { kind: "empty", reason: "x" } }, "맞는 학습 데이터셋이 없습니다", "register"],
    ["데이터셋 거를 근거 없음", { datasets: { kind: "blocked", reason: "엔진이 알려 주지 않아" } }, "엔진이 알려 주지 않아", null],
    ["데이터셋 목록 실패", { datasets: { kind: "fail", message: "502", code: null } }, "학습 데이터셋 목록을 불러오지 못했습니다. 502", null],
  ])("%s", (_name, patch, text, go) => {
    const got = of(patch)
    expect(got?.text).toContain(text)
    expect(got?.go).toBe(go)
    expect(got?.fix.trim()).not.toBe("")
  })

  it("데이터셋이 없고 까닭을 모르면: 일반 문장 + 열을 맞춰 모델을 다시 등록하라는 할 일(등록 화면으로)", () => {
    for (const trainingDataset of [undefined, null, { state: "linked" as const, ai_ready_dataset_id: 3 }]) {
      const got = of({ datasets: { kind: "empty", reason: "x" }, trainingDataset })
      expect(got?.text).toBe("이 모델 버전에 맞는 학습 데이터셋이 없습니다.")
      expect(got?.fix).toContain("열을 모델 입력 · 타깃에 맞춘 데이터셋 파일로 모델을 다시 등록하세요.")
      expect(got?.fix).toContain("데이터셋 없이 등록했을 때")
      expect(got?.go).toBe("register")
    }
  })

  it("데이터셋이 없고 열이 어긋났다고 등록 행이 말하면: 그 한 줄이 까닭 글이다", () => {
    const got = of({ datasets: { kind: "empty", reason: "x" }, trainingDataset: { state: "column_mismatch", missing: ["target_value"], extra: ["LOT_ID"] } })
    expect(got?.text).toContain("다른 칸: target_value(데이터셋에 없음) · LOT_ID(모델에 없음)")
    expect(got?.text).toContain("학습 데이터셋으로 잇지 않았습니다.")
    expect(got?.text).not.toContain("이 모델 버전에 맞는 학습 데이터셋이 없습니다")
    expect(got?.fix).toContain("다시 등록하세요")
    expect(got?.go).toBe("register")
  })

  it("이어지지 않음 · 이어 붙이기 실패도 그 한 줄을 낸다. 이어 붙이기 실패는 관리자에게(모델 버전 번호를 글에 담는다)", () => {
    const nl = of({ datasets: { kind: "empty", reason: "x" }, trainingDataset: { state: "not_linked", reason: "not_csv" } })
    expect(nl?.text).toBe("CSV 파일이 아니라 학습 데이터셋으로 잇지 않았습니다.")
    expect(nl?.go).toBe("register")
    const lf = of({ datasets: { kind: "empty", reason: "x" }, trainingDataset: { state: "link_failed" } })
    expect(lf?.text).toContain("모델 버전 번호(7)")
    expect(lf?.fix).toContain("관리자에게")
    expect(lf?.go).toBeNull()
  })

  it("등록 행의 까닭은 데이터셋이 비었을 때만 쓴다(목록이 있으면 까닭이 없다)", () => {
    expect(of({ datasets: { kind: "list", items: [] }, trainingDataset: { state: "column_mismatch", missing: ["x"], extra: [] } })).toBeNull()
  })

  it("까닭 낱말마다 뜻과 할 일이 짝으로 있다", () => {
    expect(Object.keys(REASON_FIX).sort()).toEqual(Object.keys(REASON_TEXT).sort())
  })

  it("문제 유형이 없을 때의 할 일은 등록 2단계 AAS 묶음의 문제 유형 물음 하나를 가리킨다(태스크가 아니라)(0256)", () => {
    expect(REASON_FIX.problem_type_missing).toEqual({
      fix: "등록 2단계 AAS 묶음의 문제 유형 (Problem type) 에서 분류 / 회귀를 골라 모델을 다시 등록하세요.",
      go: "register",
    })
    expect(REASON_FIX.problem_type_missing.fix).not.toContain("태스크")
  })
})
