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
          output_names: { declared: ["Torque"], answer_keys: ["label", "prob_P"], absent: ["Torque"] },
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

  // 고칠 수 있는 칸은 셋(출력 대상 · 출력 이름 · 도구) — AAS 값이 왼쪽에 · 입력은 엔진이 본 값으로 미리 채워져 있다
  await expect(panel.getByTestId("conflict-aas-output_target")).toHaveText("Torque")
  await expect(panel.getByTestId("conflict-input-output_target")).toHaveValue("label")
  await expect(panel.getByTestId("conflict-input-outputs-name-0")).toHaveValue("label")
  await expect(panel.getByTestId("conflict-input-outputs-name-1")).toHaveValue("prob_P")
  // 도구(ai_framework)도 고칠 수 있는 칸이다 — AAS 는 torch, 엔진이 본 파일은 sklearn 이라 sklearn 칩이 미리 눌려 있다
  await expect(panel.getByTestId("conflict-row-ai_framework")).toBeVisible()
  await expect(panel.getByTestId("conflict-aas-ai_framework")).toHaveText("torch")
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
