import { expect, type Locator, type Page } from "@playwright/test"

import { storeZip } from "../../lib/register/bundle/store-zip"

// 등록 2 단계(한 번에 한 물음 · 카드 0224)를 물음대로 채우는 도우미 한 곳. 물음 순서 · 칸이 바뀌면 이 파일만 고친다 — 등록 e2e 들은 여기를 부른다.
// 순서: AAS(A1 이 AAS 로 등록합니까 · A2 입력 종류 · A3 타깃 열 · 출력 이름 · A4 문제 종류) → 모델(M1 올리기 방법 · MZ 또는 MF ~ MO 파일(여기 도우미의 M1 단계가 함께 넘긴다) · M2 파이썬 판 · M3 제목 · M4 소개) → 데이터셋(D1 파일 · D2 세부 유형 · D4 소개).
// 이 순서는 lib/register/question-flow.ts 가 정본이다. 단추 · 칸 글은 lib/register/question-text.ts.

let bundleBytes: Promise<Buffer> | null = null
/** 화면의 zip 점검(맨 위 자리 · 필수 파일)을 지나는 가장 작은 묶음 — 이미 만든 zip 을 올리는 길의 시험 파일. 늘 같은 바이트다. */
export function fakeBundle(): Promise<Buffer> {
  const names = ["entry.py", "model/m.cbm", "reference/input.json", "reference/output.json"]
  bundleBytes ??= storeZip(names.map((name) => ({ name, data: new Blob(["x"]) })))
    .then((zip) => zip.arrayBuffer())
    .then((bytes) => Buffer.from(bytes))
  return bundleBytes
}

export type QuestionName = "A1" | "A2" | "A3" | "A4" | "M1" | "M2" | "M3" | "M4" | "D1" | "D2" | "D4" | "P1"
/** 올리기 방법에 따라 열리는 파일 물음(fillStep2 의 순서에는 없다 — M1 단계가 함께 넘긴다). */
export type FileQuestionName = "MZ" | "MF" | "ME" | "MR" | "MI" | "MO"
/** 올릴 파일: 이름 · 종류(내용은 buffer 로 따로) 또는 디스크 경로. */
export type FileSpec = { name: string; mimeType: string } | string

export type Step2Options = {
  assetLabel?: string // 모델 자산 유형(처음 값은 모델 패키지)
  modelFile: FileSpec
  modelTitle?: string // 처음 값은 「e2e 모델」
  python?: string // AAS 가 파이썬 버전을 주지 않았을 때 고를 버전(처음 값 3.12) — 파이썬 판은 넘길 수 없다(0256)
  problem?: "classification" | "regression"
  /** fixed = 정해 둔 값으로 채움(기본). ifEmpty = AAS 가 미리 채운 칸은 그대로 두고 빈 칸만 채움(진짜 허브 자료) */
  inference?: "fixed" | "ifEmpty"
  datasetFile?: FileSpec // 처음 값은 data.csv
  /** 이 물음에 닿으면 채우지 않고 멈춘다(그 물음이 열린 채로) */
  stopAt?: QuestionName
  /** 이 물음부터 채운다(그 물음이 이미 열려 있을 때 — 멈춘 곳에서 이어 채우기) */
  from?: QuestionName
  /** 마지막 「입력 내용 검토」 를 누르지 않고 멈춘다 */
  noReview?: boolean
  modelFileBuffer?: Buffer<ArrayBufferLike>
  datasetBuffer?: Buffer<ArrayBufferLike>
}

const ORDER: QuestionName[] = ["A1", "A2", "A3", "A4", "M1", "M2", "M3", "M4", "D1", "D2", "D4", "P1"]

/** 지금 열린 물음(한 번에 하나뿐이다). */
export const openQuestion = (page: Page): Locator => page.getByTestId("step2-question")

export async function expectOpen(page: Page, id: QuestionName | FileQuestionName) {
  await expect(openQuestion(page)).toHaveAttribute("data-question", id)
}

export const nextButton = (page: Page): Locator => page.getByTestId("step2-next")
export const prevButton = (page: Page): Locator => page.getByTestId("step2-prev")

/** 「다음」(첫 물음은 「이 AAS 로 등록합니다」 · 끝 물음은 「입력 내용 검토」) 을 누른다. */
export async function next(page: Page) {
  await expect(nextButton(page)).toBeEnabled()
  await nextButton(page).click()
}

/** 답한 줄의 「고치기」 로 그 물음을 다시 연다(뒤 물음은 접힌다). */
export async function reopen(page: Page, id: QuestionName | FileQuestionName) {
  await page.getByTestId(`edit-${id}`).click()
  await expectOpen(page, id)
}

/** 위 띠에서 끝낸 묶음 이름을 눌러 그 묶음 첫 물음으로 간다. */
export async function openGroup(page: Page, group: "aas" | "model" | "dataset") {
  await page.getByTestId(`band-${group}`).click()
}

/** 열린 물음의 파일 칸에 파일을 넣는다. 칸이 여럿인 물음(모델 파일)은 칸을 짚어 준다. */
async function setFile(page: Page, file: FileSpec, buffer: Buffer, input: Locator = page.locator('input[type="file"]')) {
  if (typeof file === "string") await input.setInputFiles(file)
  else await input.setInputFiles({ ...file, buffer })
}

async function pickFirstOption(page: Page, placeholder: string) {
  await page.getByRole("combobox").filter({ hasText: placeholder }).click()
  await page.getByRole("option").first().click()
}

async function addKeyword(page: Page, keyword = "e2e") {
  await page.getByLabel("키워드 추가").fill(keyword)
  await page.getByLabel("키워드 추가").press("Enter")
}

// ── AAS 묶음 ─────────────────────────────────────────────────────────────

export async function answerA1(page: Page) {
  await expectOpen(page, "A1")
  await next(page)
}

type InferenceMode = "fixed" | "ifEmpty"

/** A2 입력 종류. */
export async function answerModality(page: Page, mode: InferenceMode = "fixed") {
  await expectOpen(page, "A2")
  const modality = page.getByTestId("inference-modality")
  if (mode === "fixed" || (await modality.textContent())?.includes("모달리티 선택")) {
    await modality.click()
    await page.getByRole("option", { name: /정형 데이터/ }).click()
  }
  await next(page)
}

/** A3 타깃 열 · 출력 이름. */
export async function answerTargetNames(page: Page, mode: InferenceMode = "fixed") {
  await expectOpen(page, "A3")
  const target = page.getByTestId("inference-target")
  const names = page.getByTestId("inference-names")
  if (mode === "fixed") {
    await target.fill("label")
    await names.fill("label;prob_P")
  } else {
    if (!(await target.inputValue()).trim()) await target.fill(process.env.E2E_OUTPUT_TARGET ?? "machine_failure")
    if (!(await names.inputValue()).trim()) await names.fill(process.env.E2E_OUTPUT_NAMES ?? "machine_failure;probability")
  }
  await next(page)
}

/** A4 문제 종류 · 분류 값. */
export async function answerProblem(page: Page, o: { problem?: "classification" | "regression"; mode?: InferenceMode } = {}) {
  const mode = o.mode ?? "fixed"
  const regression = (o.problem ?? (process.env.E2E_PROBLEM === "regression" ? "regression" : "classification")) === "regression"
  await expectOpen(page, "A4")
  const problem = page.getByTestId("inference-problem")
  if (mode === "fixed" || (await problem.textContent())?.includes("문제 유형 선택")) {
    await problem.click()
    await page.getByRole("option", { name: regression ? /회귀/ : /분류/ }).click()
  }
  if (!(await problem.textContent())?.includes("회귀")) {
    const values = page.getByTestId("inference-class-values")
    if (mode === "fixed") {
      if (await values.isEnabled()) await values.fill("O;P") // AAS 가 라벨을 두 개 이상 주면 칸이 잠겨 있다
    }
    else if (!(await values.inputValue()).trim()) await values.fill(process.env.E2E_CLASS_VALUES ?? "0;1")
  }
  await next(page)
}

/** 추론 칸 다섯(A2 ~ A4): fixed 는 정해 둔 값(분류 · O;P), ifEmpty 는 AAS 가 채운 칸을 두고 빈 칸만 시험 묶음의 답 열쇠로 채운다. */
export async function answerInference(page: Page, o: { problem?: "classification" | "regression"; mode?: InferenceMode } = {}) {
  await answerModality(page, o.mode)
  await answerTargetNames(page, o.mode)
  await answerProblem(page, o)
}

// ── 모델 묶음 ────────────────────────────────────────────────────────────

/** M1(모델 패키지): 올리기 방법을 고르고 「다음」 으로 그 방법의 첫 물음을 연다(0237). */
export async function choosePath(page: Page, path: "zip" | "files") {
  await expectOpen(page, "M1")
  await page.getByTestId(`model-path-${path}`).click()
  await next(page)
  await expectOpen(page, path === "zip" ? "MZ" : "MF")
}

/** 모델 패키지면 「묶음(zip)이 있음」 을 골라 zip 물음을 연다(다른 자산 유형은 M1 이 바로 파일 칸이다). */
export async function openZipField(page: Page) {
  await expect(page.getByTestId("step2-question")).toBeVisible()
  if (await page.getByTestId("model-path-zip").count()) await choosePath(page, "zip")
}

/** M1: 모델 자산 유형(접힘 — 고를 때만 연다) · 파일. 모델 패키지는 「묶음(zip)이 있음」 으로 넣는다(하나씩 방법은 register-bundle.spec.ts). 가중치 유형은 모델 구조 참조 칸이 더 있다. */
export async function answerModelFile(page: Page, o: { assetLabel?: string; file: FileSpec; buffer?: Buffer<ArrayBufferLike>; stop?: boolean }) {
  await expectOpen(page, "M1")
  if (o.assetLabel) {
    await page.getByTestId("asset-type-details").locator("summary").click()
    await page.getByTestId("asset-type-details").getByRole("combobox").click()
    await page.getByRole("option", { name: new RegExp(o.assetLabel) }).click()
  }
  await openZipField(page)
  await setFile(page, o.file, o.buffer ?? (await fakeBundle()), page.getByTestId("asset-file-model").locator('input[type="file"]'))
  if (o.assetLabel === "가중치") await page.getByPlaceholder("예: registry://models/yolov8-code:v1").fill("registry://models/e2e-code:v1")
  if (!o.stop) await next(page)
}

/** M2: 파이썬 판은 넘길 수 없다 — AAS 가 주었으면(값이 잠겨 있다) 그대로 다음, 아니면 고른다. */
export async function answerPython(page: Page, version = "3.12") {
  await expectOpen(page, "M2")
  await expect(page.getByTestId("step2-skip")).toHaveCount(0)
  if (!(await page.getByTestId("python-from-aas").count())) {
    await page.locator('[data-reg-field="pyVer"]').click()
    await page.getByRole("option", { name: version }).click()
  }
  await next(page)
}

/** M3: 제목만 묻는다 — 태스크는 묻지 않고 A4 의 문제 유형에서 계산한다(0256). */
export async function answerModelTitle(page: Page, title = "e2e 모델") {
  await expectOpen(page, "M3")
  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill(title)
  await expect(page.locator('[data-reg-field="task"]')).toHaveCount(0)
  await next(page)
}

export async function answerModelIntro(page: Page, summary = "e2e 모델 개요") {
  await expectOpen(page, "M4")
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill(summary)
  await addKeyword(page)
  await next(page)
}

// ── 데이터셋 묶음 ────────────────────────────────────────────────────────

export async function answerDatasetFile(page: Page, file: FileSpec = { name: "data.csv", mimeType: "text/csv" }, buffer: Buffer<ArrayBufferLike> = Buffer.from("a,b\n1,2\n")) {
  await expectOpen(page, "D1")
  await setFile(page, file, buffer)
  await next(page)
}

export async function answerDatasetShape(page: Page) {
  await expectOpen(page, "D2")
  await pickFirstOption(page, "세부 유형 선택")
  await next(page)
}

/** D4: 데이터셋 소개(공개 범위는 맨 끝 따로 P1). */
export async function answerDatasetIntro(page: Page, o: { title?: string } = {}) {
  await expectOpen(page, "D4")
  // 제목 칸은 AAS 에 데이터셋 이름이 없을 때만 있다(0242) — 칸이 그려진 뒤에 있는지 본다
  await expect(page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요")).toBeVisible()
  const title = page.getByPlaceholder("데이터셋 이름을 입력해 주세요")
  if (await title.count()) await title.fill(o.title ?? "e2e 데이터셋")
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("e2e 개요")
  await addKeyword(page)
  await next(page)
}

/** P1: AI 페어 공개 범위(처음 값 「비공개」 그대로). review 가 true 면 마지막 「입력 내용 검토」 까지 누른다. */
export async function answerVisibility(page: Page, o: { review?: boolean } = {}) {
  await expectOpen(page, "P1")
  await expect(page.locator('[data-reg-field="license"]')).toContainText("비공개")
  if (o.review !== false) await next(page)
}

// ── 한 번에 ──────────────────────────────────────────────────────────────

type Action = (page: Page, o: Step2Options) => Promise<void>
const ACTIONS: Record<QuestionName, Action> = {
  A1: (page) => answerA1(page),
  A2: (page, o) => answerModality(page, o.inference),
  A3: (page, o) => answerTargetNames(page, o.inference),
  A4: (page, o) => answerProblem(page, { problem: o.problem, mode: o.inference }),
  M1: (page, o) => answerModelFile(page, { assetLabel: o.assetLabel, file: o.modelFile, buffer: o.modelFileBuffer }),
  M2: (page, o) => answerPython(page, o.python),
  M3: (page, o) => answerModelTitle(page, o.modelTitle),
  M4: (page) => answerModelIntro(page),
  D1: (page, o) => answerDatasetFile(page, o.datasetFile, o.datasetBuffer),
  D2: (page) => answerDatasetShape(page),
  D4: (page) => answerDatasetIntro(page),
  P1: (page, o) => answerVisibility(page, { review: !o.noReview }),
}

/**
 * 2 단계를 물음 순서대로 채우고 「입력 내용 검토」 로 3 단계까지 간다.
 * from 이 있으면 그 물음부터(이미 열려 있어야 한다), stopAt 이 있으면 그 물음이 열린 채로 멈춘다.
 */
export async function fillStep2(page: Page, o: Step2Options) {
  const first = o.from ? ORDER.indexOf(o.from) : 0
  const end = o.stopAt ? ORDER.indexOf(o.stopAt) : ORDER.length
  for (let i = first; i < end; i++) await ACTIONS[ORDER[i]](page, o)
}

/** 옛 이름 그대로(등록 e2e 들이 부르던 fillSteps) — 2 단계를 끝까지 채우고 3 단계까지 간다. */
export const fillSteps = fillStep2

/** 고치러 돌아갔다가: 채워 둔 물음을 「다음」 으로 차례로 지나 끝 물음에서 「입력 내용 검토」 까지 누른다. */
export async function advanceToReview(page: Page) {
  for (let i = 0; i < ORDER.length; i++) {
    const id = await openQuestion(page).getAttribute("data-question")
    await next(page)
    if (id === "P1") return
  }
}

export const DATASET_SHA = "a".repeat(64)

/**
 * 「등록」 이 먼저 부르는 데이터셋 파일 올리기(/api/dataset-uploads)를 가짜로 받는다(서비스 쪽은 0221 시험이 본다).
 * 돌려주는 배열에 올린 요청의 머리글 · 몸통 크기가 쌓인다 — 등록 요청보다 먼저였는지는 calls 순서로 본다.
 * 파일을 고를 때의 「요약만 받기」(0234)는 저장이 아니라 배열에 넣지 않고 아래 요약으로 답한다.
 */
export async function mockDatasetUpload(page: Page, opts: { fail?: boolean } = {}) {
  const uploads: { fileName: string; bytes: number }[] = []
  await page.route("**/api/dataset-uploads", async (route) => {
    const req = route.request()
    if (req.headers()["x-dataset-inspect-only"] === "1") {
      return route.fulfill({ status: 200, json: { summary: { format: "csv", size_bytes: 8, status: "read", rows: 1, columns: 2, column_names: ["a", "b"], column_types: ["integer", "integer"] } } })
    }
    uploads.push({ fileName: decodeURIComponent(req.headers()["x-file-name"] ?? ""), bytes: req.postDataBuffer()?.length ?? 0 })
    if (opts.fail) return route.fulfill({ status: 503, json: { error: { code: "registration.service_unreachable", message: "저장소에 닿지 못했다", retryable: true } } })
    return route.fulfill({ status: 201, json: { sha256: DATASET_SHA, size_bytes: uploads[uploads.length - 1].bytes, file_name: uploads[uploads.length - 1].fileName, format: "csv", storage_object_id: 7 } })
  })
  return uploads
}
