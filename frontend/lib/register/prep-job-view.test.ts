import { describe, expect, it } from "vitest"

import { prepJobView, reviewReason } from "./prep-job-view"

describe("추론 준비 검사 잡 보이기", () => {
  it("failed 이고 코드가 prep.needs_review 면 「확인 필요」 · 노랑(warn) · 까닭 글", () => {
    const v = prepJobView({ status: "failed", error: { code: "prep.needs_review", message: "모든 관문을 지났으나 검사가 의심으로 남아 사람이 본다" } })
    expect(v).toMatchObject({ word: "확인 필요", tone: "warn", needsReview: true })
    expect(v.detail).toBe("확인 필요 — 검사에서 의심으로 남은 항목이 있어 관리자가 확인합니다 (prep.needs_review)")
  })

  it("까닭이 실행 파일 이름이면 그 이름을 보인다", () => {
    const v = prepJobView({ status: "failed", error: { code: "prep.needs_review", message: "reference/run.sh 가 실행 파일 꼴 이름" } })
    expect(v.detail).toBe("확인 필요 — 묶음 안 실행 파일(reference/run.sh)이 있어 관리자가 확인합니다 (prep.needs_review)")
    expect(reviewReason(undefined)).toBe("검사에서 의심으로 남은 항목")
  })

  it("그 밖의 failed 는 「실패」 · 빨강 그대로", () => {
    const v = prepJobView({ status: "failed", error: { code: "prep.boom", message: "터짐" } })
    expect(v).toMatchObject({ word: "실패", tone: "err", needsReview: false, detail: "prep.boom: 터짐" })
    expect(prepJobView({ status: "failed" })).toMatchObject({ word: "실패", tone: "err", detail: null })
  })

  it("실패가 아닌 상태는 그대로다", () => {
    expect(prepJobView({ status: "running" })).toMatchObject({ word: "추론 준비 검사 중", tone: "run" })
    expect(prepJobView({ status: "succeeded" })).toMatchObject({ word: "완료", tone: "ok" })
    expect(prepJobView({ status: "queued" })).toMatchObject({ word: "기다리는 중", tone: "wait" })
    expect(prepJobView(null)).toMatchObject({ word: "기다리는 중", tone: "wait" })
  })

  it("prep.needs_review 라도 failed 가 아니면 노랑이 아니다", () => {
    expect(prepJobView({ status: "running", error: { code: "prep.needs_review" } }).needsReview).toBe(false)
  })
})
