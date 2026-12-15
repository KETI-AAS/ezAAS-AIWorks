// registry 0272 — v1 화면(feat/v1front-0272) 모델 상세의 계보 한 줄. train-pcb.spec.ts(0269)가 학습 → 「등록」 으로 새 모델 버전을 만든 뒤 돈다.
// 세 곳이 같은지 본다: 엔진 GET /train-runs/{학습}/report(run.base_ai_model_version_id · result.produced_model_version_id)
//   = 등록 서비스 GET /catalog/models/{새 버전}(lineage · ancestry) = 화면 /models/reg-{새 버전} 의 「train-lineage-line」.
// 바탕 모델(출발 버전) 상세에는 줄이 없어야 한다(학습으로 생긴 버전이 아니다). 콘솔 오류는 알려진 예외 셋 밖 0.
// 원문은 V1_OUT(리포 밖)에만. 요약에는 번호 · 수 · 참거짓만 — 모델 이름 · 칸 값을 쓰지 않는다.
// 환경: V1_BASE · V1_REG · V1_DEPLOY_ENGINE · V1_ACTOR · V1_OUT · V1_LINEAGE_VERSION(학습으로 생긴 새 버전) · V1_LINEAGE_RUN(그 학습 실행)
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
const DEPLOY_ENGINE = need("V1_DEPLOY_ENGINE")
const ACTOR = need("V1_ACTOR")
const OUT = need("V1_OUT")
const VERSION = Number(need("V1_LINEAGE_VERSION"))
const RUN_ID = Number(need("V1_LINEAGE_RUN"))
fs.mkdirSync(OUT, { recursive: true })
const RUN = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)

// 콘솔 오류 중 알려진 예외 — 이 둘뿐이다(0270 이 저장소 읽기 길을 두어 R13 예외를 뺌).
const KNOWN_404 = [
  { name: "vercel-insights", match: (u: string) => u.includes("/_vercel/insights") },
  { name: "favicon", match: (u: string) => new URL(u).pathname === "/favicon.ico" },
]

type Seen = { kept: string[]; filtered: Record<string, number> }
function watch(page: Page): Seen {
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

async function call(base: string, p: string) {
  const r = await fetch(`${base}${p}`, { headers: directHeaders(`${base}${p}`, ACTOR) })
  return { status: r.status, body: (await r.json()) as Record<string, any> }
}
const saveRaw = (name: string, data: unknown) =>
  fs.writeFileSync(path.join(OUT, `${RUN}-lineage-${name}`), typeof data === "string" ? data : JSON.stringify(data, null, 2))

test("v1 모델 상세 계보 한 줄 = 등록 서비스 GET = 엔진 학습 기록(콘솔 0)", async ({ page }) => {
  const summary: Record<string, unknown> = { run: RUN, version: VERSION, train_run_id: RUN_ID }
  const seen = watch(page)

  // 엔진: 이 학습이 무엇에서 출발해 어느 버전을 만들었나
  const report = await call(DEPLOY_ENGINE, `/train-runs/${RUN_ID}/report`)
  saveRaw("engine-report.json", report.body)
  expect(report.status).toBe(200)
  const engineBase = report.body.run?.base_ai_model_version_id ?? null
  const engineProduced = report.body.result?.produced_model_version_id ?? null
  summary.engine = { base_version: engineBase, produced_version: engineProduced }
  expect(engineProduced, "엔진이 이은 버전 = 확인할 새 버전").toBe(VERSION)
  expect(engineBase, "엔진 학습의 출발 버전").not.toBeNull()

  // 등록 서비스: 새 버전 상세의 lineage · ancestry
  const detail = await call(REG, `/catalog/models/${VERSION}`)
  saveRaw("registry-detail.json", { lineage: detail.body.lineage, ancestry: detail.body.ancestry })
  expect(detail.status).toBe(200)
  const row = (detail.body.lineage as any[]).find((l) => l.ai_model_version_id === VERSION)
  expect(row, "등록 서비스 lineage 에 새 버전 줄").toBeTruthy()
  const anc = (detail.body.ancestry as any[]).find((a) => a.ai_model_version_id === VERSION)
  summary.registry = {
    train_run_id: row.train_run_id, base_version: row.base?.ai_model_version_id ?? null, base_named: !!row.base?.model_name,
    generation: anc?.generation ?? null, broken: anc?.broken ?? null,
  }
  expect(row.train_run_id, "등록 서비스 학습 실행 = 엔진").toBe(RUN_ID)
  expect(row.base?.ai_model_version_id, "등록 서비스 바탕 버전 = 엔진").toBe(engineBase)
  const baseName: string = row.base.model_name
  expect(baseName, "바탕 모델 이름").toBeTruthy()

  // 화면: 새 버전 상세의 계보 한 줄 — 글을 서비스 값으로 따로 지어 맞춘다(화면 lib 를 쓰지 않는다)
  await page.goto(`/models/reg-${VERSION}`, { waitUntil: "networkidle" })
  const line = page.getByTestId("train-lineage-line")
  await expect(line).toBeVisible()
  const text = (await line.textContent())?.replace(/\s+/g, " ").trim() ?? ""
  saveRaw("screen-line.txt", text)
  const expected = [`바탕 모델 ${baseName} (버전 ${engineBase})`, `학습 실행 ${RUN_ID}`]
  if (anc && anc.generation > 2 && anc.root.ai_model_version_id !== engineBase) {
    expected.push(`맨 처음 ${anc.root.model_name ?? "지워진 모델"} (버전 ${anc.root.ai_model_version_id})`)
  }
  if (anc && (anc.generation > 2 || anc.broken)) expected.push(anc.broken ? `${anc.generation}대째 이상(위 기록 끊김)` : `${anc.generation}대째`)
  const same = text === expected.join(" · ")
  summary.screen = {
    same_text: same, train_run_attr: Number(await line.getAttribute("data-train-run-id")),
    base_version_attr: Number(await line.getAttribute("data-base-version-id")),
  }
  expect(text).toBe(expected.join(" · "))
  expect(Number(await line.getAttribute("data-train-run-id"))).toBe(RUN_ID)
  expect(Number(await line.getAttribute("data-base-version-id"))).toBe(engineBase)
  // 바탕 모델 이름은 그 버전 상세로 가는 링크
  await expect(line.getByRole("link", { name: baseName })).toHaveAttribute("href", `/models/reg-${engineBase}`)

  // 바탕(출발) 버전 상세에는 줄이 없다 — 학습으로 생긴 버전이 아니면 그리지 않는다
  await page.goto(`/models/reg-${engineBase}`, { waitUntil: "networkidle" })
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  const onBase = await page.getByTestId("train-lineage-line").count()
  summary.base_detail_lines = onBase
  expect(onBase, "바탕 버전 상세의 계보 줄 수").toBe(0)

  summary.console = { kept: seen.kept.length, filtered: seen.filtered }
  saveRaw("console.json", seen)
  saveRaw("summary.json", summary)
  console.log(JSON.stringify(summary, null, 2))
  expect(seen.kept, "콘솔 오류(알려진 예외 둘 밖)").toEqual([])
})
