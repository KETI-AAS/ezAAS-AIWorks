import { describe, expect, it } from "vitest"
import { DatasetEngineError, datasetEngineMessage } from "./dataset-engine"

describe("datasetEngineMessage — DatasetEngine 실패 응답 네 모양", () => {
  it("① 중계 자체 오류는 error.message", () => {
    const body = { error: { code: "dataset_engine.unreachable", message: "DatasetEngine 에 연결하지 못했습니다", retryable: true } }
    expect(datasetEngineMessage(503, body)).toBe("DatasetEngine 에 연결하지 못했습니다")
  })

  it("② 404 는 detail 글", () => {
    expect(datasetEngineMessage(404, { detail: "not found: build bld_x" })).toBe("not found: build bld_x")
  })

  it("③ 409 · 422 는 detail.message", () => {
    expect(datasetEngineMessage(409, { detail: { message: "확정된 매핑 명세가 없습니다", blocking_issues: [] } })).toBe(
      "확정된 매핑 명세가 없습니다",
    )
  })

  it("④ 요청 형식 오류는 칸 위치와 까닭을 잇는다(body 는 뺀다)", () => {
    const body = { detail: [{ loc: ["body", "decisions", 0, "input_id"], msg: "Field required", type: "missing" }] }
    expect(datasetEngineMessage(422, body)).toBe("요청 형식이 맞지 않아요. 입력한 내용을 확인해 주세요.")
  })

  it("본문이 없거나 JSON 이 아니면 상태 번호만", () => {
    expect(datasetEngineMessage(502, null)).toBe("요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.")
    expect(datasetEngineMessage(500, "<html>oops</html>")).toBe("요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.")
  })
})

describe("DatasetEngineError", () => {
  it("중계 오류는 code 를, 서비스 오류는 detail 을 남긴다", () => {
    const relay = new DatasetEngineError(503, { error: { code: "dataset_engine.unreachable", message: "닿지 못함" } }, "req-1")
    expect(relay.code).toBe("dataset_engine.unreachable")
    expect(relay.requestId).toBe("req-1")

    const held = new DatasetEngineError(409, { detail: { message: "보류", blocking_issues: ["[CU] 단위 미확인"] } })
    expect(held.code).toBeNull()
    expect(held.blockingIssues).toEqual(["[CU] 단위 미확인"])
  })
})
