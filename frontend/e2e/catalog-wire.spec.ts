import { expect, test, type APIRequestContext, type Page } from "@playwright/test"

import { CATALOG_LIST_LIMIT } from "../lib/registry/catalog-limits"
import { datasetNameText } from "../lib/registry/dataset-name"
import { expandLevels } from "./old-flow-steps"

// 진짜 판(응답을 흉내 내지 않는다): 화면 → 등록 서비스 읽기 길(GET /catalog/...) → 등록 DB(읽기 전용 연결).
// 필요한 것: 화면 서버(E2E_BASE_URL) · 등록 서비스(REGISTRY_MODEL_REGISTRY_URL · REGISTRY_DB_URL 이 모델 · 데이터셋 · 짝 · AAS 가 든 DB 를 가리킴 — 읽기만 한다) · DE_DEV_ACTOR_USER_ID.
// REGISTRY_MODEL_REGISTRY_URL · DE_DEV_ACTOR_USER_ID 는 이 시험 명령에도 화면 서버와 같은 값을 준다 — 중계의 줄 수를 서비스 직접 응답과 견준다.
// 예시 줄을 켜고 지은 판(NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES=1)이면 이 명령에도 같은 값을 준다 — 예시 줄 표시가 있어야 하는지 없어야 하는지가 여기서 갈린다.
// 보는 것: 목록(진짜 줄은 배지 없음 · 예시 줄 「예시」) → 상세(없는 칸은 「—」 · 「수치 없음」) → AAS 구조 보기 트리 · AAS 없는 모델 · 없는 번호 404 · 읽기 중계.
// 줄 번호 · 이름 · 건수는 적어 두지 않고 읽기 중계의 응답에서 찾는다(어느 스택의 자료로도 돈다). 필요한 꼴의 줄이 없으면 건너뛰지 않고 실패한다:
//   ① AAS(모델 · 데이터셋 서브모델 둘 다) · 데이터셋 · 건수가 있는 짝  ② AAS 가 없고 추론 준비가 안 된 모델
// 못 보는 것: 쓰기(길이 없다) · 응답이 DB 와 같은지(서비스 통합 시험이 본다).

const SAMPLES = process.env.NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES === "1"
const SERVICE = process.env.REGISTRY_MODEL_REGISTRY_URL?.trim().replace(/\/+$/, "") ?? ""
const ACTOR = process.env.DE_DEV_ACTOR_USER_ID?.trim() ?? ""

type Model = {
  ai_model_id: number
  first_version_id: number
  name: string
  task_type: string | null
  framework: string | null
  metrics: Record<string, number>
  dataset: { ai_dataset_id: number; name: string } | null
  pair: { aas_composition_id: number; aas_identifier: string | null } | null
  serving: { readiness_state: string } | null
}
type Dataset = { ai_dataset_id: number; name: string; records: number | null; label_classes: string[] }
type PairLine = { aas_composition_id: number; ai_model_id: number; ai_dataset_id: number; aas_identifier: string | null }
type Submodel = { idShort?: string; id?: string; semanticId?: { keys?: { value?: string }[] } }
type Detail = { environment: { submodels?: Submodel[] } | null }

async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`/api/catalog/${path}`)
  expect(res.status(), path).toBe(200)
  return (await res.json()) as T
}
const items = async <T>(request: APIRequestContext, kind: "models" | "datasets" | "pairs"): Promise<T[]> =>
  (await read<{ items: T[] }>(request, `${kind}?limit=${CATALOG_LIST_LIMIT}`)).items

/** AAS 의 서브모델 이름을 데이터셋 것과 모델 것으로 가른다(화면 규칙: idShort · id · 의미 id 에 「dataset」). */
function submodelNames(detail: Detail): { model: string[]; dataset: string[] } {
  const all = detail.environment?.submodels ?? []
  const isDataset = (s: Submodel) => /dataset/i.test(`${s.idShort ?? ""} ${s.id ?? ""} ${s.semanticId?.keys?.map((k) => k.value ?? "").join(" ") ?? ""}`)
  const names = (rows: Submodel[]) => rows.map((s) => s.idShort ?? "").filter(Boolean)
  return { model: names(all.filter((s) => !isDataset(s))), dataset: names(all.filter(isDataset)) }
}

/** 화면에 그대로 보여야 하는 프레임워크 이름. 목록에 없거나 사람이 고친 값이 있으면(화면은 고친 이름을 보인다) null. */
async function plainFramework(request: APIRequestContext, model: Model): Promise<string | null> {
  const { overrides } = await read<{ overrides: Record<string, unknown> }>(request, `models/${model.first_version_id}`)
  return "ai_framework" in overrides ? null : model.framework
}

/** 모델 · 데이터셋 서브모델이 다 든 AAS 의 짝과 그 모델 · 데이터셋. 정확도가 있는 모델의 짝을 앞에 둔다. */
async function fullPair(request: APIRequestContext) {
  const models = await items<Model>(request, "models")
  const datasets = await items<Dataset>(request, "datasets")
  const pairs = await items<PairLine>(request, "pairs")
  const rows = pairs
    .filter((p) => p.aas_identifier !== null)
    .flatMap((pair) => {
      // 모델 목록 줄의 짝 · 데이터셋은 그 모델의 가장 새 짝이다 — 그 짝만 고르면 카드의 데이터셋 이름이 같은 줄이다
      const model = models.find((m) => m.ai_model_id === pair.ai_model_id && m.pair?.aas_composition_id === pair.aas_composition_id)
      const dataset = datasets.find((d) => d.ai_dataset_id === pair.ai_dataset_id && d.records !== null)
      return model && dataset ? [{ pair, model, dataset }] : []
    })
    .sort((a, b) => Number(b.model.metrics.accuracy !== undefined) - Number(a.model.metrics.accuracy !== undefined))
  for (const row of rows) {
    const detail = await read<Detail & { aas_identifier: string }>(request, `pairs/${row.pair.aas_composition_id}`)
    const names = submodelNames(detail)
    if (names.model.length && names.dataset.length) return { ...row, names, identifier: detail.aas_identifier }
  }
  throw new Error("이 자료에 AAS(모델 · 데이터셋 서브모델 둘 다) · 데이터셋 · 건수가 있는 짝이 없다 — 그런 줄을 심고 돌린다")
}

/** AAS 가 없고 추론 준비도 안 된 모델. */
async function modelWithoutAas(request: APIRequestContext): Promise<Model> {
  const rows = (await items<Model>(request, "models")).filter((m) => !m.pair?.aas_identifier && m.serving?.readiness_state !== "ready")
  for (const m of rows) {
    if ((await read<Detail>(request, `models/${m.first_version_id}`)).environment === null) return m
  }
  throw new Error("이 자료에 AAS 가 없고 추론 준비가 안 된 모델이 없다 — 그런 줄을 심고 돌린다")
}

async function expectSampleRows(page: Page) {
  if (SAMPLES) await expect(page.getByTestId("sample-badge").first()).toBeVisible()
  else await expect(page.getByTestId("sample-badge")).toHaveCount(0)
}

/** AAS 보기 창: 트리는 닫힌 채 시작한다(0137) — 두 단 펼치면 뿌리 → 셸 → 서브모델. shown 은 보이고 hidden 은 없어야 한다. */
async function expectAasTree(page: Page, shown: string[], hidden: string[]) {
  await page.getByRole("button", { name: "AAS 구조 보기" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText("AAS 구조").first()).toBeVisible()
  await expect(dialog.getByRole("button", { name: /AAS 환경/ }).first()).toBeVisible()
  // 창의 일반 낱말은 한글(속성 판 소제목 · 닫기). 자료 이름이 펼쳐지기 전에 본다.
  await expect(dialog).toContainText("하위 요소")
  await expect(dialog).not.toContainText(/Description|Child Elements|Close|Latest/)
  for (const name of [...shown, ...hidden]) await expect(dialog.getByText(name, { exact: true })).toHaveCount(0)
  await expandLevels(dialog, 2)
  for (const name of shown) await expect(dialog.getByText(name, { exact: true }).first()).toBeVisible()
  for (const name of hidden) await expect(dialog.getByText(name, { exact: true })).toHaveCount(0)
}

test("모델 목록 → 상세 → AAS 구조 트리: 진짜 줄은 출처 배지 없음 · 없는 칸은 수치 없음 · 예시 줄은 켠 판에서만", async ({ page, request }) => {
  const { model, names } = await fullPair(request)
  const models = await items<Model>(request, "models")
  const href = `/models/reg-${model.first_version_id}`
  const percent = (x: number) => `${Math.round(x * 1000) / 10}%`
  const ratios = ["accuracy", "precision", "recall", "f1"]

  await page.goto("/models")
  await expect(page.locator('a[href^="/models/reg-"]').first()).toBeVisible({ timeout: 20_000 })
  // 진짜 줄의 모델 카드 수 = 응답의 모델 줄 수(예시 카드의 주소는 reg- 가 아니다). 진짜 줄에는 「DB」 배지가 없다.
  const realCards = page.locator('a[href^="/models/reg-"]').filter({ has: page.locator('[data-slot="card"]') })
  await expect(realCards).toHaveCount(models.length)
  await expect(page.getByTestId("db-badge")).toHaveCount(0)
  await expectSampleRows(page)
  const card = page.locator(`a[href="${href}"]`).filter({ has: page.locator('[data-slot="card"]') })
  await expect(card).toContainText(model.name)
  if (model.metrics.accuracy !== undefined) await expect(card).toContainText(percent(model.metrics.accuracy)) // 마지막 판의 정확도
  else await expect(card).not.toContainText("%")
  await expect(card.getByTestId("sample-badge")).toHaveCount(0)
  await expect(card).toContainText(`학습 데이터 · ${datasetNameText(model.dataset?.name)}`) // 진짜 데이터셋 이름

  await card.click()
  await expect(page).toHaveURL(new RegExp(`${href}$`))
  await expect(page.getByTestId("real-row-note")).toContainText("등록소에 있는 값")
  await expect(page.getByTestId("mock-banner")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: model.name }).first()).toBeVisible()
  // 없는 칸은 수치 없음 — 0% 로 그리지 않는다
  const wanted = /regress/i.test(model.task_type ?? "") ? ["rmse", "mae", "r2"] : ratios
  if (wanted.some((name) => model.metrics[name] === undefined)) await expect(page.getByText("수치 없음").first()).toBeVisible()
  if (!Object.values(model.metrics).includes(0)) await expect(page.getByText(/^0%$/)).toHaveCount(0)
  if (model.metrics.accuracy !== undefined) await expect(page.getByText(percent(model.metrics.accuracy)).first()).toBeVisible()
  const framework = await plainFramework(request, model)
  if (framework) await expect(page.getByText(framework, { exact: true }).first()).toBeVisible() // 처음 등록한 판의 명판 칸
  await expect(page.getByText("0 / 0 / 0")).toHaveCount(0) // 분할 칸이 없는 데이터셋을 0 으로 그리지 않는다
  // 편집 길은 없다(쓰기 길 없음)
  await expect(page.getByRole("link", { name: "수정" })).toHaveCount(0)

  // AAS 구조 보기: 옛 트리 뷰어에 짝에 저장된 AAS 가 모델 쪽(데이터셋 서브모델 뺌)으로 나온다
  await expectAasTree(page, names.model, names.dataset)
})

test("AAS 가 없는 진짜 모델은 AAS 없음과 추론 불가 까닭을 보인다", async ({ page, request }) => {
  const model = await modelWithoutAas(request)
  await page.goto(`/models/reg-${model.first_version_id}`)
  await expect(page.getByTestId("aas-missing")).toContainText("AAS 없음")
  await expect(page.getByRole("button", { name: "AAS 구조 보기" })).toHaveCount(0)
  await expect(page.getByText("추론 준비 안 됨").first()).toBeVisible()
})

test("데이터셋 목록 → 상세: 건수 · 클래스는 진짜 값, 분할 · 분포 · 품질은 비우고, AAS 는 데이터셋 서브모델만", async ({ page, request }) => {
  const { dataset } = await fullPair(request)
  const href = `/datasets/regd-${dataset.ai_dataset_id}`
  const records = dataset.records!.toLocaleString("ko-KR")
  await page.goto("/datasets")
  const card = page.locator(`a[href="${href}"]`).filter({ has: page.locator('[data-slot="card"]') })
  await expect(card).toBeVisible({ timeout: 20_000 })
  await expect(card).toContainText(datasetNameText(dataset.name))
  await expect(card).toContainText(`${records}건`)
  await expect(card).toContainText("개 모델에 사용됨")
  await expectSampleRows(page)

  await card.click()
  await expect(page).toHaveURL(new RegExp(`${href}$`))
  await expect(page.getByTestId("real-row-note")).toContainText("등록된 값")
  await expect(page.getByText(records).first()).toBeVisible()
  if (dataset.label_classes.length) await expect(page.getByTestId("no-distribution")).toBeVisible() // 분포 수치 없음
  await expect(page.getByTestId("dataset-tiles")).toContainText("전체 건수 (Records)")
  await expect(page.locator("main")).not.toContainText("학습/검증/시험") // 나눔은 데이터셋 값이 아니다(0234)
  await page.getByRole("tab", { name: "데이터 품질" }).click()
  await expect(page.getByTestId("no-quality")).toContainText("품질 · 검증 결과가 아직 없습니다")
  await page.getByRole("tab", { name: "연결된 모델" }).click()
  await expect(page.locator('a[href^="/models/reg-"]').first()).toBeVisible() // 이어진 진짜 모델 카드

  // 데이터셋 상세의 AAS 는 그 데이터셋의 가장 새 짝 것이라, 서브모델 이름은 데이터셋 상세 응답에서 읽는다
  const own = submodelNames(await read<Detail>(request, `datasets/${dataset.ai_dataset_id}`))
  expect(own.dataset.length, "데이터셋 AAS 의 데이터셋 서브모델 수").toBeGreaterThan(0)
  await expectAasTree(page, own.dataset, own.model)
})

test("짝 목록 → 상세: 짝 · 모델 · 데이터셋은 DB 칸만, AAS 는 둘 다", async ({ page, request }) => {
  const { pair, model, dataset, names, identifier } = await fullPair(request)
  const href = `/pairs/regp-${pair.aas_composition_id}`
  await page.goto("/pairs")
  const card = page.locator(`a[href="${href}"]`).first()
  await expect(card).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId("db-badge")).toHaveCount(0)
  await expectSampleRows(page)

  await card.click()
  await expect(page).toHaveURL(new RegExp(`${href}$`))
  await expect(page.getByTestId("real-row-note")).toContainText("등록된 값")
  await expect(page.getByTestId("pair-info")).toContainText(identifier)
  await expect(page.getByTestId("pair-info")).not.toContainText("즐겨찾기") // 기능 없는 줄은 없다(0233)
  await expect(page.getByTestId("pair-model")).toContainText(model.name)
  const framework = await plainFramework(request, model)
  if (framework) await expect(page.getByTestId("pair-model")).toContainText(framework)
  await expect(page.getByTestId("pair-dataset")).toContainText(`${dataset.records!.toLocaleString("ko-KR")}건`)
  await expect(page.getByTestId("pair-model").getByRole("link").first()).toHaveAttribute("href", /\/models\/reg-\d+$/)

  await expectAasTree(page, [...names.model, ...names.dataset], [])
})

test("없는 번호는 404 이고 견본 상세는 그대로 예시 표시가 있다", async ({ page }) => {
  for (const path of ["/models/reg-999999", "/datasets/regd-999999", "/pairs/regp-999999"]) {
    const res = await page.goto(path)
    expect(res?.status()).toBe(404)
  }
  await page.goto("/models/predictive-maintenance")
  await expect(page.getByTestId("mock-banner")).toContainText("예시 자료입니다")
  await expect(page.getByTestId("real-row-note")).toHaveCount(0)
})

test("읽기 중계: 목록 · 상세는 읽고 쓰기 방법은 없다", async ({ request }) => {
  if (!SERVICE || !ACTOR) throw new Error("REGISTRY_MODEL_REGISTRY_URL · DE_DEV_ACTOR_USER_ID 를 시험 명령에도 준다(화면 서버와 같은 값)")
  const models = await items<Model>(request, "models")
  const pairs = await items<PairLine>(request, "pairs")
  expect(models.length, "앞 조건: 모델 줄이 있다").toBeGreaterThan(0)
  expect(pairs.length, "앞 조건: 짝 줄이 있다").toBeGreaterThan(0)
  for (const kind of ["models", "datasets", "pairs"] as const) {
    const direct = await request.get(`${SERVICE}/catalog/${kind}?limit=${CATALOG_LIST_LIMIT}`, { headers: { "x-actor-user-id": ACTOR } })
    expect(direct.status(), `서비스 직접 ${kind}`).toBe(200)
    const rows = ((await direct.json()) as { items: unknown[] }).items
    expect((await items<unknown>(request, kind)).length, `중계 ${kind} 줄 수`).toBe(rows.length)
  }
  const [first] = pairs
  const one = await read<PairLine>(request, `pairs/${first.aas_composition_id}`)
  expect(one.aas_composition_id).toBe(first.aas_composition_id)
  expect(one.ai_model_id).toBe(first.ai_model_id)
  expect((await request.get("/api/catalog/hub-instances")).status()).toBe(404)
  expect((await request.post("/api/catalog/models", { data: {} })).status()).toBe(405)
})
