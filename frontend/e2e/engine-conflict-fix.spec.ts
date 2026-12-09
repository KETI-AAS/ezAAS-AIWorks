import { expect, test } from "@playwright/test"

// 엔진이 어긋남을 찾은 칸을 모델 상세에서 고치는 길(0152). 엔진 판정 · 저장 · 다시 준비는 브라우저 쪽 부름이라 응답을 흉내 낸다(가짜 판정).
// 상세 화면 자체(서버가 읽는 줄)는 진짜다 — 시험 스택에 등록된 모델 아무거나 하나(E2E_REG_VERSION = 그 모델의 첫 판 번호, 예: t1 시드 줄). 판정 · 저장 · 다시 준비 응답이 그 번호로 흉내 난다.
// 필요한 것: 화면 서버(E2E_BASE_URL) · 등록 서비스(REGISTRY_MODEL_REGISTRY_URL)에 등록된 모델 하나 · E2E_REG_VERSION. 사람 스택 줄은 쓰지 않는다.
// 보는 것: 어긋난 칸만 열림(고칠 칸이 없는 파일 · 환경 쪽은 접힌 까닭 — 도구 칸은 0197 부터 열린다) → 실제 값으로 미리 채움 → 고쳐 적기 → 「저장하고 다시 준비」 한 번에 저장 몸통 · 다시 준비 요청 → 진행 표시 → 끝나면 어긋남 자리가 사라짐.
// 못 보는 것: 서비스가 실제로 쓰는 것 · 엔진이 고친 값을 먼저 쓰는 것(deployengine 0153) — 실제 확인(어긋남 → 고침 → 다시 준비 → ready → 추론)은 따로 한다.

const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 시험 스택에 등록된 모델의 첫 판 번호를 준다`)
  return v
}
const VERSION = Number(need("E2E_REG_VERSION"))
const verdict = (done: boolean) => ({
  ai_model_version_id: VERSION,
  prepare: { job_id: done ? 9 : 8, status: "succeeded", error: null, provenance: "real", job_provenance: "real" },
  readiness: done
    ? { state: "ready", missing: null, conflicts: null }
    : {
        state: "risk",
        missing: null,
        conflicts: {
          output_target: { target: "Torque", source: "aas", answer_keys: ["label"] },
          // AAS 이름 하나(prob_P)는 맞는다 — 하나도 안 맞으면 「다른 모델」 이라 칸이 잠긴다(0243)
          output_names: { declared: ["Torque", "prob_P"], answer_keys: ["label", "prob_P"], absent: ["Torque"] },
          ai_framework: { aas: "torch", file: "sklearn", chosen: "file" },
        },
      },
  serving: { state: "asleep", desired_state: "asleep", changed_at: null },
})

test("어긋남 → 고침 → 저장 몸통 → 다시 준비 요청 → 진행 표시 → 어긋남 자리가 사라진다", async ({ page }) => {
  let done = false
  const saved: unknown[] = []
  let prepared = 0
  await page.route(`**/api/de/model-versions/${VERSION}`, (route) => route.fulfill({ json: verdict(done) }))
  await page.route(`**/api/model-registrations/${VERSION}/overrides`, async (route) => {
    saved.push(route.request().postDataJSON())
    await route.fulfill({ json: { ai_model_version_id: VERSION, fields: ["output_target", "outputs"], status: "written" } })
  })
  await page.route(`**/api/model-registrations/${VERSION}/prepare`, async (route) => {
    prepared += 1
    done = true
    await route.fulfill({ status: 202, json: { job_id: 9, status: "queued" } })
  })

  await page.goto(`/models/reg-${VERSION}`)
  const panel = page.getByTestId("engine-conflict-panel")
  await expect(panel).toBeVisible({ timeout: 20_000 })
  await expect(panel.getByTestId("conflict-count")).toContainText("어긋난 칸 3개")

  // 고칠 수 있는 칸은 셋(출력 대상 · 출력 이름 · 도구) — AAS 값이 왼쪽에 · 후보는 출처와 함께, 엔진이 본 값이 미리 골라져 있다
  await expect(panel.getByTestId("conflict-aas-output_target")).toHaveText("Torque")
  await expect(panel.getByTestId("conflict-candidate-output_target-0")).toContainText("label")
  await expect(panel.getByTestId("conflict-candidate-output_target-0")).toContainText("모델이 낸 답에서")
  await expect(panel.getByTestId("conflict-candidate-output_target-0")).toHaveAttribute("aria-pressed", "true")
  await expect(panel.getByTestId("conflict-input-output_target")).toHaveCount(0) // 직접 입력은 고를 때만 열린다
  await panel.getByTestId("conflict-direct-output_target").click()
  await expect(panel.getByTestId("conflict-input-output_target")).toHaveValue("label")
  await panel.getByTestId("conflict-direct-outputs").click()
  await expect(panel.getByTestId("conflict-input-outputs-name-0")).toHaveValue("label")
  await expect(panel.getByTestId("conflict-input-outputs-name-1")).toHaveValue("prob_P")
  // 도구(ai_framework)도 고칠 수 있는 칸이다 — AAS 는 torch, 엔진이 본 파일은 sklearn 이라 sklearn 칩이 미리 눌려 있다
  await expect(panel.getByTestId("conflict-row-ai_framework")).toBeVisible()
  await expect(panel.getByTestId("conflict-aas-ai_framework")).toHaveText("torch")
  await expect(panel.getByTestId("conflict-candidate-ai_framework-0")).toContainText("모델 파일에서")
  await panel.getByTestId("conflict-direct-ai_framework").click()
  await expect(panel.getByTestId("conflict-input-ai_framework-sklearn")).toHaveAttribute("aria-pressed", "true")
  await expect(panel.getByTestId("conflict-input-ai_framework-pytorch")).toHaveAttribute("aria-pressed", "false")
  // 고칠 수 없는 어긋남이 이 판정에는 없다 — 접힌 자리도 없다
  await expect(panel.getByTestId("conflict-locked")).toHaveCount(0)

  // 출력 이름 하나에 뜻을 적고 저장하면서 다시 준비 — 손은 「고침 · 저장 한 번」
  await panel.getByLabel("뜻 1").fill("예측 클래스")
  await panel.getByTestId("conflict-save").click()
  await expect(panel.getByTestId("conflict-progress")).toBeVisible()
  await expect.poll(() => saved.length).toBe(1)
  expect(saved[0]).toEqual({
    fields: {
      output_target: "label",
      outputs: [
        { name: "label", meaning: "예측 클래스" },
        { name: "prob_P" },
      ],
      ai_framework: "sklearn", // 미리 채운 칸도 함께 저장된다
    },
  })
  await expect.poll(() => prepared).toBe(1)
  // 다시 준비가 끝나면(판정이 어긋남 없음으로 바뀜) 어긋남 자리가 사라진다 — 고친 칸 줄은 서버가 새로 읽은 값이 있을 때 남는다(실제 확인에서 봄)
  await expect(panel.getByTestId("conflict-count")).toHaveCount(0, { timeout: 30_000 })
})

// 3100 에서 실제로 난 판정(12-07 · .pkl 을 .cbm AAS 에 올림)의 어긋남 그대로
const OTHER_MODEL = {
  output_names: { absent: ["target_value"], declared: ["target_value"], answer_keys: ["machine_failure"], undescribed: ["machine_failure"] },
  output_target: { source: "annotation", target: "target_value", answer_keys: ["machine_failure"] },
  file_extension: { aas: ".cbm", file: ".pkl", chosen: "file" },
}

test("다른 모델: 까닭 한 줄과 다시 등록 단추만 — 고치는 칸 · 저장 단추가 없다", async ({ page }) => {
  await page.route(`**/api/de/model-versions/${VERSION}`, (route) =>
    route.fulfill({ json: { ...verdict(false), readiness: { state: "risk", missing: null, conflicts: OTHER_MODEL } } }),
  )
  await page.goto(`/models/reg-${VERSION}`)
  const panel = page.getByTestId("engine-conflict-panel")
  const banner = panel.getByTestId("conflict-other-model")
  await expect(banner).toContainText("이 파일은 이 AAS 의 모델이 아닌 것 같습니다", { timeout: 20_000 })
  await expect(banner).toContainText("AAS 의 파일 형식은 .cbm 인데 올린 모델 파일은 .pkl 입니다.")
  await expect(banner).toContainText("AAS 의 출력 이름(target_value)이 모델이 낸 키(machine_failure)에 하나도 없습니다.")
  await expect(panel.getByTestId("conflict-reregister")).toHaveAttribute("href", "/register")
  await expect(panel.getByTestId("conflict-save")).toHaveCount(0)
  await expect(panel.locator('[data-testid^="conflict-candidate-"], [data-testid^="conflict-input-"], [data-testid^="conflict-direct-"]')).toHaveCount(0)
})
