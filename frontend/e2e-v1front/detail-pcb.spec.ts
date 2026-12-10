// registry 0270 — 이미 등록된 판(V1_VERSION)의 v1 상세 칸이 등록 서비스 GET 값을 보이는가(빈 칸 → 값) · 「저장된 파일」 칸이 오류 없이
// 저장 객체를 보이는가(R13) · 목록 거르기 「추론 가능 여부」 셈이 카드 판정과 같은가(④) · 콘솔 0(예외 둘: vercel-insights · favicon).
//
// 회사 자료(칸 이름 · 값 · 회사 이름)는 이 파일 · 요약에 적지 않는다 — 요약에는 칸마다 「GET 값 있음 · 화면에 보임」 참거짓과
// 값의 sha256 앞 12자만. 원문(GET · 화면 글)은 V1_OUT(리포 밖)에만.
// 환경: V1_BASE · V1_REG · V1_ACTOR · V1_VERSION · V1_OUT
import { expect, test, type ConsoleMessage, type Page } from "@playwright/test"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { frameworkWord } from "../lib/register/code-words"
import { directHeaders } from "./relay"

const need = (name: string) => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다`)
  return v
}
const REG = need("V1_REG")
const ACTOR = need("V1_ACTOR")
const VERSION = Number(need("V1_VERSION"))
const OUT = need("V1_OUT")
fs.mkdirSync(OUT, { recursive: true })
const RUN = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)

// 알려진 예외 둘(0267 대본과 같음 — R13 은 0270 이 길을 두어 뺐다)
const KNOWN_404 = [
  { name: "vercel-insights", match: (u: string) => u.includes("/_vercel/insights") },
  { name: "favicon", match: (u: string) => new URL(u).pathname === "/favicon.ico" },
]

type Seen = { kept: string[]; filtered: Record<string, number> }
function watchConsole(page: Page): Seen {
  const seen: Seen = { kept: [], filtered: {} }
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return
    const url = msg.location()?.url ?? ""
    const known = /404/.test(msg.text()) && url ? KNOWN_404.find((k) => k.match(url)) : undefined
    if (known) seen.filtered[known.name] = (seen.filtered[known.name] ?? 0) + 1
    else seen.kept.push(`${msg.text().slice(0, 300)} @ ${url}`)
  })
  page.on("pageerror", (err) => seen.kept.push(`pageerror: ${err.message.slice(0, 300)}`))
  return seen
}

async function getJson(url: string) {
  const r = await fetch(url, { headers: directHeaders(url, ACTOR) })
  return { status: r.status, body: (await r.json()) as Record<string, unknown> }
}

function saveRaw(name: string, data: unknown) {
  fs.writeFileSync(path.join(OUT, `${RUN}-0270-${name}`), typeof data === "string" ? data : JSON.stringify(data, null, 2))
}

const h12 = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 12)

/** 칸 하나: GET 값이 있는가 · 화면 글에 그 값(들)이 다 보이는가 · 값 지문. 값이 없으면 shown 은 null(화면은 「—」). */
function field(text: string, values: string[]) {
  const v = values.filter((x) => x.length > 0)
  return { hasValue: v.length > 0, shown: v.length ? v.every((x) => text.includes(x)) : null, hash: v.length ? h12(v.join("\u0001")) : null }
}

async function settledText(page: Page, url: string): Promise<string> {
  await page.goto(url, { waitUntil: "networkidle" })
  // 「저장된 파일」 칸이 읽기를 끝낼 때까지(읽는 중 글이 사라짐)
  await expect(page.getByText("저장 기록을 읽는 중")).toHaveCount(0, { timeout: 30_000 })
  return page.locator("body").innerText()
}

/** 탭을 차례로 모두 눌러 글을 모은다(탭 이름을 짐작하지 않는다). */
async function allTabsText(page: Page, url: string): Promise<string> {
  let text = await settledText(page, url)
  const tabs = page.getByRole("tab")
  for (let i = 0; i < (await tabs.count()); i++) {
    await tabs.nth(i).click()
    await page.waitForTimeout(300)
    text += "\n" + (await page.locator("body").innerText())
  }
  return text
}

// v1 catalog-adapter toDataset 이 잇는 순서(그 칸만 · 「 · 」)
const COLLECTOR_KEYS = ["CollectorName", "CollectorType", "Manufacturer", "SamplingRate", "Location"]
const ENVIRONMENT_KEYS = ["IndustryDomain", "ApplicationEnvironment", "ProcessType", "EquipmentType"]
const joinOf = (v: Record<string, string>, keys: string[]) => keys.map((k) => v[k]).filter(Boolean).join(" · ")

test("0270 — v1 상세 칸 = 등록 서비스 GET · 저장된 파일 칸 · 목록 셈 · 콘솔", async ({ page }) => {
  const seen = watchConsole(page)
  const m = await getJson(`${REG}/catalog/models/${VERSION}`)
  expect(m.status, "모델 상세 GET").toBe(200)
  const model = m.body as {
    framework: string | null; learning_kind: string | null; input_kind: string | null
    input_fields: { name: string }[]; output_fields: { name: string }[]; hyperparameters: { name: string; value: string }[]
    model_file: { bucket: string; key: string } | null; dataset: { ai_dataset_id: number } | null
  }
  expect(model.dataset, "이어진 데이터셋").not.toBeNull()
  const d = await getJson(`${REG}/catalog/datasets/${model.dataset!.ai_dataset_id}`)
  expect(d.status, "데이터셋 상세 GET").toBe(200)
  const ds = d.body as {
    split: { ratio: number[] | null } | null; feature_columns: string[]; collection_period: string | null; storage_path: string | null
    collector: Record<string, string>; environment_conditions: Record<string, string>; synthetic: string | null; label_description: string | null
  }
  const stored = await getJson(`${REG}/storage-objects?ref_table=model_version&ref_id=${VERSION}`)
  expect(stored.status, "저장 객체 GET").toBe(200)
  saveRaw("get.json", { model: m.body, dataset: d.body, stored: stored.body })

  // 모델 · 데이터셋 상세 — 모든 탭의 글을 모은다
  const modelText = await allTabsText(page, `/models/reg-${VERSION}`)
  saveRaw("model-detail.txt", modelText)

  const datasetText = await allTabsText(page, `/datasets/regd-${model.dataset!.ai_dataset_id}`)
  saveRaw("dataset-detail.txt", datasetText)

  await page.goto("/models", { waitUntil: "networkidle" })
  await page.waitForTimeout(1500) // 엔진 판정(/api/inference-readiness)이 붙을 때까지
  const listText = await page.locator("body").innerText()
  saveRaw("model-list.txt", listText)
  const facet = listText.slice(listText.indexOf("추론 가능 여부"), listText.indexOf("추론 가능 여부") + 60)
  const facetReady = Number(/추론 가능\s*\n?\s*(\d+)/.exec(facet.replace("추론 가능 여부", ""))?.[1] ?? NaN)
  const facetNot = Number(/추론 불가능\s*\n?\s*(\d+)/.exec(facet)?.[1] ?? NaN)
  // 카드 뱃지만 센다(거르기 칸의 「추론 가능」 이름표는 카드 링크 밖이다)
  const cards = page.locator('a[href^="/models/"]')
  const cardsReady = await cards.filter({ has: page.getByText(/^추론 가능$/) }).count()
  const cardsNot = await cards.filter({ has: page.getByText(/^추론 준비 (안 됨|실패)$/) }).count()

  // 관리 화면의 저장소 둘러보기(R13 목록 · R14 버킷) — 오류 글 · 콘솔
  await page.goto("/admin", { waitUntil: "networkidle" })
  await page.waitForTimeout(1500)
  const adminText = await page.locator("body").innerText()
  saveRaw("admin.txt", adminText)

  const f = model.model_file
  const record = {
    run: RUN, version: VERSION,
    model: {
      // 0284: 응답은 엔진 낱말(catboost)일 수 있고 화면은 낱말 표를 거친 이름(CatBoost)을 그린다
      framework: field(modelText, model.framework ? [frameworkWord(model.framework)] : []),
      learning_kind: field(modelText, model.learning_kind ? [model.learning_kind] : []),
      // v1 은 이 값을 inputs[].type → inputFormat 으로만 두고 어느 화면에도 그리지 않는다(model-detail.tsx:250) — 값만 기록
      input_kind: { hasValue: Boolean(model.input_kind), notDrawnByV1: true, hash: model.input_kind ? h12(model.input_kind) : null },
      input_fields: { count: model.input_fields.length, ...field(modelText, model.input_fields.map((x) => x.name)) },
      output_fields: { count: model.output_fields.length, ...field(modelText, model.output_fields.map((x) => x.name)) },
      hyperparameters: { count: model.hyperparameters.length, ...field(modelText, model.hyperparameters.flatMap((x) => [x.name, x.value])) },
      model_file: field(modelText, f ? [`s3://${f.bucket}/${f.key}`] : []),
    },
    dataset: {
      split: field(datasetText, ds.split?.ratio ? [ds.split.ratio.join(" : ")] : []),
      feature_columns: { count: ds.feature_columns.length, ...field(datasetText, ds.feature_columns.length ? [ds.feature_columns.join(", ")] : []) },
      collection_period: field(datasetText, ds.collection_period ? [ds.collection_period] : []),
      storage_path: field(datasetText, ds.storage_path ? [ds.storage_path] : []),
      collector: { count: Object.keys(ds.collector).length, ...field(datasetText, [joinOf(ds.collector, COLLECTOR_KEYS)]) },
      environment_conditions: { count: Object.keys(ds.environment_conditions).length,
                                ...field(datasetText, [joinOf(ds.environment_conditions, ENVIRONMENT_KEYS)]) },
      synthetic: field(datasetText, ds.synthetic ? [ds.synthetic] : []),
      label_description: field(datasetText, ds.label_description ? [ds.label_description] : []),
    },
    storage: {
      getItems: ((stored.body as { items: unknown[] }).items ?? []).length,
      modelPanelError: modelText.includes("읽지 못했습니다") || modelText.includes("저장소 서비스에 연결하지 못했습니다"),
      datasetPanelError: datasetText.includes("읽지 못했습니다") || datasetText.includes("저장소 서비스에 연결하지 못했습니다"),
      modelPanelShowsObject: f ? modelText.includes(`s3://${f.bucket}/${f.key}`) : null,
      adminError: adminText.includes("읽지 못했습니다") || adminText.includes("저장소 서비스에 연결하지 못했습니다"),
      adminShowsObject: f ? adminText.includes(f.key) : null,
    },
    list: { facetReady, facetNot, cardsReady, cardsNot },
    consoleKept: seen.kept.length, consoleFiltered: seen.filtered,
  }
  saveRaw("record.json", record)
  saveRaw("console-kept.json", seen.kept)
  console.log("0270-RECORD", JSON.stringify(record))

  for (const [name, v] of Object.entries({ ...record.model, ...record.dataset })) {
    if ("shown" in v && v.hasValue) expect(v.shown, `${name} — GET 값이 화면에 보인다`).toBe(true)
  }
  expect(record.storage.getItems, "저장 객체 GET 줄").toBeGreaterThan(0)
  expect(record.storage.modelPanelError, "모델 「저장된 파일」 오류 글").toBe(false)
  expect(record.storage.datasetPanelError, "데이터셋 「저장된 파일」 오류 글").toBe(false)
  if (f) expect(record.storage.modelPanelShowsObject, "모델 묶음 자리가 「저장된 파일」 에").toBe(true)
  expect(record.storage.adminError, "관리 화면 저장소 둘러보기 오류 글").toBe(false)
  if (f) expect(record.storage.adminShowsObject, "관리 화면 저장소 목록에 모델 묶음").toBe(true)
  expect(facetReady, "거르기 「추론 가능」 셈 = 카드").toBe(cardsReady)
  expect(facetNot, "거르기 「추론 불가능」 셈 = 카드").toBe(cardsNot)
  expect(seen.kept, "콘솔 오류(알려진 예외 둘 밖)").toEqual([])
})
