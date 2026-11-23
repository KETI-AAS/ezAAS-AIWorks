import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

import { expect, test } from "@playwright/test"

import { readZipJson } from "./zip-entry"

// 올리기 → 올린 모델 목록 → 추론 화면 끝 시험. 가짜 응답 없음. 시험 스택(엔진 · 등록 서비스) · 그것을 가리키는 개발 서버가 떠 있어야 한다.
// 보는 것: 화면으로 AASX + 묶음을 올림 → 미리 보기 → 등록 → 올리기 검사 ready(출처 real) → 목록의 그 줄과 엔진 판정 →
//          그 판의 추론 화면(명세 출처 real) → 추론 실행 → 화면이 받은 답 = 엔진 결과 행 = 엔진 밖 직접 예측.
//          그다음 「테스트 데이터 불러오기」(카드 0067) → 표 = 묶음의 reference/input.json → 추론 실행 → 보낸 줄 = 기준 입력,
//          답 = 묶음의 reference/output.json(묶음을 만든 스크립트가 모델을 엔진 밖에서 직접 돌려 쓴 값) = 엔진 결과 행.
//          기댓값은 화면 · 등록 서비스를 거치지 않고 시험이 E2E_BUNDLE zip 에서 바로 읽는다.
//          끝으로 시험 스택의 객체 저장소를 잠깐 멈추고(docker pause) 같은 추론 화면을 다시 연다(카드 0067 고침):
//          화면은 바로 뜨고 그 칸만 「읽는 중」 → 「기준 입력을 못 읽음(registration.store_unavailable)」 + 꺼진 단추.
// 못 보는 것: Hub 길(허브에서 가져오는 경로)은 보지 않는다. 사람 PoC 스택(8000 · 3000)에 대고 돌리지 않는다.
//          저장소가 꺼져 연결이 거절되는 경우(즉시 실패)는 보지 않는다 — 멈춤(응답 없음)이 더 늦는 쪽이다.
// 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  이 가지의 Next 개발 서버(시험 스택을 가리킴)
//   E2E_DE_URL    같은 엔진 API(결과를 바로 읽어 맞댄다)
//   E2E_ACTOR     엔진에 넘길 사용자 번호
//   E2E_AASX      새 판 AASX 경로(셸 · 판이 이미 등록돼 있으면 409 이므로 돌릴 때마다 새로 만든 것)
//   E2E_BUNDLE    모델 묶음 zip 경로
//   E2E_FACTS     엔진 밖에서 같은 모델로 직접 예측한 기준값 JSON({rows, predictions})
//   E2E_STORE_CONTAINER  시험 스택 객체 저장소 컨테이너 이름(예 aas-test-t1-s3). 사람 스택 것(aas-local-*)은 받지 않는다
//   E2E_DOCKER    docker 를 부르는 명령(선택, 기본 docker. WSL 의 docker 면 "wsl -d Ubuntu-24.04 -- docker")
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

const docker = (...args: string[]) => {
  const [cmd, ...pre] = (process.env.E2E_DOCKER?.trim() || "docker").split(/\s+/)
  execFileSync(cmd, [...pre, ...args], { stdio: "pipe", timeout: 30_000 })
}

// 저장소가 멈췄을 때의 상한. 고치기 전 판은 화면 전체가 182.8초 뒤에 떴다(검증 11-10).
// 화면: 기준 입력을 기다리지 않으므로 엔진 명세 읽기만큼. 까닭: 등록 서비스 범위 읽기 상한(약 2초)이 화면 쪽 상한(5초)보다 먼저.
const PAUSED_DRAWN_MS = 5_000
const PAUSED_REASON_MS = 10_000

type Facts = { rows: Record<string, unknown>[]; predictions: unknown[] }

const READY = "확인됨(ready)"
let versionSeen: string | null = null

test.afterAll(async ({ playwright }) => {
  if (!versionSeen) return
  const ctx = await playwright.request.newContext({ baseURL: need("E2E_BASE_URL") })
  try {
    await ctx.post(`/api/de/model-versions/${versionSeen}/sleep`)
  } finally {
    await ctx.dispose()
  }
})

test("실제 엔진: 화면으로 AASX + 묶음을 올려 ready → 올린 모델 목록 → 추론 화면 답 = 직접 예측", async ({ page }) => {
  test.setTimeout(420_000)
  const de = need("E2E_DE_URL").replace(/\/+$/, "")
  const actor = need("E2E_ACTOR")
  const aasx = need("E2E_AASX")
  const bundle = need("E2E_BUNDLE")
  const facts = JSON.parse(readFileSync(need("E2E_FACTS"), "utf-8")) as Facts
  const names = Object.keys(facts.rows[0])
  expect(facts.rows.length).toBe(facts.predictions.length)
  const modelName = `e2e-ai4i-${new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)}`

  let t0 = Date.now()
  const lap = (label: string) => {
    const sec = ((Date.now() - t0) / 1000).toFixed(1)
    test.info().annotations.push({ type: "초", description: `${label}: ${sec}` })
    t0 = Date.now()
  }

  // 1. 올리기 화면
  await page.goto("/register/aasx")
  const form = page.getByTestId("aasx-registration")
  await form.locator('input[type="file"][accept=".aasx"]').setInputFiles(aasx)
  const preview = page.getByTestId("aasx-preview")
  await expect(preview).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await expect(preview).toContainText("데이터셋 이름")
  await expect(preview).toContainText("데이터셋 판")
  await expect(preview).toContainText("문제 종류")
  await expect(preview).toContainText("classification")
  lap("AASX 미리 보기")

  await form.getByLabel("모델 이름 (필수)").fill(modelName)
  await form.getByLabel("작업 종류 (필수)").selectOption("Classification")
  await form.getByLabel("파이썬 판 (선택)").selectOption("3.12")
  await form.locator('input[type="file"][accept=".zip"]').setInputFiles(bundle)
  await page.getByRole("button", { name: "등록", exact: true }).click()

  const result = page.getByTestId("registration-result")
  await expect(result).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await expect(result).toContainText("등록했습니다")
  const rowValue = async (label: string) =>
    (await result.locator("div", { has: page.getByText(label, { exact: true }) }).last().locator("dd").first().innerText()).trim()
  const v = await rowValue("모델 판 번호")
  expect(v).toMatch(/^\d+$/)
  versionSeen = v
  expect((await rowValue("데이터셋 판")).length).toBeGreaterThan(0)
  lap("등록")

  const prep = page.getByTestId("prep-job")
  await expect(prep).toContainText(READY, { timeout: 90_000 })
  await expect(prep).toContainText("출처: real")
  lap("올리기 검사 ready")
  const link = result.getByRole("link", { name: "추론 화면으로 가기" })
  await expect(link).toHaveAttribute("href", `/models/reg-${v}/deploy`)

  // next dev 는 경로를 처음 열 때 번역한다(검증 실측 /models/[id]/deploy 4.9초 — 아래 URL 단언 기본 5초에 걸림).
  // 누르기 전에 그 판의 추론 화면을 한 번 받아 번역을 끝낸다. 200 이 아니면 여기서 실패한다. 데운 초는 기록에 남긴다.
  const warm = await page.request.get(`/models/reg-${v}/deploy`, { timeout: 60_000 })
  expect(warm.status()).toBe(200)
  lap("추론 화면 데우기")

  // 2. 올린 모델 목록
  await page.goto("/models")
  const rows = page.getByTestId("db-model-row").filter({ hasText: modelName })
  await expect(rows).toHaveCount(1, { timeout: 30_000 })
  await expect(rows.getByTestId("engine-verdict")).toHaveText(READY, { timeout: 30_000 })
  await rows.getByRole("link", { name: "추론 화면" }).click()
  await expect(page).toHaveURL(new RegExp(`/models/reg-${v}/deploy$`))
  lap("목록 → 추론 화면")

  // 3. 추론 화면
  await expect(page.getByTestId("contract-blocked")).toHaveCount(0)
  await expect(page.getByTestId("contract-source")).toHaveText(`입력 정보 출처: 엔진 서빙 명세 · 판 ${v} · 출처 real`)
  for (const n of names) await expect(page.getByLabel(`1번째 줄 ${n}`)).toBeVisible()
  lap("명세 칸 확인")

  // 「JSON」 탭은 입력 쪽(앞)과 결과 쪽(뒤) 둘이다. 입력 쪽을 누른다.
  await page.getByRole("tab", { name: "JSON" }).first().click()
  await page.getByLabel("입력 JSON").fill(JSON.stringify(facts.rows))
  const predicted = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith(`/api/de/model-versions/${v}/predict`) && r.status() === 200,
    { timeout: 120_000 }, // 모델을 깨우는 데 40초쯤 걸릴 수 있다
  )
  await page.getByRole("button", { name: "추론 실행" }).click()
  const res = await predicted
  const sent = res.request().postDataJSON() as { rows: Record<string, unknown>[] }
  const body = (await res.json()) as { result_id: number; predictions: unknown[]; provenance?: string }
  lap("추론 실행")

  expect(sent.rows).toEqual(facts.rows)
  expect(body.provenance).toBe("real")
  // 줄마다 {"machine_failure": 0|1} 사전 — 형까지 같아야 한다.
  expect(body.predictions).toEqual(facts.predictions)
  const direct = await page.request.get(`${de}/inference-results/${body.result_id}`, { headers: { "x-actor-user-id": actor } })
  expect(direct.status()).toBe(200)
  expect(((await direct.json()) as { predictions: unknown[] }).predictions).toEqual(body.predictions)
  lap("직접 읽기 대조")

  // 3-1. 라벨 이름(카드 0077): 엔진 명세에 이름 표가 있으면 표 칸이 「이름 (값)」, 확률 칸 머리에 그 이름, CSV 에 <칸>_이름.
  //      이름 표가 없으면(옛 꼴) 값만 보이고 이름 칸이 없다. 기댓값은 화면이 아니라 엔진 명세 · 엔진 답에서 읽는다.
  //      E2E_EXPECT_NAMES=1 이면 이름 표가 있어야 하고, 0 이면 없어야 한다(올린 AASX 의 꼴을 시험이 안다).
  type Out = { name: string; label_names?: Record<string, Record<string, string>> | null; probability_of?: string | null }
  const specRes = await page.request.get(`${de}/model-versions/${v}/input-contract`)
  expect(specRes.status()).toBe(200)
  const outs = ((await specRes.json()) as { output_contract: { outputs: Out[] } }).output_contract.outputs
  const pickName = (n?: Record<string, string>) => n?.ko ?? n?.en ?? n?.und ?? null
  const expectNames = process.env.E2E_EXPECT_NAMES?.trim()
  if (expectNames === "1") expect(outs.filter((o) => o.label_names).length).toBe(1)
  if (expectNames === "1") {
    // 고정 기댓값(명세 밖): 이 시험이 올리는 AI4I 새 꼴 AASX 의 ko 이름은 0=정상 · 1=고장 — 명세의 이름 자체가 틀려도 잡는다
    const named = outs.find((o) => o.label_names)?.label_names
    expect({ "0": named?.["0"]?.ko, "1": named?.["1"]?.ko }).toEqual({ "0": "정상", "1": "고장" })
  }
  if (expectNames === "0") expect(outs.some((o) => o.label_names || o.probability_of)).toBe(false)
  const table = page.getByTestId("result-table")
  const heads = (await table.locator("thead th").allInnerTexts()).map((h) => h.trim())
  const shownRows = await table.locator("tbody tr").count()
  expect(shownRows).toBeGreaterThan(0)
  let namedCells = 0
  for (const o of outs) {
    const col = heads.findIndex((h) => h === o.name || h.startsWith(`${o.name} `))
    expect(col).toBeGreaterThan(0)
    if (o.probability_of) {
      const of = o.probability_of
      const owner = outs.find((x) => x.label_names && of in x.label_names)
      const nm = pickName(owner?.label_names?.[of])
      expect(heads[col]).toContain(nm ? `「${nm}」 확률` : `「${of}」 의 확률`)
    }
    if (!o.label_names) continue
    for (let i = 0; i < shownRows; i++) {
      const value = (body.predictions[i] as Record<string, unknown>)[o.name]
      const nm = pickName(o.label_names[String(value)])
      const cell = (await table.locator("tbody tr").nth(i).locator("td").nth(col).innerText()).trim()
      expect(cell).toBe(nm ? `${nm} (${String(value)})` : String(value))
      namedCells++
    }
  }
  if (expectNames === "1") expect(namedCells).toBe(shownRows)
  const [csvDl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-csv").click()])
  const csvLines = readFileSync((await csvDl.path()) ?? "", "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l !== "")
  const csvHeader = csvLines[0].split(",")
  for (const o of outs) expect(csvHeader.includes(`${o.name}_이름`)).toBe(Boolean(o.label_names))
  // CSV 본문: 줄마다 이름 표가 있는 칸의 값 = 엔진 답, <칸>_이름 = 명세 이름(이름이 없는 값은 빈 칸)
  expect(csvLines.length - 1).toBe(body.predictions.length)
  for (const [i, line] of csvLines.slice(1).entries()) {
    const cells = line.split(",")
    for (const o of outs) {
      if (!o.label_names) continue
      const value = String((body.predictions[i] as Record<string, unknown>)[o.name])
      expect(cells[csvHeader.indexOf(o.name)]).toBe(value)
      expect(cells[csvHeader.indexOf(`${o.name}_이름`)]).toBe(pickName(o.label_names[value]) ?? "")
    }
  }
  lap("라벨 이름 대조")

  // 4. 테스트 데이터 불러오기 — 그 판 묶음의 기준 입력으로 표를 채운다(카드 0067)
  const reference = readZipJson(bundle, "reference/input.json") as Record<string, unknown>[]
  const expected = readZipJson(bundle, "reference/output.json") as unknown[]
  expect(reference.length).toBeGreaterThan(0)
  expect(expected.length).toBe(reference.length)
  await page.getByRole("tab", { name: "직접 입력" }).click()
  await expect(page.getByTestId("sample-unavailable")).toHaveCount(0)
  await expect(page.getByTestId("sample-mismatch")).toHaveCount(0)
  const load = page.getByTestId("load-sample")
  await expect(load).toBeEnabled()
  await load.click()
  for (const [i, row] of reference.entries()) {
    for (const n of names) await expect(page.getByLabel(`${i + 1}번째 줄 ${n}`)).toHaveValue(String(row[n]))
  }
  await expect(page.getByLabel(`${reference.length + 1}번째 줄 ${names[0]}`)).toHaveCount(0)
  lap("테스트 데이터 불러오기")

  const predictedRef = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith(`/api/de/model-versions/${v}/predict`) && r.status() === 200,
    { timeout: 120_000 },
  )
  await page.getByRole("button", { name: "추론 실행" }).click()
  const resRef = await predictedRef
  const sentRef = resRef.request().postDataJSON() as { rows: Record<string, unknown>[] }
  const bodyRef = (await resRef.json()) as { result_id: number; predictions: unknown[]; provenance?: string }
  lap("기준 입력 추론 실행")

  expect(sentRef.rows).toEqual(reference)
  expect(bodyRef.provenance).toBe("real")
  expect(bodyRef.predictions).toEqual(expected)
  const directRef = await page.request.get(`${de}/inference-results/${bodyRef.result_id}`, { headers: { "x-actor-user-id": actor } })
  expect(directRef.status()).toBe(200)
  expect(((await directRef.json()) as { predictions: unknown[] }).predictions).toEqual(expected)
  lap("기준 입력 직접 읽기 대조")

  // 5. 저장소 멈춤 — 화면 전체는 늦지 않고, 「테스트 데이터 불러오기」 칸만 까닭 + 꺼진 단추(카드 0067 고침)
  const store = need("E2E_STORE_CONTAINER")
  expect(store).toMatch(/^aas-test-/)
  docker("pause", store)
  try {
    const t = Date.now()
    await page.goto(`/models/reg-${v}/deploy`, { waitUntil: "commit" })
    await expect(page.getByTestId("contract-source")).toBeVisible({ timeout: PAUSED_DRAWN_MS })
    await expect(page.getByLabel(`1번째 줄 ${names[0]}`)).toBeEditable({ timeout: PAUSED_DRAWN_MS })
    const drawn = Date.now() - t
    // 화면이 기준 입력을 기다리지 않았다는 증거: 그 칸만 아직 읽는 중이다.
    await expect(page.getByTestId("sample-loading")).toBeVisible()
    const why = page.getByTestId("sample-unavailable")
    await expect(why).toContainText("기준 입력을 못 읽음", { timeout: PAUSED_REASON_MS })
    await expect(why).toContainText("registration.store_unavailable")
    const reasoned = Date.now() - t
    await expect(page.getByTestId("load-sample")).toBeDisabled()
    test.info().annotations.push({ type: "초", description: `저장소 멈춤: 화면 ${(drawn / 1000).toFixed(1)} · 까닭 ${(reasoned / 1000).toFixed(1)}` })
    expect(drawn).toBeLessThan(PAUSED_DRAWN_MS)
    expect(reasoned).toBeLessThan(PAUSED_REASON_MS)
  } finally {
    docker("unpause", store)
  }
  lap("저장소 멈춤")
})
