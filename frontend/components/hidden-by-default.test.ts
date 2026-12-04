import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { datasets, models } from "@/lib/registry-data"
import { datasetItem, modelItem, pairLine } from "@/lib/registry/catalog-fixtures"

// 「진짜만 보이고 죽은 단추는 숨김」(사람 11-25). 기본 판은 예시 카드 · 숫자 · 표와 눌러도 아무 일 없는 단추를 그리지 않고,
// 표시값(lib/visibility.ts)을 켜면 그대로 되돌아온다. 값은 빌드 때 박히는 환경 변수라 모듈을 새로 불러와 본다.
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => undefined }) }))
vi.mock("@/components/admin/job-queue", () => ({ JobQueue: () => createElement("section", { "data-stub": "job-queue" }) }))
vi.mock("@/components/admin/admin-reviews", () => ({
  AdminReviewPanel: () => createElement("section", { "data-stub": "review-panel" }),
  useAdminReviews: () => ({ pending: [], versions: {}, loaded: false, problem: null }),
}))
vi.mock("@/components/jobs/background-job-provider", () => ({ useBackgroundJobs: () => ({ upsertJob: () => undefined }) }))
vi.mock("@/components/pairs/pair-card", () => ({ PairCard: () => createElement("div", { "data-stub": "pair-card" }) }))
vi.mock("@/components/registry/aas-actions", () => ({ AasActions: () => createElement("span") }))

// 화면 셋의 첫 변환(컴파일)을 한 번 먼저 해 둔다 — resetModules 는 모듈 등록만 비우고 변환 캐시는 남으므로 시험마다는 빠르다.
// 이것이 없으면 맨 처음 시험이 세 화면의 찬 변환을 혼자 떠안아, PC 가 바쁠 때 5초 한도를 넘었다(합침 문 11-26 11:28).
beforeAll(async () => {
  await import("@/components/home/home-explorer")
  await import("@/components/admin/admin-dashboard")
  await import("@/components/registry/detail-header")
}, 60_000)

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function load(showSamples: boolean, showInactive: boolean) {
  vi.resetModules()
  vi.stubEnv("NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES", showSamples ? "1" : "")
  vi.stubEnv("NEXT_PUBLIC_REGISTRY_SHOW_INACTIVE_ACTIONS", showInactive ? "1" : "")
  const home = await import("@/components/home/home-explorer")
  const admin = await import("@/components/admin/admin-dashboard")
  const header = await import("@/components/registry/detail-header")
  const flags = await import("@/lib/visibility")
  return { home, admin, header, flags }
}

describe("표시값 기본", () => {
  it("예시 자료도 죽은 단추도 기본은 꺼져 있다", async () => {
    const { flags } = await load(false, false)
    expect(flags.SHOW_SAMPLE_DATA).toBe(false)
    expect(flags.SHOW_INACTIVE_ACTIONS).toBe(false)
  })
})

describe("홈", () => {
  it("줄 수를 못 받은 빈 판: 숫자 타일 · 추천 카드가 없고 찾기 칸 · 빈 상태 안내 · 등록 · 찾아보기 링크가 있다", async () => {
    const { home } = await load(false, false)
    const html = renderToStaticMarkup(createElement(home.HomeExplorer))
    expect(html).toContain("보여 드릴 데이터셋 + 모델이 아직 없습니다")
    expect(html).toContain('href="/register"')
    expect(html).toContain('href="/models"')
    expect(html).not.toContain("제공 기관")
    expect(html).not.toContain("내려받기 가능")
    expect(html).not.toContain('data-stub="pair-card"')
    expect(html).toContain('placeholder="데이터셋 · 모델 · 태그로 찾아보세요"')
    expect(html).not.toContain('data-testid="home-stats"')
  })

  it("꺼진 판에 등록한 모델이 있으면: 최신순으로 보이고 빈 글은 없다 · 예시 숫자 카드는 그대로 숨는다", async () => {
    const { home } = await load(false, false)
    const at = (n: number, created: string) =>
      modelItem({ ai_model_id: n, first_version_id: n, name: `등록모델${n}`, latest_version: { ai_model_version_id: n, version: "1.0", created_at: created } })
    const registered = [at(1, "2026-11-01T00:00:00+00:00"), at(2, "2026-11-03T00:00:00+00:00"), at(3, "2026-11-02T00:00:00+00:00")]
    const html = renderToStaticMarkup(createElement(home.HomeExplorer, { registered }))
    expect(html).toContain('data-testid="home-recent-models"')
    expect(html).not.toContain("보여 드릴 데이터셋 + 모델이 아직 없습니다")
    expect(html.indexOf("등록모델2")).toBeGreaterThan(-1)
    expect(html.indexOf("등록모델2")).toBeLessThan(html.indexOf("등록모델3"))
    expect(html.indexOf("등록모델3")).toBeLessThan(html.indexOf("등록모델1"))
    expect(html).not.toContain("제공 기관")
    expect(html).not.toContain('data-stub="pair-card"')
  })

  it("받은 줄 수를 타일 셋에 그대로 쓰고, 셀 칸이 없는 타일은 없다 · 필터는 받은 줄에 있는 값만", async () => {
    const { home } = await load(false, false)
    const counts = { models: 1234, datasets: 7, pairs: 0 }
    const html = renderToStaticMarkup(createElement(home.HomeExplorer, { counts, registered: [modelItem({ name: "실제모델" })] }))
    const value = (key: string) => new RegExp(`data-testid="home-stat-${key}".*?data-testid="home-stat-value">([^<]*)<`).exec(html)?.[1]
    expect([value("datasets"), value("models"), value("pairs")]).toEqual(["7", "1,234", "0"])
    expect(html).not.toContain("제공 기관")
    expect(html).not.toContain("내려받기 가능")
    expect(html).toContain(">과제<")
    expect(html).not.toContain(">Task<")
    expect(html).not.toContain("산업 분야")
  })

  it("켠 판(예시 자료)에도 홈은 예시 숫자 · 추천 학습 조합을 넣지 않는다", async () => {
    const { home } = await load(true, false)
    const html = renderToStaticMarkup(createElement(home.HomeExplorer))
    expect(html).not.toContain("제공 기관")
    expect(html).not.toContain("내려받기 가능")
    expect(html).not.toContain('data-stub="pair-card"')
    expect(html).not.toContain("추천 학습 조합")
    expect(html).not.toContain("AI Task")
    for (const name of SAMPLE_NAMES) expect(html).not.toContain(name)
    expect(html).toContain("보여 드릴 데이터셋 + 모델이 아직 없습니다")
  })

  it("찾는 중이면 받은 줄을 받은 순서 그대로 「검색 결과」 에 그리고, 못 읽었으면 「없다 · 0개」 라고 말하지 않는다", async () => {
    const { home } = await load(false, false)
    const at = (n: number, created: string) =>
      modelItem({ ai_model_id: n, first_version_id: n, name: `찾은모델${n}`, latest_version: { ai_model_version_id: n, version: "1.0", created_at: created } })
    const found = renderToStaticMarkup(createElement(home.HomeExplorer, {
      query: "찾은", registered: [at(1, "2026-11-01T00:00:00+00:00"), at(2, "2026-11-03T00:00:00+00:00")], datasets: [datasetItem({ name: "찾은데이터" })],
    }))
    expect(found).toContain("검색 결과")
    expect(found).toContain("모델 2개 · 데이터셋 1개 검색됨")
    expect(found.indexOf("찾은모델1")).toBeLessThan(found.indexOf("찾은모델2"))
    expect(found).toContain("찾은데이터")
    const none = renderToStaticMarkup(createElement(home.HomeExplorer, { query: "없는글" }))
    expect(none).toContain("검색 결과가 없습니다")
    expect(none).toContain("모델 0개 · 데이터셋 0개 검색됨")
    const unread = renderToStaticMarkup(createElement(home.HomeExplorer, { query: "없는글", unreadModels: true, unreadDatasets: true }))
    expect(unread).toContain("목록을 불러오지 못했습니다")
    expect(unread).toContain("모델 — · 데이터셋 — 검색됨")
    expect(unread).not.toContain("검색 결과가 없습니다")
    const unreadHome = renderToStaticMarkup(createElement(home.HomeExplorer, { unreadModels: true }))
    expect(unreadHome).toContain("목록을 불러오지 못했습니다")
    expect(unreadHome).not.toContain("아직 없습니다")
  })
})

// 관리 화면(0191): 타일 · 표는 실제 줄만 쓴다 — 실제 줄이면 보이고, 견본은 어느 판에서도 넣지 않는다.
const REAL = {
  models: [modelItem({ name: "실제모델" })],
  datasets: [datasetItem({ name: "실제데이터" }), datasetItem({ ai_dataset_id: 5, name: "둘째데이터" })],
  pairs: [pairLine({ model_name: "실제모델", dataset_name: "실제데이터" })],
}
const SAMPLE_NAMES = [datasets[0].name, models[0].name]
const tile = (html: string, id: string) => new RegExp(`data-testid="${id}".*?data-testid="tile-count"[^>]*>([^<]*)<`).exec(html)?.[1]

describe("관리", () => {
  it("꺼진 판: 읽은 목록이 없으면 견본 숫자 · 견본 줄이 없고(타일 「—」) 작업 큐는 있으며 영어 옛 제목 · 죽은 단추가 없다", async () => {
    const { admin } = await load(false, false)
    const html = renderToStaticMarkup(createElement(admin.AdminDashboard))
    expect(html).toContain('data-stub="job-queue"')
    expect(html).not.toContain("AAS Management")
    expect(html).not.toContain("Register AAS")
    expect(html).not.toContain("Pending Review")
    for (const id of ["tile-datasets", "tile-models", "tile-pairs", "tile-pending", "tile-failed"]) expect(tile(html, id)).toBe("—")
    for (const name of SAMPLE_NAMES) expect(html).not.toContain(name)
    expect(html).toContain('data-testid="aas-partial"')
  })

  it("확인 필요 띠는 관리 화면 첫 블록이고 작업 큐는 AAS 표 아래에 있다", async () => {
    const { admin } = await load(false, false)
    const html = renderToStaticMarkup(createElement(admin.AdminDashboard))
    expect(html.indexOf('data-stub="review-panel"')).toBeGreaterThan(-1)
    expect(html.indexOf('data-stub="review-panel"')).toBeLessThan(html.indexOf("<h1"))
    expect(html.indexOf('data-stub="review-panel"')).toBeLessThan(html.indexOf('data-stub="job-queue"'))
    expect(html.indexOf('data-testid="aas-table"')).toBeLessThan(html.indexOf('data-stub="job-queue"'))
  })

  it("꺼진 판: 실제 줄이면 타일 수 · 표 줄 · 등록 링크가 보이고 필터 · 편집 단추는 숨는다", async () => {
    const { admin } = await load(false, false)
    const html = renderToStaticMarkup(createElement(admin.AdminDashboard, { catalog: REAL }))
    expect(tile(html, "tile-datasets")).toBe("2")
    expect(tile(html, "tile-models")).toBe("1")
    expect(tile(html, "tile-pairs")).toBe("1")
    expect(html).toContain("AAS 관리")
    expect(html).toContain("실제모델")
    expect(html).toContain("둘째데이터")
    expect(html).toContain('href="/register"')
    expect(html).not.toContain('aria-label="필터"')
    expect(html).not.toContain('aria-label="편집"')
    expect(html).not.toContain('data-testid="aas-partial"')
  })

  it("예시만 켠 판: 관리 화면은 견본을 섞지 않고 실제 줄만 보인다 · 줄 단추는 여전히 숨는다", async () => {
    const { admin } = await load(true, false)
    const html = renderToStaticMarkup(createElement(admin.AdminDashboard, { catalog: REAL }))
    expect(html).toContain("AAS 관리")
    for (const name of SAMPLE_NAMES) expect(html).not.toContain(name)
    expect(tile(html, "tile-models")).toBe("1")
    expect(html).not.toContain("Register AAS")
    expect(html).not.toContain('aria-label="편집"')
  })

  it("둘 다 켠 판: 필터 단추와 줄 단추가 돌아온다", async () => {
    const { admin } = await load(true, true)
    const html = renderToStaticMarkup(createElement(admin.AdminDashboard, { catalog: REAL }))
    expect(html).toContain("AI 자산 등록")
    expect(html).toContain('aria-label="필터"')
    expect(html).toContain('aria-label="편집"')
  })
})

describe("상세 머리", () => {
  const props = {
    image: "/x.png",
    imageAlt: "x",
    title: "이름",
    version: "v1",
    breadcrumb: { label: "모델", href: "/models" },
    tags: [],
    badges: null,
  }

  it("꺼진 판: 즐겨찾기와 링크 없는 주 단추는 없고, 링크가 있거나 막힌 까닭이 있는 주 단추는 그대로 있다", async () => {
    const { header } = await load(false, false)
    const dead = renderToStaticMarkup(createElement(header.DetailHeader, { ...props, primaryAction: { label: "내려받기", icon: (() => null) as never } }))
    expect(dead).not.toContain('aria-label="즐겨찾기"')
    expect(dead).not.toContain("내려받기")
    const live = renderToStaticMarkup(
      createElement(header.DetailHeader, { ...props, primaryAction: { label: "추론하기", icon: (() => null) as never, href: "/models/x/deploy" } }),
    )
    expect(live).toContain("추론하기")
    const blocked = renderToStaticMarkup(
      createElement(header.DetailHeader, { ...props, primaryAction: { label: "추론하기", icon: (() => null) as never, disabled: true, disabledReason: "이 모델은 아직 추론할 수 없습니다" } }),
    )
    expect(blocked).toContain("추론하기")
    expect(blocked).toContain("이 모델은 아직 추론할 수 없습니다")
  })

  it("켠 판: 즐겨찾기와 링크 없는 주 단추가 돌아온다", async () => {
    const { header } = await load(false, true)
    const html = renderToStaticMarkup(createElement(header.DetailHeader, { ...props, primaryAction: { label: "내려받기", icon: (() => null) as never } }))
    expect(html).toContain('aria-label="즐겨찾기"')
    expect(html).toContain("내려받기")
  })
})
