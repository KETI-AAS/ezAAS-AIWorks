import { describe, expect, it } from "vitest"

import type { Registered } from "@/lib/register/client"
import { readinessView } from "@/lib/register/readiness-view"
import { rollUp, validationGroups, type ValidationInput } from "@/lib/register/validation-view"

const registered: Registered = {
  ai_model_id: 3,
  ai_model_version_id: 12,
  aas_composition_id: 4,
  aas_instance_id: 5,
  prepare: { job_id: 7, status: "queued" },
  prepare_error: null,
  skipped: [],
  aasx_source: "mirror",
  dataset: { ai_dataset_id: 9, aid_version_id: 21, name: "ds-a", version: "v1", reused: false, notes: [] },
}

const base: ValidationInput = { result: registered, job: null, jobId: 7, prepareError: null, finished: false, scanVerdict: null, view: null, contract: null }
const model = (i: Partial<ValidationInput>) => validationGroups({ ...base, ...i })[0]
const data = (i: Partial<ValidationInput>) => validationGroups({ ...base, ...i })[1]
const line = (g: ReturnType<typeof model>, key: string) => g.lines.find((l) => l.key === key)!

const ready = readinessView({ prepare: { job_id: 7, status: "succeeded", error: null, provenance: "real", scan_verdict: "clean" }, readiness: { state: "ready", missing: [], conflicts: {} } })

describe("묶음 검증 카드: 모델", () => {
  it("카드는 모델 · 데이터셋 둘이고 모델 카드에 검사 넷이 있다", () => {
    const g = validationGroups(base)
    expect(g.map((x) => x.key)).toEqual(["model", "dataset"])
    expect(g[0].lines.map((l) => l.key)).toEqual(["job", "scan", "plate", "contract"])
    expect(g[0].title).toBe("모델 · 버전 12")
  })

  it("잡이 없는 첫 순간 · 기다리는 중 · 도는 중은 잡 줄이 그 상태를 그대로 옮긴다", () => {
    expect(line(model({ jobId: null }), "job")).toMatchObject({ tone: "wait", word: "시작 전" })
    expect(line(model({}), "job")).toMatchObject({ tone: "wait", word: "기다리는 중" })
    expect(line(model({ job: { status: "queued" } }), "job")).toMatchObject({ tone: "wait", word: "기다리는 중" })
    expect(line(model({ job: { status: "running" } }), "job")).toMatchObject({ tone: "run", word: "추론 준비 검사 중" })
  })

  it("잡이 끝나기 전에는 스캔 · 명판 · 계약 줄이 대기이고 통과를 말하지 않는다", () => {
    const g = model({ job: { status: "running" } })
    for (const k of ["scan", "plate", "contract"]) expect(line(g, k)).toMatchObject({ tone: "wait", word: "대기" })
    expect(g.tone).toBe("run")
    expect(g.word).toBe("검증 중")
  })

  it("잡 시작이 안 받아졌으면 오류 줄 · 카드는 검증 실패", () => {
    const g = model({ jobId: null, prepareError: { code: "prepare.not_started", status: null } })
    expect(line(g, "job")).toMatchObject({ tone: "err", word: "시작하지 못함", text: "prepare.not_started" })
    expect(g).toMatchObject({ tone: "err", word: "검증 실패" })
  })

  it("잡 실패(prep.needs_review 가 아닌 코드)는 실패 · 빨강", () => {
    const g = model({ job: { status: "failed", error: { code: "prep.bundle_invalid", message: "묶음이 잘못됨" } }, finished: true, view: readinessView(null) })
    expect(line(g, "job")).toMatchObject({ tone: "err", word: "실패" })
    expect(g.tone).toBe("err")
  })

  it("0158: prep.needs_review 로 끝난 잡은 「확인 필요」 · 노랑이고 카드도 노랑이다", () => {
    const job = { status: "failed", error: { code: "prep.needs_review", message: "run.sh 가 있음" } }
    const g = model({ job, finished: true, scanVerdict: "suspicious", view: readinessView(null) })
    expect(line(g, "job")).toMatchObject({ tone: "warn", word: "확인 필요" })
    expect(line(g, "job").text).toContain("run.sh")
    expect(g).toMatchObject({ tone: "warn", word: "확인 필요" })
  })

  it("0171 ⑤-9: 확인 필요 판이 승인 · 거절을 받으면 카드 머리도 「승인됨」 · 「거절됨」(검토 필요 스캔 줄이 남아도)", () => {
    const job = { status: "failed", error: { code: "prep.needs_review", message: "run.sh 가 있음" } }
    const ok = readinessView({ prepare: { job_id: 7, status: "failed", error: null, scan_verdict: "suspicious" }, readiness: { state: "ready", missing: [], conflicts: {} } })
    const approved = model({ job, finished: true, scanVerdict: "suspicious", view: ok, review: { decision: "approved", by: 1, at: null, reason: null } })
    expect(approved).toMatchObject({ word: "승인됨" }) // 색은 판정이 ready 인지에 따라(승인 · 판정 ready 아님이면 노랑)
    expect(line(approved, "scan")).toMatchObject({ tone: "warn", word: "검토 필요" })
    const rejected = model({ job, finished: true, scanVerdict: "suspicious", view: ok, review: { decision: "rejected", by: 1, at: null, reason: "실행 파일" } })
    expect(rejected).toMatchObject({ tone: "err", word: "거절됨" })
  })

  it("스캔 판정: 엔진 판정 낱말 넷이 줄 상태로 옮겨진다", () => {
    const at = (v: string) => line(model({ job: { status: "succeeded" }, finished: true, scanVerdict: v, view: readinessView({ prepare: { job_id: 7, status: "succeeded", error: null, scan_verdict: v }, readiness: null }) }), "scan")
    expect(at("clean")).toMatchObject({ tone: "ok", word: "이상 없음" })
    expect(at("suspicious")).toMatchObject({ tone: "warn", word: "검토 필요" })
    expect(at("malicious")).toMatchObject({ tone: "err", word: "위험" })
    expect(at("not_scanned")).toMatchObject({ tone: "wait", word: "검사 안 함" })
    expect(at("clean").text).toContain("안전 보증 아님")
  })

  it("스캔 판정이 끝났는데 값이 없으면 통과가 아니라 「결과 없음」", () => {
    expect(line(model({ job: { status: "succeeded" }, finished: true, scanVerdict: null, view: readinessView(null) }), "scan")).toMatchObject({ tone: "wait", word: "결과 없음" })
  })

  it("명판 판정: 엔진 상태 넷 · 판정 아님(출처가 real 이 아님)", () => {
    const at = (state: string, extra = {}) =>
      line(model({ job: { status: "succeeded" }, finished: true, view: readinessView({ prepare: { job_id: 7, status: "succeeded", error: null, provenance: "real" }, readiness: { state, missing: [], conflicts: {}, ...extra } }) }), "plate")
    expect(at("ready")).toMatchObject({ tone: "ok", word: "확인됨" })
    expect(at("risk")).toMatchObject({ tone: "warn", word: "엇갈림" })
    expect(at("degraded", { missing: [{ what: "unit", fill: "aas" }] })).toMatchObject({ tone: "warn", word: "빠진 것" })
    expect(at("degraded", { missing: [{ what: "unit", fill: "aas" }] }).text).toContain("빠진 것 1")
    expect(at("blocked")).toMatchObject({ tone: "err", word: "쓸 수 없음" })
    const sim = line(model({ job: { status: "succeeded" }, finished: true, view: readinessView({ prepare: { job_id: 7, status: "succeeded", error: null, provenance: "simulated" }, readiness: { state: "ready", missing: [], conflicts: {} } }) }), "plate")
    expect(sim).toMatchObject({ tone: "wait", word: "판정 아님" })
  })

  it("계약: 맞추는 중 · 맞춤 · 판정 전 · 적지 않음 · 맞추지 못함", () => {
    const fin = { job: { status: "succeeded" }, finished: true, view: ready }
    expect(line(model({ ...fin, contract: null }), "contract")).toMatchObject({ tone: "run", word: "맞추는 중" })
    expect(line(model({ ...fin, contract: { phase: "pending" } }), "contract")).toMatchObject({ tone: "run", word: "맞추는 중" })
    const done = (status: "written" | "unchanged" | "not_judged" | "skipped") =>
      line(model({ ...fin, contract: { phase: "done", result: { ok: true, data: { ai_model_version_id: 12, status, notice: "x" } } } }), "contract")
    expect(done("written")).toMatchObject({ tone: "ok", word: "맞춤" })
    expect(done("unchanged")).toMatchObject({ tone: "ok", word: "맞춤" })
    expect(done("not_judged")).toMatchObject({ tone: "wait", word: "판정 전" })
    expect(done("skipped")).toMatchObject({ tone: "warn", word: "적지 않음" })
    const err = line(model({ ...fin, contract: { phase: "done", result: { ok: false, error: { status: 500, code: "x.fail", message: "m" } } } }), "contract")
    expect(err).toMatchObject({ tone: "err", word: "맞추지 못함" })
    expect(err.text).toContain("x.fail")
  })

  it("전부 통과일 때만 「검증 통과」", () => {
    const g = model({
      job: { status: "succeeded" },
      finished: true,
      scanVerdict: "clean",
      view: ready,
      contract: { phase: "done", result: { ok: true, data: { ai_model_version_id: 12, status: "written", notice: null } } },
    })
    expect(g).toMatchObject({ tone: "ok", word: "검증 통과" })
  })

  it("끝났어도 줄 하나가 값 없음(판정 전 등)이면 통과를 말하지 않고 「일부 결과 없음」", () => {
    const g = model({
      job: { status: "succeeded" },
      finished: true,
      scanVerdict: "clean",
      view: ready,
      contract: { phase: "done", result: { ok: true, data: { ai_model_version_id: 12, status: "not_judged", notice: null } } },
    })
    expect(g).toMatchObject({ tone: "wait", word: "일부 결과 없음" })
  })
})

describe("묶음 검증 카드: 데이터셋", () => {
  it("등록 응답의 값을 줄로 옮긴다(번호 · 이름 · 버전)", () => {
    const g = data({})
    expect(g.title).toBe("데이터셋 · ds-a")
    expect(line(g, "dataset")).toMatchObject({ tone: "ok", text: "9 · ds-a" })
    expect(line(g, "version")).toMatchObject({ tone: "ok", text: "21 · v1" })
    expect(line(g, "notes")).toMatchObject({ tone: "ok", word: "알림 없음" })
    expect(g).toMatchObject({ tone: "ok", word: "문제 없음" })
  })

  it("이미 있던 데이터셋은 그 말을 적는다", () => {
    expect(line(data({ result: { ...registered, dataset: { ...registered.dataset, reused: true } } }), "dataset").text).toContain("이미 등록된 데이터셋")
  })

  it("버전이 아직 정해지지 않았으면(0) 통과가 아니라 「미정」", () => {
    const g = data({ result: { ...registered, dataset: { ...registered.dataset, aid_version_id: 0, version: "" } } })
    expect(line(g, "version")).toMatchObject({ tone: "wait", word: "미정" })
    expect(g).toMatchObject({ tone: "wait", word: "일부 미정" })
  })

  it("읽기 알림이 있으면 노랑 · 개수 · 글", () => {
    const g = data({ result: { ...registered, dataset: { ...registered.dataset, notes: ["열 이름 두 개가 겹쳐 하나만 읽음", "단위를 못 읽음"] } } })
    expect(line(g, "notes")).toMatchObject({ tone: "warn", word: "알림 2건" })
    expect(line(g, "notes").text).toContain("단위를 못 읽음")
    expect(g).toMatchObject({ tone: "warn", word: "확인 필요" })
  })

  it("읽기 알림 코드는 한국어 낱말로 보이고, 모르는 코드는 그대로 보인다", () => {
    const g = data({ result: { ...registered, dataset: { ...registered.dataset, notes: ["annotation_file_missing", "something_new"] } } })
    expect(line(g, "notes").text).toBe("AAS 에 적힌 첨부 표 파일을 찾지 못했습니다 · something_new")
  })

  it("주소로 다시 연 결과(응답 없음)는 알림을 못 받았으니 「알림 없음」 이라 하지 않는다", () => {
    const reopened = { ...registered, aasx_source: undefined }
    expect(line(data({ result: reopened }), "notes")).toMatchObject({ tone: "wait", word: "알 수 없음" })
  })

  it("0161: 행에 출처가 남아 있어 aasx_source 가 있어도 행에서 다시 만든 결과(from_row)는 알림을 못 받은 것이다", () => {
    const reopened = { ...registered, aasx_source: "mirror+hub" as const, from_row: true as const }
    expect(line(data({ result: reopened }), "notes")).toMatchObject({ tone: "wait", word: "알 수 없음" })
  })
})

describe("카드 합산", () => {
  it("실패가 확인 필요보다, 확인 필요가 도는 중보다 앞선다", () => {
    const l = (tone: "ok" | "wait" | "run" | "warn" | "err") => ({ key: "k", label: "k", tone, word: "w", text: null })
    expect(rollUp([l("ok"), l("warn"), l("err")], true).tone).toBe("err")
    expect(rollUp([l("ok"), l("run"), l("warn")], true).tone).toBe("warn")
    expect(rollUp([l("ok"), l("run"), l("wait")], false).tone).toBe("run")
    expect(rollUp([l("ok"), l("wait")], false)).toEqual({ tone: "wait", word: "대기" })
    expect(rollUp([l("ok"), l("ok")], true)).toEqual({ tone: "ok", word: "검증 통과" })
  })
})

describe("묶음 검증 카드: 데이터셋 이름", () => {
  it("이름이 「Null」 이면 카드 제목 · 등록 줄에 「이름 없음(AAS 값 Null)」 로 보인다", () => {
    const g = data({ result: { ...registered, dataset: { ...registered.dataset, name: "Null" } } })
    expect(g.title).toBe("데이터셋 · 이름 없음(AAS 값 Null)")
    expect(line(g, "dataset").text).toContain("9 · 이름 없음(AAS 값 Null)")
  })
})
