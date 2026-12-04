import type { Locator, Page } from "@playwright/test"

// 옛 흐름 2 · 3 단계를 채우는 공통 줄. 모델 자산 유형을 고르고 파일을 올린 뒤 「작성 내용 검토」까지 간다.
// 「추론에 필요한 정보」 다섯 칸(입력 종류 · 출력 대상 · 출력 이름 · 문제 종류 · 클래스 값)도 채운다(문제 종류 기본 분류 · 클래스 값 O;P). 비워 둔 채로 보려면 skipInference, 회귀로 채우려면 problem: "regression".
export async function fillSteps(
  page: Page,
  opts: { assetLabel?: string; modelFile: { name: string; mimeType: string }; python?: string; skipInference?: boolean; problem?: "classification" | "regression" },
) {
  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill("e2e 데이터셋")
  await page.getByRole("combobox").filter({ hasText: "세부 유형 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByRole("combobox").filter({ hasText: "과제 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("e2e 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await page.getByRole("button", { name: /다음: 모델 정보/ }).click()

  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill("e2e 모델")
  if (opts.assetLabel) {
    await page.getByRole("combobox").first().click() // 모델 자산 유형(트리거에는 값 이름이 보인다)
    await page.getByRole("option", { name: new RegExp(opts.assetLabel) }).click()
  }
  await page.getByRole("combobox").filter({ hasText: "과제 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("e2e 모델 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ ...opts.modelFile, buffer: Buffer.from("PK-zip-bytes") })
  // 가중치 유형은 모델 구조 참조 칸이 더 있다(처음 값은 이제 모델 패키지라, 가중치는 이름으로 골라야 한다)
  if (opts.assetLabel === "가중치") await page.getByPlaceholder("예: registry://models/yolov8-code:v1").fill("registry://models/e2e-code:v1")
  if (opts.python) {
    await page.getByTestId("register-advanced").locator("summary").click() // 세부 설정(파이썬 버전)은 접혀 있다
    await page.getByRole("combobox").filter({ hasText: "고르지 않음" }).click()
    await page.getByRole("option", { name: opts.python }).click()
  }
  if (!opts.skipInference) {
    await page.getByTestId("inference-modality").click()
    await page.getByRole("option", { name: /정형 데이터/ }).click()
    await page.getByTestId("inference-target").fill("label")
    await page.getByTestId("inference-names").fill("label;prob_P")
    await page.getByTestId("inference-problem").click()
    await page.getByRole("option", { name: opts.problem === "regression" ? /회귀/ : /분류/ }).click()
    if (opts.problem !== "regression") await page.getByTestId("inference-class-values").fill("O;P")
  }
  await page.getByRole("button", { name: /입력 내용 검토/ }).click()
}

// 진짜 끝 시험(0136): AAS 가 미리 채운 칸은 그대로 두고(그 값이 엔진이 읽는 값), 빈 칸만 시험 묶음의 답 열쇠로 채운다.
// 문제 종류는 미리 채워져 있으면 두고 비었으면 E2E_PROBLEM(기본 classification), 클래스 값은 분류일 때 비어 있으면 E2E_CLASS_VALUES(기본 0;1 — catboost 시드의 답이 0/1).
// 기본은 시험 시드 catboost-binary 의 답 열쇠(machine_failure · probability). 다른 묶음이면 E2E_OUTPUT_TARGET · E2E_OUTPUT_NAMES.
export async function fillInferenceIfEmpty(page: Page) {
  const modality = page.getByTestId("inference-modality")
  if ((await modality.textContent())?.includes("입력 종류 선택")) {
    await modality.click()
    await page.getByRole("option", { name: /정형 데이터/ }).click()
  }
  const target = page.getByTestId("inference-target")
  if (!(await target.inputValue()).trim()) await target.fill(process.env.E2E_OUTPUT_TARGET ?? "machine_failure")
  const names = page.getByTestId("inference-names")
  if (!(await names.inputValue()).trim()) await names.fill(process.env.E2E_OUTPUT_NAMES ?? "machine_failure;probability")
  const problem = page.getByTestId("inference-problem")
  if ((await problem.textContent())?.includes("문제 종류 선택")) {
    await problem.click()
    await page.getByRole("option", { name: process.env.E2E_PROBLEM === "regression" ? /회귀/ : /분류/ }).click()
  }
  if (!(await problem.textContent())?.includes("회귀")) {
    const values = page.getByTestId("inference-class-values")
    if (!(await values.inputValue()).trim()) await values.fill(process.env.E2E_CLASS_VALUES ?? "0;1")
  }
}

// 0137: AAS 트리는 처음에 모든 마디가 닫혀 있다(뿌리 줄만 보인다). 이름으로 고른 마디를 한 단 펼친다.
export async function expandNode(scope: Page | Locator, label: string) {
  await scope
    .getByText(label, { exact: true })
    .first()
    .locator("xpath=ancestor::div[contains(@class,'group')][1]")
    .getByRole("button", { name: "펼치기" })
    .click()
}

// 보이는 닫힌 마디를 전부 한 단 펼친다 — levels 번 되풀이하면 그만큼 깊이까지 보인다(진짜 자료라 마디 이름을 모를 때).
export async function expandLevels(scope: Page | Locator, levels: number) {
  for (let i = 0; i < levels; i++) {
    const buttons = scope.getByRole("button", { name: "펼치기", exact: true }) // 고를 수 있는 줄(role=button)의 이름에도 「펼치기」 가 든다
    const n = await buttons.count()
    for (let k = 0; k < n; k++) await buttons.first().click()
  }
}
