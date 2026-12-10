// registry 0294: 모델 상세 탭 제목 — 경우 여섯(살아 있음 · 대신된 옛 판 · 없음 · 읽기 실패 · 견본 있음 · 견본 없음) · 읽기 순서(없을 때만 /superseded) · 라이브에서 견본 갈래를 타지 않음.
// 없는 판(경우 3)은 화면이 notFound() 를 던지므로 실제 탭 제목이 Next 기본 404 에서 올 수 있다 — 여기서는 보지 못한다(walk 가 3400 에서 본다).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { models } from "@/lib/registry-data"
import { catalogModelTitle, modelPageMetadata, readCatalogTitleCase, sampleModelTitle } from "./model-title"

describe("모델 상세 탭 제목 글", () => {
  it("여섯 경우마다 판 번호 · 상태가 보이고 「Model」 홀로 남는 제목이 없다", () => {
    const titles = [
      catalogModelTitle({ kind: "live", versionId: 6, name: "시험 모델 가" }),
      catalogModelTitle({ kind: "superseded", versionId: 5, newVersionId: 6 }),
      catalogModelTitle({ kind: "missing", versionId: 99 }),
      catalogModelTitle({ kind: "unread", versionId: 7 }),
      sampleModelTitle("시험 모델 나"),
      sampleModelTitle(null),
    ]
    expect(titles).toEqual([
      "시험 모델 가 (reg-6) · Model",
      "reg-5 · 새 판 reg-6 으로 대신됨 (Superseded) · Model",
      "reg-99 · 찾을 수 없음 (Not Found) · Model",
      "reg-7 · Model",
      "시험 모델 나 · Model",
      "찾을 수 없음 (Not Found) · Model",
    ])
    for (const t of titles) expect(t.trim()).not.toBe("Model")
  })
})

describe("등록된 판의 경우 읽기", () => {
  const original = process.env.REGISTRY_ENGINE_URL
  beforeEach(() => {
    process.env.REGISTRY_ENGINE_URL = "http://registry.test"
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    if (original === undefined) delete process.env.REGISTRY_ENGINE_URL
    else process.env.REGISTRY_ENGINE_URL = original
  })
  const detail = {
    ai_model_id: 9, first_version_id: 6, name: "시험 모델 가", task_type: null, license: null, description: null, tags: [], created_at: null,
    version_count: 1, latest_version: null, metrics: {}, framework: null, algorithm: null, input_notes: [], output_notes: [],
    dataset: null, pair: null, serving: null, versions: [], pairs: [], environment: null,
  }
  /** 주소마다 차례로 답한다. 부른 주소를 돌려준다. */
  const replies = (...rs: Array<[number, unknown]>) => {
    const queue = [...rs]
    const fn = vi.fn(async () => {
      const [status, body] = queue.shift() ?? [500, null]
      return new Response(JSON.stringify(body), { status })
    })
    vi.stubGlobal("fetch", fn)
    return () => fn.mock.calls.map((c) => String((c as unknown[])[0]))
  }

  it("살아 있는 판 · 읽기 실패는 상세 한 번만 읽고 /superseded 를 부르지 않는다", async () => {
    let called = replies([200, detail])
    expect(await readCatalogTitleCase(6)).toEqual({ kind: "live", versionId: 6, name: "시험 모델 가" })
    expect(called()).toEqual(["http://registry.test/catalog/models/6"])
    called = replies([500, { error: { code: "x", message: "y" } }])
    expect(await readCatalogTitleCase(7)).toEqual({ kind: "unread", versionId: 7 })
    expect(called()).toEqual(["http://registry.test/catalog/models/7"])
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down") }))
    expect(await readCatalogTitleCase(7)).toEqual({ kind: "unread", versionId: 7 })
  })

  it("상세가 없을 때만 /superseded 를 읽어 대신된 옛 판과 없는 판을 가른다", async () => {
    let called = replies([404, null], [200, { superseded_by: 6 }])
    expect(await readCatalogTitleCase(5)).toEqual({ kind: "superseded", versionId: 5, newVersionId: 6 })
    expect(called()).toEqual(["http://registry.test/catalog/models/5", "http://registry.test/catalog/models/5/superseded"])
    called = replies([404, null], [404, null])
    expect(await readCatalogTitleCase(99)).toEqual({ kind: "missing", versionId: 99 })
    expect(called()).toHaveLength(2)
    // /superseded 를 못 읽어도 화면은 404 이므로 제목도 「찾을 수 없음」.
    replies([404, null], [500, null])
    expect(await readCatalogTitleCase(99)).toEqual({ kind: "missing", versionId: 99 })
  })

  it("메타데이터: 등록된 판은 판 번호가 든 제목이다", async () => {
    replies([404, null], [200, { superseded_by: 6 }])
    expect(await modelPageMetadata("reg-5")).toEqual({ title: "reg-5 · 새 판 reg-6 으로 대신됨 (Superseded) · Model" })
  })

  it("라이브(등록 서버 연결)에서는 견본 번호여도 견본 모델 이름을 내지 않는다", async () => {
    const sample = models[0]
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    expect(await modelPageMetadata(sample.id)).toEqual({ title: "찾을 수 없음 (Not Found) · Model" })
    expect(fetchSpy).not.toHaveBeenCalled()
    delete process.env.REGISTRY_ENGINE_URL
    expect((await modelPageMetadata(sample.id)).title).toBe(`${sample.name} · Model`)
  })
})
