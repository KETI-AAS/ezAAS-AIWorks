import { expect, test } from "@playwright/test"

// 엔진이 어긋남을 찾은 칸을 모델 상세에서 고치는 길(0152). 엔진 판정 · 저장 · 다시 준비는 브라우저 쪽 부름이라 응답을 흉내 낸다(가짜 판정).
// 상세 화면 자체(서버가 읽는 줄)는 진짜다 — 사람 스택 사본의 모델 55(catalog-wire.spec 와 같은 줄).
// 보는 것: 어긋난 칸만 열림(파일 쪽은 접힌 까닭) → 실제 값으로 미리 채움 → 고쳐 적기 → 「저장하고 다시 준비」 한 번에 저장 몸통 · 다시 준비 요청 → 진행 표시 → 끝나면 어긋남 자리가 사라짐.
// 못 보는 것: 서비스가 실제로 쓰는 것 · 엔진이 고친 값을 먼저 쓰는 것(deployengine 0153) — 실제 확인(어긋남 → 고침 → 다시 준비 → ready → 추론)은 따로 한다.

const VERSION = 55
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

  // 고칠 수 있는 칸은 둘 — AAS 값이 왼쪽에 · 입력은 엔진이 본 값으로 미리 채워져 있다
  await expect(panel.getByTestId("conflict-aas-output_target")).toHaveText("Torque")
  await expect(panel.getByTestId("conflict-input-output_target")).toHaveValue("label")
  await expect(panel.getByTestId("conflict-input-outputs-name-0")).toHaveValue("label")
  await expect(panel.getByTestId("conflict-input-outputs-name-1")).toHaveValue("prob_P")
  // 파일 쪽 어긋남은 열리지 않고 접힌 까닭만
  await expect(panel.getByTestId("conflict-row-ai_framework")).toHaveCount(0)
  const locked = panel.getByTestId("conflict-locked")
  await expect(locked).toContainText("고칠 수 없는 어긋남 1개")
  await expect(panel.getByTestId("conflict-locked-ai_framework")).toBeHidden() // 접혀 있다
  await locked.locator("summary").click()
  await expect(panel.getByTestId("conflict-locked-ai_framework")).toContainText("파일을 고쳐 다시 올려야 합니다")

  // 출력 이름 하나에 뜻을 적고 저장하면서 다시 준비 — 손은 「고침 · 저장 한 번」
  await panel.getByLabel("뜻 1").fill("예측 클래스")
  await panel.getByTestId("conflict-save").click()
  await expect(panel.getByTestId("conflict-progress")).toBeVisible()
  await expect.poll(() => saved.length).toBe(1)
  expect(saved[0]).toEqual({
    fields: {
      output_target: "label",
      outputs: [
        { name: "label", size: null, meaning: "예측 클래스" },
        { name: "prob_P", size: null, meaning: null },
      ],
    },
  })
  await expect.poll(() => prepared).toBe(1)
  // 다시 준비가 끝나면(판정이 어긋남 없음으로 바뀜) 어긋남 자리가 사라진다 — 고친 칸 줄은 서버가 새로 읽은 값이 있을 때 남는다(실제 확인에서 봄)
  await expect(panel.getByTestId("conflict-count")).toHaveCount(0, { timeout: 30_000 })
})
