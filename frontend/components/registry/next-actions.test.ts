import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { TRAIN_HREF, TrainLink, deployHref, trainLinkFor } from "@/components/registry/next-actions"

// 상세 머리의 학습 · 추론 주소(0143 · 0168). 가는 곳은 이미 있는 주소 둘이다.
const render = (props: Parameters<typeof TrainLink>[0]) => renderToStaticMarkup(createElement(TrainLink, props))

describe("상세 머리의 단추 주소", () => {
  it("추론해보기는 /models/<번호>/deploy, 학습은 /training/start", () => {
    expect(deployHref("reg-55")).toBe("/models/reg-55/deploy")
    expect(TRAIN_HREF).toBe("/training/start")
  })

  it("학습 단추는 링크이고 글과 주소가 그대로다", () => {
    const html = render({ href: TRAIN_HREF, label: "이 데이터로 학습" })
    expect(html).toMatch(/<a [^>]*href="\/training\/start"/)
    expect(html).toContain("이 데이터로 학습")
  })
})

describe("이 모델로 학습 주소(0168)", () => {
  it("진짜 모델 줄(reg-N)은 그 버전을 고른 채로, 견본 줄 · 줄 없음은 인자 없이", () => {
    expect(trainLinkFor("reg-55")).toBe("/training/start?model=reg-55")
    expect(trainLinkFor("car-x")).toBe(TRAIN_HREF)
    expect(trainLinkFor(undefined)).toBe(TRAIN_HREF)
  })

  it("모델 단추는 그 버전을 고른 주소를 그대로 링크에 쓴다", () => {
    const html = render({ href: trainLinkFor("reg-55"), label: "이 모델로 학습" })
    expect(html).toMatch(/<a [^>]*href="\/training\/start\?model=reg-55"/)
    expect(html).toContain('data-testid="train-link"')
  })
})
