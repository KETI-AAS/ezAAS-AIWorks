import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { CurrentAiBand } from "@/components/registry/detail-frame"
import { NextActionsView, TRAIN_HREF, deployHref, inferViewOf, trainLinkFor } from "@/components/registry/next-actions"
import { inferViewOfEntry } from "@/lib/inference/readiness-reason"

// 상세 「다음 할 일」 단추의 주소 · 꺼짐 까닭(0143). 가는 곳은 이미 있는 주소 둘이다.
const render = (props: Parameters<typeof NextActionsView>[0]) => renderToStaticMarkup(createElement(NextActionsView, props))

describe("다음 할 일 단추 주소", () => {
  it("추론해보기는 /models/<번호>/deploy, 학습은 /training/start", () => {
    expect(deployHref("reg-55")).toBe("/models/reg-55/deploy")
    expect(TRAIN_HREF).toBe("/training/start")
  })

  it("준비된 모델: 추론해보기는 링크이고 학습 링크도 있다", () => {
    const html = render({ title: "t", modelId: "reg-55", view: { state: "ready", reason: null }, trainLabel: "이 모델로 학습" })
    expect(html).toMatch(/<a [^>]*href="\/models\/reg-55\/deploy"[^>]*data-state="ready"|<a [^>]*data-state="ready"[^>]*href="\/models\/reg-55\/deploy"/)
    expect(html).toMatch(/<a [^>]*href="\/training\/start"/)
    expect(html).toContain("이 모델로 학습")
    expect(html).not.toContain('data-testid="infer-reason"')
  })

  it("준비 안 된 모델: 추론해보기는 링크가 아니라 꺼진 칸이고 까닭이 글로 보인다(주소 없음)", () => {
    const reason = "AI 엔진에 연결되지 않은 모델입니다"
    const html = render({ title: "t", modelId: "car-x", view: { state: "not_ready", reason }, trainLabel: "이 모델로 학습" })
    expect(html).not.toContain("/models/car-x/deploy")
    expect(html).toMatch(/<span [^>]*role="link"[^>]*aria-disabled="true"|<span [^>]*aria-disabled="true"[^>]*role="link"/)
    expect(html).toContain(`title="${reason}"`)
    expect(html).toContain(`추론해보기가 꺼진 까닭 — ${reason}`)
    // 학습으로 가는 길은 막히지 않는다
    expect(html).toMatch(/<a [^>]*href="\/training\/start"/)
  })

  it("연결된 모델이 없으면(데이터셋) 추론 단추를 내지 않고 학습만 둔다", () => {
    const html = render({ title: "t", view: { state: "checking", reason: "추론 가능 여부 확인 중" }, trainLabel: "이 데이터로 학습" })
    expect(html).not.toContain("추론해보기")
    expect(html).toContain("이 데이터로 학습")
  })
})

describe("판정 → 단추 상태", () => {
  it("불러오기 전에는 확인 중(눌리지 않음), 후에는 준비 여부 · 까닭", () => {
    expect(inferViewOf(false, { ready: false, reason: null }).state).toBe("checking")
    expect(inferViewOf(true, { ready: true, reason: null })).toEqual({ state: "ready", reason: null })
    expect(inferViewOf(true, { ready: false, reason: "AAS 에 추론 입력 정보가 없습니다 (빠진 항목 2개)" })).toEqual({
      state: "not_ready",
      reason: "AAS 에 추론 입력 정보가 없습니다 (빠진 항목 2개)",
    })
    // 까닭이 비어 와도 꺼진 채 까닭 글은 있다
    expect(inferViewOf(true, { ready: false, reason: null }).reason).toBeTruthy()
  })

  it("서버 판정(InferenceEntry) 그대로 — ready 만 켜지고 나머지는 모델 상세와 같은 까닭", () => {
    expect(inferViewOfEntry({ state: "ready" })).toEqual({ state: "ready", reason: null })
    expect(inferViewOfEntry({ state: "no_binding" })).toEqual({ state: "not_ready", reason: "AI 엔진에 연결되지 않은 모델입니다" })
    expect(inferViewOfEntry({ state: "no_contract", missing: 3, source: "aas" })).toEqual({
      state: "not_ready",
      reason: "AAS 에 추론 입력 정보가 없습니다 (빠진 항목 3개)",
    })
  })
})

describe("지금 살펴보는 AI 띠", () => {
  it("이름 · 종류 · 같이 보이는 데이터셋 · 돌아갈 탭 주소", () => {
    const html = renderToStaticMarkup(createElement(CurrentAiBand, { kind: "모델", name: "AI4I 고장 분류", withName: "AI4I 2020", listHref: "/models" }))
    expect(html).toContain("지금 살펴보는 AI")
    expect(html).toContain("AI4I 고장 분류")
    expect(html).toContain("+ AI4I 2020")
    expect(html).toMatch(/<a [^>]*href="\/models"/)
  })
})

describe("이 모델로 학습 주소(0168)", () => {
  it("진짜 모델 줄(reg-N)은 그 버전을 고른 채로, 견본 줄 · 줄 없음은 인자 없이", () => {
    expect(trainLinkFor("reg-55")).toBe("/training/start?model=reg-55")
    expect(trainLinkFor("car-x")).toBe(TRAIN_HREF)
    expect(trainLinkFor(undefined)).toBe(TRAIN_HREF)
  })

  it("데이터셋 단추는 이어진 모델이 있어도 인자 없이 열고, 모델 단추만 그 버전을 고른다", () => {
    const withModel = render({ title: "t", modelId: "reg-55", trainModelId: "reg-55", view: { state: "ready", reason: null }, trainLabel: "이 모델로 학습" })
    expect(withModel).toMatch(/<a data-testid="train-link"[^>]*href="\/training\/start\?model=reg-55"/)
    const dataset = render({ title: "t", modelId: "reg-55", view: { state: "ready", reason: null }, trainLabel: "이 데이터로 학습" })
    expect(dataset).toMatch(/<a data-testid="train-link"[^>]*href="\/training\/start"/)
  })
})
