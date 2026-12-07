import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { FORMAT_VALUES, stripProperNouns } from "./fixtures/proper-nouns"

import { openSetting, pickModel } from "./train-pick"

// 학습 화면 모양 시험(0189 조각 D) — 1단계(모델 고르기) · 6단계(학습 실행) · 7단계(결과 확인)를 세 폭(1440 · 1280 · 390)에서 분류 · 회귀로 돌며
// ① 화면을 png 로 남기고 ② 내려간 단추 · 글자를 검사하고 ③ 학습 상자 안 화면 글에 영어가 없는지 본다. 가짜 응답 — 숫자는 모두 지어낸 견본이다(실제 엔진 값이 아니다).
//
// 서버: 가짜 엔진 look 판(한글 이름 · 분류 모델 판 2 · 짝 3 / 회귀 모델 판 22 · 짝 33)과 이 가지를 지은 next start.
//   node e2e/fixtures/fake-engine.mjs 3158 look
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 pnpm exec next start -H 127.0.0.1 -p 3157   (사람 스택 포트 3000 · 3100 에 닿지 않는다)
//   E2E_BASE_URL=http://127.0.0.1:3157 E2E_SHOT_DIR=<png 를 둘 폴더> pnpm exec playwright test e2e/train-v1-look.spec.ts
// E2E_SHOT_DIR 이 없으면 건너뛰지 않고 실패한다.
//
// 브라우저가 부르는 엔진 답(학습 계약 · 알고리즘 목록 · 데이터셋 · 잡 목록 · 학습 잡 · 보고)은 page.route 로 흉내 낸다. 서버가 읽는 모델 카드 · 등록 행은 가짜 엔진이 준다.
// 가짜 값은 모두 한글(모델 · 데이터셋 · 열 · 파일 이름)이라, 화면에 영어가 보이면 화면 글의 영어다.
//
// 내려간 단추 · 글자 검사(학습 상자 안의 button · a 가운데 글자가 있고 안에 단락 · 칸이 없는 것):
//   · 넘침: scrollWidth ≤ clientWidth + 1 (글자가 단추 밖으로 잘리거나 삐져나오지 않는다)
//   · 두 줄 꺾임: 글자 조각들이 차지한 높이 < 한 줄 높이(줄 높이)의 1.6 배
//   · 단계 줄 칸이 서로 겹치지 않음(좁은 폭에서 칸이 줄어 글자가 포개지는 것)
//   제외: 글자 없는 아이콘 단추 · 안에 단락(p) · 칸(div) · 목록이 든 단추(강도 타일은 설명이 여러 줄인 것이 설계) · 안 보이는 것(display none · inert).
//   학습 상자 밖(왼쪽 메뉴 · 위 띠 = 공통 부품, 0184 몫)은 걸려도 시험을 실패시키지 않고 시험 주석(annotation)으로만 남긴다.
// 화면 글 영어 검사: 학습 상자(train-workbench) 안 보이는 글 + placeholder · aria-label · title · alt 에서 고유명사(fixtures/proper-nouns)를 빼고 라틴 글자 낱말이 0 이어야 한다.
//   예외: 데이터셋 파일 형식 이름(csv · parquet — 엔진이 준 형식 값). code 칸(파일 검사 값 같은 엔진 값)은 보지 않는다.

const SHOT_DIR = process.env.E2E_SHOT_DIR?.trim() ?? ""

type Kind = "분류" | "회귀"
const WIDTHS = [1440, 1280, 390] as const

const CATBOOST_PARAMS = [
  { name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 },
  { name: "depth", type: "int", default: 6, minimum: 1, maximum: 16 },
  { name: "learning_rate", type: "float", default: 0.05, minimum: 0.001, maximum: 1 },
  { name: "l2_leaf_reg", type: "float", default: 3, minimum: 0, maximum: 100 },
]
const FEATURES = ["주축 온도", "회전 속도", "진동 세기", "공구 사용 시간"].map((name) => ({
  name,
  dtype: "float",
  unit: null,
  train_min: null,
  train_max: null,
  allowed_values: null,
  is_required: true,
}))

const SCENE = {
  분류: {
    composition: 3,
    version: 2,
    jobId: 51,
    datasetId: 5,
    problem: "binary_classification",
    target: { name: "고장 여부", dtype: "int", labels: ["0", "1"] },
    metric: "accuracy",
    threshold: "0.8",
    verdict: "passed",
    // 지어낸 견본 숫자
    now: { metrics: { accuracy: 0.9125, f1: 0.8734, roc_auc: 0.9561 }, primary: ["accuracy", 0.9125] as const },
    prev: null,
  },
  회귀: {
    composition: 33,
    version: 22,
    jobId: 52,
    datasetId: 6,
    problem: "regression",
    target: { name: "소비 전력", dtype: "float", labels: null },
    metric: "rmse",
    threshold: "",
    verdict: "not_set",
    now: { metrics: { rmse: 11.8127, mae: 7.9042, r2: 0.7463 }, primary: ["rmse", 11.8127] as const },
    prev: { jobId: 41, metrics: { rmse: 12.4551, mae: 8.1307, r2: 0.7102 } },
  },
} as const

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) })

const report = (kind: Kind, jobId: number, metrics: Record<string, number>, primary: readonly [string, number], verdict: string) => {
  const s = SCENE[kind]
  return {
    run: { train_run_id: jobId, status: "succeeded", ai_ready_dataset_id: s.datasetId, base_ai_model_version_id: s.version, finished_at: "2026-12-04T11:30:00Z" },
    recipe: {
      algorithm: "catboost",
      problem_type: s.problem,
      framework: "catboost",
      split_method: "random",
      time_column: null,
      train_ratio: 0.7,
      valid_ratio: 0.1,
      test_ratio: 0.2,
      random_seed: 42,
    },
    result: {
      metrics,
      primary_metric_name: primary[0],
      primary_metric_value: primary[1],
      validation_verdict: verdict,
      produced_model_version_id: null,
      bundle_storage_object_id: 301,
      aasx_storage_object_id: 302,
      random_seed: 42,
    },
    model_file: { file_state: "present", file_name: "학습한 모델", size_bytes: 123456, content_hash: "0123456789abcdef", found_by: "기록", purged_at: null },
    events: [],
    container: null,
    log: null,
  }
}

const jobItem = (jobId: number, version: number, minutes: number) => ({
  job_id: jobId,
  kind: "train",
  status: "succeeded",
  processed: 500,
  total: 500,
  cancel_requested: false,
  error: null,
  created_at: "2026-12-03T09:00:00Z",
  started_at: "2026-12-03T09:00:10Z",
  finished_at: new Date(Date.parse("2026-12-03T09:00:10Z") + minutes * 60_000).toISOString(),
  queue_position: null,
  user_id: 1,
  ai_model_version_id: version,
  provenance: "real",
})

// 브라우저가 부르는 엔진 읽기 · 학습 길을 가짜로 둔다. phase.value 로 학습 잡 상태(running → succeeded)를 시험이 바꾼다.
async function mockEngine(page: Page, kind: Kind, phase: { value: "running" | "succeeded" }, posted: { body: Record<string, unknown> | null }) {
  const s = SCENE[kind]
  await page.route(/\/api\/de\/model-versions\/(\d+)\/train-contract$/, (r) => {
    const v = Number(/model-versions\/(\d+)\//.exec(r.request().url())?.[1])
    const scene = v === SCENE.분류.version ? SCENE.분류 : SCENE.회귀
    return r.fulfill(
      json({
        ai_model_version_id: v,
        trainable: true,
        reason: null,
        algorithm: "catboost",
        framework: "catboost",
        problem_type: scene.problem,
        features: FEATURES,
        target: scene.target,
        params: CATBOOST_PARAMS,
        provenance: "real",
      }),
    )
  })
  await page.route(/\/api\/de\/train-algorithms$/, (r) =>
    r.fulfill(
      json({
        algorithms: [{ algorithm: "catboost", framework: "catboost", problem_types: ["binary_classification", "multiclass_classification", "regression"], params: CATBOOST_PARAMS }],
        metrics: {
          binary_classification: [
            { name: "accuracy", higher_is_better: true },
            { name: "f1", higher_is_better: true },
            { name: "roc_auc", higher_is_better: true },
          ],
          multiclass_classification: [
            { name: "accuracy", higher_is_better: true },
            { name: "f1_macro", higher_is_better: true },
          ],
          regression: [
            { name: "rmse", higher_is_better: false },
            { name: "mae", higher_is_better: false },
            { name: "r2", higher_is_better: true },
          ],
        },
        split_methods: ["random", "time_based"],
      }),
    ),
  )
  await page.route(/\/api\/de\/ai-ready-datasets/, (r) => {
    const v = Number(new URL(r.request().url()).searchParams.get("ai_model_version_id") ?? s.version)
    const scene = v === SCENE.분류.version ? SCENE.분류 : SCENE.회귀
    return r.fulfill(
      json({
        items: [
          {
            ai_ready_dataset_id: scene.datasetId,
            dataset_build_id: 1,
            name: scene === SCENE.분류 ? "설비 고장 기록" : "설비 전력 기록",
            version: "1",
            format: "csv",
            record_count: 5200,
            column_count: 5,
            build_ai_model_version_id: v,
            size_bytes: 400000,
            created_at: "2026-12-01T00:00:00Z",
          },
        ],
        next_before: null,
      }),
    )
  })
  // 잡 목록: 회귀만 같은 판의 앞 학습 하나(3분 걸림 · 같은 조건)를 둔다 → 예상 시간 · 앞 학습 비교 줄. 분류는 앞 학습 없음.
  await page.route(/\/api\/admin\/jobs/, (r) => r.fulfill(json({ items: s.prev ? [jobItem(s.prev.jobId, s.version, 3)] : [], next_before: null })))
  await page.route(
    (u) => u.pathname.startsWith("/api/de/train-runs"),
    (r) => {
      const req = r.request()
      const p = new URL(req.url()).pathname
      if (req.method() === "POST" && p === "/api/de/train-runs") {
        posted.body = req.postDataJSON() as Record<string, unknown>
        return r.fulfill(json({ job_id: s.jobId, kind: "train", status: "queued" }, 202))
      }
      if (/\/events$/.test(p)) return r.abort() // 쪽지 흐름을 끊어 3초 간격 다시 읽기로 간다
      if (/\/logs$/.test(p)) {
        // 프로그램 출력 줄(지어낸 견본): CatBoost 손실 줄 · 진행 줄 · 빈칸 없는 긴 줄. 이어 읽기는 after 로 거른다.
        const after = Number(new URL(req.url()).searchParams.get("after") ?? 0)
        const texts = ["0:	learn: 0.0900000	test: 0.0910000	total: 52ms	remaining: 26s", "단계 180/500 · 체크포인트 180", `Warning: ${"very_long_token_without_spaces_".repeat(8)}end`]
        const lines = texts.map((text, i) => ({ seq: i + 1, at: "2026-12-04T01:00:00Z", attempt: 1, origin: "container", text })).filter((l) => l.seq > after)
        return r.fulfill(json({ lines, next_after: 3, more: false, finished: phase.value === "succeeded", truncated: false, dropped_lines: 0, expired: false }))
      }
      const rep = /\/train-runs\/(\d+)\/report$/.exec(p)
      if (rep) {
        const id = Number(rep[1])
        if (s.prev && id === s.prev.jobId) return r.fulfill(json(report(kind, id, s.prev.metrics, ["rmse", s.prev.metrics.rmse], "not_set")))
        return r.fulfill(json(report(kind, id, s.now.metrics, s.now.primary, s.verdict)))
      }
      const one = /\/train-runs\/(\d+)$/.exec(p)
      if (one) {
        const done = phase.value === "succeeded"
        return r.fulfill(
          json({ job_id: Number(one[1]), kind: "train", status: phase.value, processed: done ? 500 : 180, total: 500, attempt: 1, max_attempts: 3, restarted: false, silent_seconds: 0, error: null, provenance: "real" }),
        )
      }
      return r.fulfill(json({ error: { code: "e2e.unmocked", message: "가짜 응답에 없는 길" } }, 404))
    },
  )
}

type Finding = { screen: string; name: string; problem: string }

// 학습 상자 안 button · a 의 넘침 · 두 줄 꺾임. 상자 밖은 따로 센다.
async function scanButtons(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector('[data-testid="train-workbench"]')
    const found: { name: string; problem: string; inside: boolean }[] = []
    let scanned = 0
    for (const el of Array.from(document.querySelectorAll("button, a"))) {
      const rect = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      if (rect.width === 0 || rect.height === 0 || cs.display === "none" || cs.visibility === "hidden" || el.closest("[inert]")) continue
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim()
      if (text === "") continue // 아이콘 단추 제외
      if (el.querySelector("p, div, ul, ol, li, h1, h2, h3, h4, section")) continue // 안에 단락이 든 단추(강도 타일 등) 제외
      const name = `${el.getAttribute("data-testid") ?? el.tagName.toLowerCase()}「${text.slice(0, 24)}」`
      const inside = box !== null && box.contains(el)
      if (inside) scanned += 1
      if (el.scrollWidth > el.clientWidth + 1) found.push({ name, problem: `넘침 scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`, inside })
      let top = Infinity
      let bottom = -Infinity
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if ((n.textContent ?? "").trim() === "") continue
        const range = document.createRange()
        range.selectNodeContents(n)
        for (const rc of Array.from(range.getClientRects())) {
          if (rc.height === 0) continue
          top = Math.min(top, rc.top)
          bottom = Math.max(bottom, rc.bottom)
        }
      }
      const fs = parseFloat(cs.fontSize)
      const lh = cs.lineHeight === "normal" ? fs * 1.2 : parseFloat(cs.lineHeight)
      if (Number.isFinite(top) && bottom - top >= lh * 1.6) found.push({ name, problem: `두 줄 꺾임 글자 높이 ${(bottom - top).toFixed(1)} ≥ 줄 높이 ${lh.toFixed(1)} × 1.6`, inside })
    }
    // 단계 줄 칸끼리 겹치지 않는다(좁은 폭에서 칸이 줄어 글자가 포개지는 것 — 글자가 꺾이지 않아 위 검사로는 안 잡힌다).
    const items = Array.from(document.querySelectorAll('[data-testid="train-stepper"] li > button'))
    for (let i = 0; i + 1 < items.length; i++) {
      const a = items[i].getBoundingClientRect()
      const b = items[i + 1].getBoundingClientRect()
      if (a.right > b.left + 1) found.push({ name: `train-stepper 칸 ${i + 1} · ${i + 2}`, problem: `겹침 ${(a.right - b.left).toFixed(1)}px`, inside: true })
    }
    return { found, scanned }
  })
}

// 학습 상자 안 화면 글(보이는 글 + 속성 글)의 라틴 낱말(앞뒤 글 조각 · 가장 가까운 testid 와 함께).
async function latinWords(page: Page): Promise<string[]> {
  const texts = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="train-workbench"]')
    if (box === null) return [{ t: "(학습 상자 없음)", where: "" }]
    const out: { t: string; where: string }[] = []
    const whereOf = (el: Element | null) => `${el?.closest("[data-testid]")?.getAttribute("data-testid") ?? "?"}>${el?.tagName.toLowerCase()}.${(el?.getAttribute("class") ?? "").slice(0, 30)}`
    // 보이는 글 조각만(닫힌 세부 설정 · 숨김 제외). 엔진 값을 담는 code 칸은 화면 글이 아니다.
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement
      // 프로그램 출력 줄 본문은 학습 프로그램의 원문이라 보지 않는다(칸 이름 · 안내 글은 본다).
      if (el === null || el.closest('code, [data-testid="train-output-lines"]') || !el.checkVisibility() || getComputedStyle(el).clipPath.includes("inset(50%)")) continue // 화면 낭독용 숨은 글 제외
      const t = (n.textContent ?? "").trim()
      if (t !== "") out.push({ t, where: whereOf(el) })
    }
    for (const sel of Array.from(box.querySelectorAll("select")))
      if (sel.checkVisibility()) for (const o of Array.from(sel.options)) out.push({ t: o.text, where: `${whereOf(sel)} 고르기 칸` })
    for (const el of Array.from(box.querySelectorAll("[placeholder], [aria-label], [title], [alt]")))
      for (const a of ["placeholder", "aria-label", "title", "alt"]) {
        const v = el.getAttribute(a)
        if (v) out.push({ t: v, where: `${whereOf(el)} ${a}` })
      }
    return out
  })
  const found: string[] = []
  for (const { t, where } of texts) {
    // 괄호 안 영어 병기(사람 12-07 「한국어 기술 용어 (English)」)와 규제 이름 L2 는 영어 글로 세지 않는다. 병기 밖 영어는 그대로 걸린다.
    const rest = stripProperNouns(t.replace(/\([A-Za-z][A-Za-z0-9_ -]*\)/g, " ").replace(/\bL2\b/g, " "), FORMAT_VALUES)
    for (const m of rest.matchAll(/[A-Za-z][A-Za-z0-9_.-]*/g)) {
      const at = m.index ?? 0
      found.push(`${m[0]} ← 「${rest.slice(Math.max(0, at - 14), at + m[0].length + 14).replace(/\s+/g, " ")}」(${where})`)
    }
  }
  return found
}

async function snap(page: Page, width: number, kind: Kind, screen: string, findings: Finding[], outside: string[], scans: string[]) {
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SHOT_DIR, `${width}-${screen}-${kind}.png`), fullPage: true })
  const { found, scanned } = await scanButtons(page)
  // 검사가 비어 있지 않다는 것: 학습 상자 안에서 글자 있는 단추 · 링크를 실제로 훑었다(단계 줄 일곱 + 화면 단추들).
  if (scanned < 8) findings.push({ screen, name: "검사 대상", problem: `훑은 단추 · 링크가 ${scanned} 개뿐` })
  scans.push(`${screen}:${scanned}`)
  for (const f of found) {
    if (f.inside) findings.push({ screen, name: f.name, problem: f.problem })
    else outside.push(`${screen} ${f.name} ${f.problem}`)
  }
  for (const w of await latinWords(page)) findings.push({ screen, name: w, problem: "화면 글에 영어 낱말" })
}

for (const width of WIDTHS) {
  for (const kind of ["분류", "회귀"] as const) {
    test(`${width}px · ${kind}: 1 · 6 · 7단계 화면을 남기고 내려간 단추 · 영어가 없다 (가짜 응답)`, async ({ page }) => {
      if (!SHOT_DIR) throw new Error("E2E_SHOT_DIR 이 없다 — 캡처를 둘 폴더를 준다(이 시험은 건너뛰지 않는다)")
      mkdirSync(SHOT_DIR, { recursive: true })
      const s = SCENE[kind]
      const findings: Finding[] = []
      const outside: string[] = []
      const scans: string[] = []
      const phase: { value: "running" | "succeeded" } = { value: "running" }
      const posted: { body: Record<string, unknown> | null } = { body: null }
      await page.setViewportSize({ width, height: 900 })
      await mockEngine(page, kind, phase, posted)

      // 1단계: 카드를 고르면 오른쪽에 학습 정보가 붙는다
      await page.goto("/training/start")
      await expect(page.getByTestId("train-workbench")).toBeVisible()
      // 가짜 엔진을 look 판 없이 띄우면 모델 이름이 「e2e …」 라 영어 검사가 자료 값을 잡는다 — 여기서 까닭을 말하고 멈춘다.
      await expect(page.getByTestId("train-workbench"), "가짜 엔진을 look 판으로 띄워야 합니다: node e2e/fixtures/fake-engine.mjs <포트> look").not.toContainText("e2e ")
      await pickModel(page, s.composition)
      await expect(page.getByTestId("train-contract-trainable")).toHaveAttribute("data-trainable", "true")
      await snap(page, width, kind, "1단계", findings, outside, scans)

      // 6단계: 바로 간다(2 ~ 5 건너뜀)
      await page.getByTestId("train-model-next").click()
      await expect(page.getByTestId("train-run-step")).toBeVisible()
      await page.getByTestId("train-dataset").selectOption(String(s.datasetId))
      await snap(page, width, kind, "6단계", findings, outside, scans)
      await openSetting(page, "split")
      await snap(page, width, kind, "6단계-분할", findings, outside, scans)
      await openSetting(page, "criterion")
      await page.getByTestId("train-metric").selectOption(s.metric)
      if (s.threshold) await page.getByTestId("train-threshold").fill(s.threshold)
      await snap(page, width, kind, "6단계-지표", findings, outside, scans)

      // 직접 설정 타일(반복 칸) + 다른 하이퍼파라미터 열림
      await openSetting(page, "params")
      await page.getByTestId("train-intensity").getByRole("button", { name: /직접 설정/ }).click()
      await page.getByTestId("train-advanced").locator("summary").click()
      await expect(page.getByTestId("train-param-iterations")).toBeVisible()
      await snap(page, width, kind, "6단계-세부", findings, outside, scans)

      // 요약 → 시작 → 6단계에 머물며 진행
      await openSetting(page, "summary")
      await snap(page, width, kind, "6단계-요약", findings, outside, scans)
      await page.getByTestId("train-submit").click()
      await expect(page.getByTestId("train-cancel")).toBeVisible()
      await expect(page.getByTestId("train-state")).toBeVisible()
      expect(posted.body).toMatchObject({ ai_model_version_id: s.version, aas_composition_id: s.composition, ai_ready_dataset_id: s.datasetId, problem_type: s.problem, target_name: s.target.name })
      await expect(page.getByTestId("train-step-6")).toBeVisible()
      // 프로그램 출력 칸: 줄이 보이고, 빈칸 없는 긴 줄이 칸도 화면도 밀지 않는다.
      await expect(page.getByTestId("train-output-line")).toHaveCount(3)
      expect(await page.getByTestId("train-output-lines").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await page.getByTestId("train-output").screenshot({ path: path.join(SHOT_DIR, `${width}-6단계-출력-${kind}.png`) })
      await snap(page, width, kind, "6단계-진행", findings, outside, scans)

      // 끝나면 7단계
      phase.value = "succeeded"
      await expect(page.getByTestId("train-step-7")).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId("train-band")).toHaveAttribute("data-tone", s.verdict === "passed" ? "ok" : "neutral", { timeout: 10_000 })
      if (s.prev) {
        await expect(page.getByTestId("train-compare-rows")).toBeVisible({ timeout: 10_000 })
        await expect(page.getByTestId("train-compare-rmse")).toBeVisible()
      } else {
        await expect(page.getByTestId("train-compare-none")).toBeVisible({ timeout: 10_000 })
      }
      await snap(page, width, kind, "7단계", findings, outside, scans)

      test.info().annotations.push({ type: "훑은 단추 · 링크 수(학습 상자 안)", description: scans.join(" · ") })
      if (outside.length > 0) test.info().annotations.push({ type: "학습 상자 밖(공통 부품 · 0184 몫) 걸림", description: outside.join(" / ") })
      expect(findings, `걸린 것: ${JSON.stringify(findings)}`).toEqual([])
    })
  }
}

// 검사 틀 자체 시험: 일부러 좁게 만든 단추 둘(꺾임 · 넘침)을 학습 상자에 넣으면 검사가 둘 다 잡아낸다 — 「걸린 것 없음」 이 빈 검사 때문이 아님을 보인다.
test("검사 틀은 두 줄로 꺾이거나 넘치는 단추를 실제로 잡아낸다 (가짜 응답)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await mockEngine(page, "분류", { value: "running" }, { body: null })
  await page.goto("/training/start")
  await expect(page.getByTestId("train-workbench")).toBeVisible()
  await page.evaluate(() => {
    const box = document.querySelector('[data-testid="train-workbench"]')!
    const wrap = document.createElement("button")
    wrap.textContent = "학습을 시작하고 진행 상태를 확인하는 아주 긴 단추 글자"
    wrap.style.cssText = "width:60px;display:block"
    wrap.setAttribute("data-testid", "probe-wrap")
    const over = document.createElement("button")
    over.textContent = "넘치는 단추 글자가 잘립니다"
    over.style.cssText = "width:60px;overflow:hidden;white-space:nowrap;display:block"
    over.setAttribute("data-testid", "probe-over")
    box.append(wrap, over)
  })
  const { found } = await scanButtons(page)
  const names = found.filter((f) => f.inside).map((f) => f.name)
  expect(names.some((n) => n.startsWith("probe-wrap") && found.some((f) => f.name === n && f.problem.startsWith("두 줄")))).toBe(true)
  expect(found.some((f) => f.name.startsWith("probe-over") && f.problem.startsWith("넘침"))).toBe(true)
})
