// registry 0267 — PCB(Hub 244): v1 화면(feat/v1front-pcb)에서 모델 파일 하나 + 데이터셋 파일을 올려 등록 → 준비 → 목록 · 상세 「추론 가능」.
//
// 자료는 회사 자료라 경로만 환경으로 받는다(V1_PCB_MODEL · V1_PCB_DATASET). 이 파일 · 증거 요약에 열 이름 · 값 · 회사 이름을 적지 않는다.
// 원문(응답 · 화면 글 · 묶음 zip)은 V1_OUT(리포 밖)에만 쓴다.
//
// V1_DRY=1: 데이터셋 올리기 · 등록 요청을 브라우저에서 가로채 묶음 zip 과 머리글만 V1_OUT 에 남기고 서비스로 보내지 않는다.
//           244 는 한 스택에서 한 번만 등록되므로(다시 하면 409) 진짜로 보내기 전에 묶음을 오프라인으로 확인한다.
// V1_VERSION=<판>: 등록하지 않고 이미 등록된 판의 결과 · 목록 · 상세 화면과 콘솔만 다시 읽는다(244 는 다시 등록할 수 없어서).
// 환경: V1_BASE · V1_REG · V1_DE · V1_ACTOR · V1_HUB_KEY(244) · V1_PCB_MODEL · V1_PCB_DATASET · V1_OUT · V1_DRY · V1_VERSION
import { expect, test, type ConsoleMessage, type Page } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

const need = (name: string) => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다`)
  return v
}
const REG = need("V1_REG")
const DE = need("V1_DE")
const ACTOR = need("V1_ACTOR")
const HUB_KEY = Number(need("V1_HUB_KEY"))
const ONLY_VERSION = Number(process.env.V1_VERSION ?? "") || null
const MODEL = ONLY_VERSION ? "" : need("V1_PCB_MODEL")
const DATASET = ONLY_VERSION ? "" : need("V1_PCB_DATASET")
const OUT = need("V1_OUT")
const DRY = process.env.V1_DRY === "1"
fs.mkdirSync(OUT, { recursive: true })
const RUN = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)

// 콘솔 오류 중 알려진 예외 — 이 셋뿐이다(a8 기본값 · 관제 받아들임 12-08). 그 밖은 하나라도 실패.
const KNOWN_404 = [
  // v1 layout.tsx 의 Vercel Analytics 가 부르는 길. 우리 서버(next start)에는 없다 — v1 코드, 운영 꼴에서만.
  { name: "vercel-insights", match: (u: string) => u.includes("/_vercel/insights") },
  // 대조표 R13 — 저장 객체 둘러보기 길(/api/storage/objects)은 우리 뒷단에 없다(0270 범위). 흐름은 막지 않는다.
  { name: "R13-storage-objects", match: (u: string) => u.includes("/api/storage/objects") },
  // v1 에 favicon 이 없어 브라우저가 스스로 부르는 404(walk 확인). 무해.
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
  const r = await fetch(url, { headers: { "X-Actor-User-Id": ACTOR } })
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.text() }
}

/** 원문은 리포 밖 V1_OUT 에만. */
function saveRaw(name: string, data: unknown) {
  fs.writeFileSync(path.join(OUT, `${RUN}-pcb-${name}`), Buffer.isBuffer(data) ? data : typeof data === "string" ? data : JSON.stringify(data, null, 2))
}

async function hubName(): Promise<string> {
  const r = await getJson(`${REG}/hub-instances?q=${HUB_KEY}&limit=5`)
  const item = (r.body as { items: { instance_key: number; name: string }[] }).items.find((x) => x.instance_key === HUB_KEY)
  if (!item) throw new Error(`Hub 키 ${HUB_KEY} 가 목록에 없다`)
  return item.name
}

async function pick(page: Page, trigger: string | RegExp, option: string | RegExp | null) {
  await page.getByRole("combobox").filter({ hasText: trigger }).first().click()
  const opt = option === null ? page.getByRole("option").first() : page.getByRole("option", { name: option }).first()
  await opt.click()
}

async function keyword(page: Page, word: string) {
  const box = page.getByLabel("키워드 추가")
  await box.fill(word)
  await box.press("Enter")
}

async function walkToReview(page: Page, title: string) {
  await page.goto("/register")
  const name = await hubName()
  await page.getByLabel("허브 Instance 찾기").fill(String(HUB_KEY))
  const row = page.getByText(name, { exact: true }).locator("xpath=ancestor::div[./button][1]")
  await row.getByRole("button", { name: "가져오기" }).click()
  await page.getByRole("button", { name: "다음", exact: true }).click()

  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill(`${title} 데이터셋`)
  await pick(page, "세부 유형 선택", null)
  // Task 는 고르지 않는다 — AAS 문제 종류(PCB: 회귀)로 미리 채워져 있어야 한다(feat/v1front-pcb 8ab8055)
  await expect(page.getByRole("combobox").filter({ hasText: "Regression" }).first()).toBeVisible()
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("0267 시험 — PCB 학습 데이터셋")
  await keyword(page, "시험")
  await page.locator('input[type="file"]').setInputFiles(DATASET)
  await page.getByRole("button", { name: /다음: Model 정보/ }).click()

  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill(title)
  // Task 는 고르지 않는다 — AAS 문제 종류(PCB: 회귀)로 미리 채워져 있어야 한다(feat/v1front-pcb 8ab8055)
  await expect(page.getByRole("combobox").filter({ hasText: "Regression" }).first()).toBeVisible()
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("0267 시험 — PCB 모델 파일 하나")
  await keyword(page, "시험")
  await page.locator('input[type="file"]').setInputFiles(MODEL)
  await page.getByRole("button", { name: /작성 내용 검토/ }).click()
  await expect(page.getByRole("button", { name: "등록 완료" })).toBeEnabled({ timeout: 30_000 })
}

async function waitPrep(jobId: number, minutes = 15) {
  const deadline = Date.now() + minutes * 60_000
  let last: { status: number; body: unknown } = { status: 0, body: null }
  while (Date.now() < deadline) {
    last = await getJson(`${DE}/prep-jobs/${jobId}`)
    const s = (last.body as { status?: string })?.status
    if (s === "succeeded" || s === "failed" || s === "canceled") return last
    await new Promise((r) => setTimeout(r, 3000))
  }
  return last
}

const bodyText = (page: Page) => page.locator("body").innerText()

/** 결과 · 목록 · 상세 화면을 차례로 읽는다. 각 화면의 글은 그 화면에 있을 때 읽는다(떠난 뒤 요소를 읽으면 기다리다 멈춘다). */
async function readScreens(page: Page, v: number, title: string) {
  await page.goto(`/register/result/${v}`)
  const flow = page.getByTestId("prep-flow")
  await expect(flow).toBeVisible({ timeout: 60_000 })
  const flowText = await flow.innerText()
  const resultText = await bodyText(page)
  saveRaw("result-page.txt", resultText)

  await page.goto("/models")
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 60_000 })
  const listText = await bodyText(page)
  saveRaw("models-page.txt", listText)

  await page.goto(`/models/reg-${v}`)
  await expect(page.getByText("추론 가능", { exact: true }).first()).toBeVisible({ timeout: 60_000 })
  const detailText = await bodyText(page)
  saveRaw("detail-page.txt", detailText)
  return {
    resultFlowHasFail: flowText.includes("실패"),
    resultPageHasVersion: resultText.includes(String(v)),
    listHasTitle: listText.includes(title),
    detailReady: detailText.includes("추론 가능"),
    detailRiskGone: !detailText.includes("추론 준비 안 됨"),
  }
}

type MV = { ai_model_version_id: number; prepare: { job_id: number; status: string } | null; readiness: { state: string; conflicts?: Record<string, unknown> | null } | null; review: unknown }

test("이미 등록된 PCB 판 — 결과 · 목록 · 상세 화면 · 콘솔만 다시 읽기(V1_VERSION)", async ({ page }) => {
  test.skip(!ONLY_VERSION, "V1_VERSION 이 없으면 건너뜀")
  const v = ONLY_VERSION!
  const seen = watchConsole(page)
  const row = await getJson(`${REG}/model-registrations/${v}`)
  expect(row.status, "등록 줄").toBe(200)
  const title = (row.body as { name: string }).name
  const mvBody = (await getJson(`${DE}/model-versions/${v}`)).body as MV
  const screens = await readScreens(page, v, title)
  const record = {
    run: RUN,
    version: v,
    mvPrepareJob: mvBody.prepare?.job_id ?? null,
    mvPrepareStatus: mvBody.prepare?.status ?? null,
    readinessState: mvBody.readiness?.state ?? null,
    conflictKeys: Object.keys(mvBody.readiness?.conflicts ?? {}),
    ...screens,
    consoleKept: seen.kept.length,
    consoleFiltered: seen.filtered,
  }
  saveRaw("recheck-record.json", record)
  saveRaw("recheck-console-kept.json", seen.kept)
  console.log("PCB-RECHECK", JSON.stringify(record))
  expect(mvBody.prepare?.status).toBe("succeeded")
  expect(mvBody.readiness?.state).toBe("ready")
  expect(screens.resultFlowHasFail).toBe(false)
  expect(screens.resultPageHasVersion).toBe(true)
  expect(screens.listHasTitle).toBe(true)
  expect(screens.detailReady).toBe(true)
  expect(screens.detailRiskGone).toBe(true)
  expect(seen.kept, "콘솔 오류(알려진 예외 셋 밖)").toEqual([])
})

test("PCB 모델 파일 하나 + 데이터셋 파일 → 등록 → 준비 succeeded · readiness ready → 목록 · 상세 「추론 가능」", async ({ page }) => {
  test.skip(!!ONLY_VERSION, "V1_VERSION 이 있으면 화면만 다시 읽는 시험을 돈다")
  const seen = watchConsole(page)
  const title = `v1 PCB 시험 ${RUN}`

  if (DRY) {
    const captured: { upload?: { bytes: number; headers: Record<string, string> }; register?: { headers: Record<string, string> } } = {}
    await page.route("**/api/dataset-uploads", async (route) => {
      captured.upload = { bytes: route.request().postDataBuffer()?.length ?? 0, headers: route.request().headers() }
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ sha256: "d".repeat(64), size_bytes: captured.upload.bytes, file_name: "dry.csv", format: "csv", storage_object_id: 1 }) })
    })
    await page.route("**/api/model-registrations", async (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      const buf = route.request().postDataBuffer() ?? Buffer.alloc(0)
      captured.register = { headers: route.request().headers() }
      saveRaw("dry-bundle.zip", buf)
      saveRaw("dry-register-headers.json", captured.register.headers)
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "dry_run", message: "가로챈 시험(보내지 않음)" } }) })
    })
    await walkToReview(page, title)
    await page.getByRole("button", { name: "등록 완료" }).click()
    await expect.poll(() => !!captured.register, { timeout: 60_000 }).toBe(true)
    const h = captured.register!.headers
    const summary = {
      uploadBytes: captured.upload?.bytes ?? 0,
      uploadFileNameHeader: !!captured.upload?.headers["x-file-name"],
      datasetShaHeader: h["x-dataset-sha256"] === "d".repeat(64),
      hubKey: h["x-hub-instance-key"],
      inferenceFieldsHeader: !!h["x-inference-fields"],
      taskType: h["x-task-type"],
      consoleKept: seen.kept.length,
    }
    console.log("DRY", JSON.stringify(summary))
    expect(summary.uploadBytes).toBe(fs.statSync(DATASET).size)
    expect(summary.datasetShaHeader).toBe(true)
    expect(summary.hubKey).toBe(String(HUB_KEY))
    expect(summary.taskType).toBe("Regression")
    return
  }

  await walkToReview(page, title)
  const uploadP = page.waitForResponse((r) => r.url().includes("/api/dataset-uploads") && r.request().method() === "POST", { timeout: 120_000 })
  const regP = page.waitForResponse((r) => r.url().includes("/api/model-registrations") && r.request().method() === "POST", { timeout: 180_000 })
  await page.getByRole("button", { name: "등록 완료" }).click()
  const up = await uploadP
  const reg = await regP
  const regBody = await reg.json().catch(() => null)
  saveRaw("register-response.json", { status: reg.status(), body: regBody })
  saveRaw("screen-after-register.txt", await bodyText(page))
  expect(up.status(), "데이터셋 올리기").toBe(201)
  expect(reg.status(), `등록 응답 ${reg.status()}`).toBe(201)
  const v = regBody.ai_model_version_id as number
  const jobId = regBody.prepare?.job_id as number
  expect(jobId, "준비 잡 번호").toBeGreaterThan(0)

  const prep = await waitPrep(jobId)
  saveRaw("prep-job.json", prep)
  const first = (await getJson(`${DE}/model-versions/${v}`)).body as MV
  saveRaw("model-version-first.json", first)
  const firstState = first.readiness?.state ?? null
  const firstConflictKeys = Object.keys(first.readiness?.conflicts ?? {})

  // 어긋남이 남았으면(판정 risk) 상세의 「AI 엔진이 찾은 어긋남」 에서 고쳐 저장하고 다시 준비한다(대조표 R8 → R6).
  // PCB AAS 는 도구 칸이 모델 파일과 달라 늘 이 갈래를 탄다 — 칸은 실제 값(파일 쪽)으로 미리 채워져 있어 저장만 누른다.
  let fixedPrepJob: number | null = null
  if (firstState !== "ready") {
    expect(firstConflictKeys, "고칠 어긋남").toEqual(["ai_framework"])
    await page.goto(`/models/reg-${v}`)
    const save = page.getByTestId("conflict-save")
    await expect(save).toBeEnabled({ timeout: 60_000 })
    await save.click()
    const deadline = Date.now() + 15 * 60_000
    let now: MV = first
    while (Date.now() < deadline) {
      now = (await getJson(`${DE}/model-versions/${v}`)).body as MV
      if (now.prepare && now.prepare.job_id !== first.prepare?.job_id && ["succeeded", "failed", "canceled"].includes(now.prepare.status)) break
      await new Promise((r) => setTimeout(r, 3000))
    }
    fixedPrepJob = now.prepare?.job_id ?? null
  }
  const mv = await getJson(`${DE}/model-versions/${v}`)
  saveRaw("model-version.json", mv)
  const row = await getJson(`${REG}/model-registrations/${v}`)
  saveRaw("registration-row.json", row)
  const prepStatus = (prep.body as { status: string }).status
  const mvBody = mv.body as MV

  const screens = await readScreens(page, v, title)

  const record = {
    run: RUN,
    version: v,
    model: regBody.ai_model_id,
    composition: regBody.aas_composition_id,
    datasetLinked: regBody.training_dataset !== undefined && regBody.training_dataset !== null,
    taskType: (row.body as { task_type?: string }).task_type ?? null,
    hubAttachments: (row.body as { hub_attachments?: unknown }).hub_attachments ?? null,
    prepJob: jobId,
    prepStatus,
    firstReadiness: firstState,
    firstConflictKeys,
    fixedPrepJob,
    mvPrepareJob: mvBody.prepare?.job_id ?? null,
    mvPrepareStatus: mvBody.prepare?.status ?? null,
    readinessState: mvBody.readiness?.state ?? null,
    review: mvBody.review === null ? null : "present",
    ...screens,
    consoleKept: seen.kept.length,
    consoleFiltered: seen.filtered,
  }
  saveRaw("record.json", record)
  console.log("PCB", JSON.stringify(record))
  saveRaw("console-kept.json", seen.kept)

  expect(prepStatus).toBe("succeeded")
  expect(record.taskType, "Task = AAS 문제 종류").toBe("Regression")
  expect(mvBody.ai_model_version_id).toBe(v)
  expect(mvBody.prepare?.status).toBe("succeeded")
  expect(mvBody.readiness?.state).toBe("ready")
  expect(screens.resultFlowHasFail).toBe(false)
  expect(screens.resultPageHasVersion).toBe(true)
  expect(screens.listHasTitle).toBe(true)
  expect(screens.detailReady).toBe(true)
  expect(screens.detailRiskGone).toBe(true)
  expect(seen.kept, "콘솔 오류(알려진 예외 셋 밖)").toEqual([])
})
