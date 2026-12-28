// 등록 화면(1 ~ 3단계) 조작. 선택자는 역할 · 이름표 · 화면 글이 먼저고, 없을 때만 id · data-.
import { expect, type Locator, type Page } from "@playwright/test"

import { BUNDLE, DATASET_TITLE, INSTANCE, TABLE } from "./data"
import type { Watch } from "./watch"

export type Form = { page: Page; watch: Watch }

export const instanceList = (page: Page) => page.getByRole("navigation", { name: "내 Instance 목록" })
export const instanceRow = (page: Page, name: string) =>
  instanceList(page).getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) })
export const searchBox = (page: Page) => page.getByPlaceholder("이름 또는 Instance ID")

export async function fetchInstance(page: Page, name: string) {
  await instanceRow(page, name).getByRole("button", { name: "가져오기 →" }).click()
}

/** 1단계: 목록에서 가져와 2단계로. */
export async function pickInstance(page: Page, name: string) {
  await page.goto("/register")
  await continueWith(page, name)
}

/** 이미 등록 화면에 있을 때. */
export async function continueWith(page: Page, name: string) {
  await fetchInstance(page, name)
  await page.getByRole("button", { name: "이 항목으로 계속" }).click()
  await expect(datasetTitle(page)).toBeVisible()
}

// 같은 id 가 칸의 윗제목(h3)에도 있다.
export const datasetTitle = (page: Page) => page.locator("input#register-dataset-title")
export const modelTitle = (page: Page) => page.locator("input#register-model-title")
export const datasetField = (page: Page) => page.getByRole("group", { name: /^데이터셋 파일/ })
export const modelField = (page: Page) => page.getByRole("group", { name: /^모델 파일/ })
export const datasetError = (page: Page) => page.locator("#register-dataset-file-error")
export const modelError = (page: Page) => page.locator("#register-model-file-error")
export const datasetRead = (page: Page) => page.getByRole("region", { name: "데이터셋 읽은 결과" })
export const excelLine = (page: Page) => page.locator("[data-excel-sheet]")
export const reuseNotice = (page: Page) => page.locator("[data-dataset-reuse]")
/** 같은 단추가 좁은 화면용까지 둘이다. 보이는 것만. */
export const nextButton = (page: Page) =>
  page.getByRole("button", { name: "다음: 등록 내용 확인하기" }).filter({ visible: true })

export const expectNextOff = (page: Page) => expect(nextButton(page)).toHaveAttribute("aria-disabled", "true")
export const expectNextOn = (page: Page) => expect(nextButton(page)).toHaveAttribute("aria-disabled", "false")

/** 고른 파일을 화면이 다 읽을 때까지. */
async function settled(page: Page) {
  await expect(page.locator('[data-dataset-read="reading"], [data-excel-sheet="reading"]')).toHaveCount(0)
  await expect(page.getByText("올린 파일을 읽고 있어요.")).toHaveCount(0)
}

async function chooseFile(page: Page, group: Locator, input: string, file: string) {
  await page.locator(input).setInputFiles(file)
  await expect(group.getByText(file.split(/[\\/]/).pop()!, { exact: true })).toBeVisible()
  await settled(page)
}

export const chooseDataset = (page: Page, file: string) => chooseFile(page, datasetField(page), "#register-dataset-file", file)
export const chooseModel = (page: Page, file: string) => chooseFile(page, modelField(page), "#register-model-file", file)

async function addKeyword(page: Page, id: string) {
  const input = page.locator(`#${id}`)
  if (await input.locator("xpath=..").getByRole("button", { name: "키워드 시험 빼기" }).count()) return
  await input.fill("시험")
  await input.press("Enter")
}

export type Filling = { title: string; dataset?: string; bundle: string }

/** 2단계의 필수 칸을 모두 채우고 「다음」 이 켜질 때까지. 같은 데이터셋 주소가 등록돼 있으면 제목은 잠겨 있다. */
export async function fillForm(page: Page, { title, dataset = TABLE.training, bundle }: Filling) {
  if (await datasetTitle(page).isEditable()) await datasetTitle(page).fill(DATASET_TITLE)
  await chooseDataset(page, dataset)
  await page.locator("#register-dataset-dataCategory").selectOption({ label: "표" })
  await page.locator("#register-dataset-summary").fill("공개 AI4I 2020 표 데이터")
  await addKeyword(page, "register-dataset-keywords")
  await modelTitle(page).fill(title)
  await chooseModel(page, bundle)
  await page.locator("#register-model-summary").fill("설비 고장을 예측하는 시험 모델")
  await addKeyword(page, "register-model-keywords")
  await expectNextOn(page)
}

export async function openForm(page: Page, watch: Watch): Promise<Form> {
  await pickInstance(page, INSTANCE.normal)
  await fillForm(page, { title: "e2e 파일 검사", bundle: BUNDLE.normal })
  return { page, watch }
}

/**
 * 나쁜 파일을 넣기 전의 바탕: 정상 파일 둘을 골라 「다음」 이 켜진 것을 본다.
 * 앞 시험의 글이 남아 통과하거나, 다른 빈 칸 때문에 「다음」 이 꺼진 것을 통과로 치지 않게.
 */
export async function baseline({ page }: Form) {
  await chooseDataset(page, TABLE.training)
  await chooseModel(page, BUNDLE.normal)
  await expectNextOn(page)
}

export async function toReview(page: Page) {
  await nextButton(page).click()
  await expect(page.getByRole("button", { name: "등록하기" })).toBeVisible()
}

export const registerButton = (page: Page) => page.getByRole("button", { name: "등록하기" })

/** 1단계부터 「등록하기」 를 누르는 데까지. */
export async function submitNew(page: Page, instance: string, filling: Filling) {
  await pickInstance(page, instance)
  await fillForm(page, filling)
  await toReview(page)
  await registerButton(page).click()
}
