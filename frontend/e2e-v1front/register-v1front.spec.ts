// registry 0267 — 팀 v1 화면(3200)의 등록 흐름이 우리 뒷단(등록 서비스 8302 · 엔진 8300 · 워커 · 에이전트)에서 끝까지 도나.
//
//   ① 모델 파일 하나(.joblib)만 「학습된 모델 파일 (ML)」로 데이터셋 CSV 없이 — 화면이 「등록 완료」 를 잠그고 까닭 글을
//      보이며 등록 요청이 나가지 않는다(0267 00272f6 의 규칙 · a8 12-09 (B): 막는 것을 그대로 단언).
//   ② 같은 Hub AAS 에 완성 zip(entry.py · model/ · reference/)을 「모델 패키지」로 올린 등록 — 준비 succeeded ·
//      readiness ready 까지 가서 목록 · 상세에 「추론 가능」 으로 보이나(① 과 따로 돈다).
//
// 시험 자료는 데이터 방 대장의 합성 묶음(시험 자료, 실제 모델 아님)이다. 경로 · Hub 키는 환경으로만 받는다.
// 회사 이름 · 칸 이름은 이 파일과 증거 요약에 적지 않는다(원문 증거는 V1_OUT, 리포 밖).
//
// 환경: V1_BASE(3200) · V1_REG(8302) · V1_DE(8300) · V1_ACTOR · V1_HUB_KEY · V1_BUNDLE · V1_MODEL_FILE · V1_OUT
import { expect, test, type ConsoleMessage, type Page } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"
import { directHeaders } from "./relay"

const need = (name: string) => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다`)
  return v
}
const REG = need("V1_REG")
const DE = need("V1_DE")
const ACTOR = need("V1_ACTOR")
const HUB_KEY = Number(need("V1_HUB_KEY"))
const BUNDLE = need("V1_BUNDLE")
const MODEL_FILE = need("V1_MODEL_FILE")
const OUT = need("V1_OUT")
fs.mkdirSync(OUT, { recursive: true })
const RUN = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)

// 콘솔 오류 중 알려진 예외 — 이 둘뿐이다(a8 기본값 · 관제 받아들임 12-08 · 0270 이 저장소 읽기 길을 두어 R13 예외를 뺌). 그 밖은 하나라도 실패.
const KNOWN_404 = [
  // v1 layout.tsx 의 Vercel Analytics 가 부르는 길. 우리 서버(next start)에는 없다 — v1 코드, 운영 꼴에서만.
  { name: "vercel-insights", match: (u: string) => u.includes("/_vercel/insights") },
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
    else seen.kept.push(`${msg.text()} @ ${url}`)
  })
  page.on("pageerror", (err) => seen.kept.push(`pageerror: ${err.message}`))
  return seen
}

async function getJson(url: string) {
  const r = await fetch(url, { headers: directHeaders(url, ACTOR) })
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.text() }
}

function save(name: string, data: unknown) {
  fs.writeFileSync(path.join(OUT, `${RUN}-${name}`), typeof data === "string" ? data : JSON.stringify(data, null, 2))
}

async function hubName(): Promise<string> {
  const r = await getJson(`${REG}/hub-instances?q=${HUB_KEY}&limit=5`)
  const item = (r.body as { items: { instance_key: number; name: string }[] }).items.find((x) => x.instance_key === HUB_KEY)
  if (!item) throw new Error(`Hub 키 ${HUB_KEY} 가 목록에 없다`)
  return item.name
}

// 고르기 칸(SelectTrigger)을 눌러 글이 든 항목을 고른다.
async function pick(page: Page, trigger: string | RegExp, option: string | RegExp | null) {
  await page.getByRole("combobox").filter({ hasText: trigger }).first().click()
  const opt = option === null ? page.getByRole("option").first() : page.getByRole("option", { name: option }).first()
  await opt.click()
}

// 「적용 Task」 는 허브 명판에서 미리 채워질 수 있다(0271 뒤 화면). 빈 칸(「Task 선택」)일 때만 고르고, 채워져 있으면 그 값을 둔다
// — register-pcb.spec.ts 가 0267 에 같은 까닭으로 고르지 않게 한 것과 같은 규칙.
async function pickTaskIfEmpty(page: Page) {
  const empty = page.getByRole("combobox").filter({ hasText: "Task 선택" })
  if (await empty.count()) await pick(page, "Task 선택", null)
}

async function keyword(page: Page, word: string) {
  const box = page.getByLabel("키워드 추가")
  await box.fill(word)
  await box.press("Enter")
}

// v1 등록 화면을 3단계(검토 · 등록)까지 걷는다. 「등록 완료」 는 누르지 않는다.
async function fillThroughScreen(page: Page, opts: { title: string; asPackage: boolean; file: string }) {
  await page.goto("/register")
  const name = await hubName()
  // 허브 줄 하나 = 이름 글을 품고 「가져오기」 단추를 바로 아래 자식으로 둔 가장 가까운 div.
  const row = page.getByText(name, { exact: true }).locator("xpath=ancestor::div[./button][1]")
  await row.getByRole("button", { name: "가져오기" }).click()
  await page.getByRole("button", { name: "다음", exact: true }).click()

  // 2단계 — Dataset 정보(허브 AAS 에서 가져온 칸 + 직접 넣는 칸). 데이터셋 파일은 v1 실제 연결에서 선택이고 보내지 않는다.
  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill(`${opts.title} 데이터셋`)
  await pick(page, "세부 유형 선택", null)
  await pickTaskIfEmpty(page)
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("0267 시험 — 합성 시험 자료")
  await keyword(page, "시험")
  await page.getByRole("button", { name: /다음: Model 정보/ }).click()

  // 2단계 — Model 정보
  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill(opts.title)
  // 0300: 모델 파일 올리는 방법을 먼저 고른다 — 묶음은 「묶음(zip) 하나로」(= 모델 패키지), 모델 파일 하나는 「파일 하나씩」
  await page.getByRole("button", { name: opts.asPackage ? /^묶음\(zip\) 하나로/ : /^파일 하나씩/ }).click()
  await pickTaskIfEmpty(page)
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("0267 시험 — 합성 시험 모델")
  await keyword(page, "시험")
  await page.locator('input[type="file"]').setInputFiles(opts.file)
  await page.getByRole("button", { name: /작성 내용 검토/ }).click()
}

// 3단계까지 걸은 뒤 「등록 완료」 를 누르고, 등록 요청 응답을 돌려준다.
async function registerThroughScreen(page: Page, opts: { title: string; asPackage: boolean; file: string }) {
  await fillThroughScreen(page, opts)
  // 3단계 — 검토 · 등록
  const respP = page.waitForResponse((r) => r.url().includes("/api/model-registrations") && r.request().method() === "POST", { timeout: 120_000 })
  await page.getByRole("button", { name: "등록 완료" }).click()
  const resp = await respP
  const body = await resp.json().catch(() => null)
  return { status: resp.status(), body }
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

async function pageText(page: Page) {
  return (await page.locator("main").first().innerText().catch(() => page.locator("body").innerText())).replace(/\s+\n/g, "\n")
}

// ① 과 ② 는 서로 매이지 않는다(a8 12-09 (B)). workers 1 이라 차례대로 돈다.

// 모델 파일 하나로 올리면 데이터셋 파일(CSV)을 함께 골라야 한다 — 0267(00272f6)이 v1 등록 화면에 넣은 규칙.
// 화면이 일부러 막는 것을 그대로 단언한다: 「등록 완료」 잠김 · 그 안내 글 · 등록 POST 0.
const NEEDS_CSV = "모델 파일 하나로 올릴 때는 데이터셋 파일(CSV)을 함께 골라야 합니다"

test("① 모델 파일 하나만(데이터셋 CSV 없이) — 「등록 완료」 가 잠기고 까닭 글이 보이며 등록 요청은 나가지 않는다", async ({ page }) => {
  const seen = watchConsole(page)
  const posts: string[] = []
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/model-registrations")) posts.push(r.url())
  })
  const title = `v1 시험 파일 하나 ${RUN}`
  await fillThroughScreen(page, { title, asPackage: false, file: MODEL_FILE })
  const button = page.getByRole("button", { name: "등록 완료" })
  await expect(button).toBeDisabled({ timeout: 30_000 })
  await expect(page.getByRole("alert").filter({ hasText: NEEDS_CSV })).toBeVisible()
  await button.click({ force: true }).catch(() => undefined) // 잠긴 단추를 눌러도 요청이 나가지 않는지
  await page.waitForTimeout(3000)
  const text = await pageText(page)
  save("1-screen-blocked.txt", text)
  const record = { buttonDisabled: await button.isDisabled(), reasonShown: text.includes(NEEDS_CSV), registrationPosts: posts.length,
                   consoleKept: seen.kept, consoleFiltered: seen.filtered }
  save("1-record.json", record)
  console.log("① 기록", JSON.stringify(record))
  expect(record.buttonDisabled, "「등록 완료」 잠김").toBe(true)
  expect(record.reasonShown, "까닭 글").toBe(true)
  expect(record.registrationPosts, "등록 POST 수").toBe(0)
  expect(seen.kept, "콘솔 오류(알려진 예외 둘 밖)").toEqual([])
})

test("② 같은 AAS 에 완성 zip — 준비 succeeded · readiness ready · 목록 · 상세 「추론 가능」(① 과 따로)", async ({ page }) => {
  const seen = watchConsole(page)
  const title = `v1 시험 완성 zip ${RUN}`
  const reg = await registerThroughScreen(page, { title, asPackage: true, file: BUNDLE })
  save("2-register-response.json", reg)
  save("2-screen-after-register.txt", await pageText(page))
  expect(reg.status, `등록 응답 ${JSON.stringify(reg.body).slice(0, 400)}`).toBe(201)
  const v = reg.body.ai_model_version_id as number
  const jobId = reg.body.prepare?.job_id as number
  expect(jobId, "준비 잡 번호").toBeGreaterThan(0)

  const prep = await waitPrep(jobId)
  save("2-prep-job.json", prep)
  const mv = await getJson(`${DE}/model-versions/${v}`)
  save("2-model-version.json", mv)
  const regRow = await getJson(`${REG}/model-registrations/${v}`)
  save("2-registration-row.json", regRow)

  // 결과 화면
  await page.goto(`/register/result/${v}`)
  // 진행 줄은 단계 이름에 「완료」 가 늘 있어 그것만으로는 아무것도 보이지 않는다 — 보이는지 + 「실패」 없음으로 본다(준비 결과는 아래 GET 으로)
  await expect(page.getByTestId("prep-flow")).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId("prep-flow")).not.toContainText("실패")
  const resultText = await pageText(page)
  save("2-result-page.txt", resultText)

  // 목록 · 상세
  await page.goto("/models")
  const card = page.locator("a, div").filter({ hasText: title }).last()
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(title).first()).toBeVisible()
  const listText = await pageText(page)
  save("2-models-page.txt", listText)
  await page.goto(`/models/reg-${v}`)
  await expect(page.getByText("추론 가능", { exact: true }).first()).toBeVisible({ timeout: 60_000 })
  const detailText = await pageText(page)
  save("2-detail-page.txt", detailText)

  const prepStatus = (prep.body as { status: string }).status
  const mvBody = mv.body as { ai_model_version_id: number; readiness: { state?: string } | null; prepare: unknown; review: unknown }
  const record = {
    version: v,
    registerBody: { ...reg.body, aasx_source: undefined },
    prepStatus,
    modelVersion: mvBody,
    resultPageHasVersion: resultText.includes(String(v)),
    detailReady: detailText.includes("추론 가능"),
    listHasTitle: listText.includes(title),
    consoleKept: seen.kept,
    consoleFiltered: seen.filtered,
  }
  save("2-record.json", record)
  console.log("② 기록", JSON.stringify({ v, prepStatus, readiness: mvBody.readiness, review: mvBody.review, superseded: reg.body.superseded ?? reg.body.replaced ?? null, filtered: seen.filtered }))

  expect(prepStatus).toBe("succeeded")
  expect(mvBody.ai_model_version_id).toBe(v)
  // 판정 꼴은 { state: blocked | degraded | risk | ready } — 글 속 「ready」 찾기는 「already」 같은 말에도 맞아 쓰지 않는다
  expect(typeof mvBody.readiness === "object" && mvBody.readiness !== null ? mvBody.readiness.state : null).toBe("ready")
  expect(record.detailReady).toBe(true)
  expect(record.listHasTitle).toBe(true)
  expect(record.resultPageHasVersion).toBe(true)
  expect(seen.kept, "콘솔 오류(알려진 예외 둘 밖)").toEqual([])
})
