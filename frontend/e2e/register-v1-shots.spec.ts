import { writeFileSync } from "node:fs"

import { expect, test, type Page, type Route } from "@playwright/test"

import { expectOpen, fillSteps, reopen } from "./helpers/register-step2"

// 카드 0188: 등록 세 단계 v1 모양 — 1440 · 390 폭에서 세 단계 · 접기 닫힘/열림을 찍고, 줄이 내려간 단추 · 칸 이름 · 제목이 0 인지 센다.
// 모두 (가짜 응답)이다: 허브 목록 · 구조 · 엔진 쪽 읽기를 page.route 가 흉내 낸다(register-look.spec.ts 와 같은 가짜). 사람 스택 포트에 닿지 않는다:
//   pnpm build && E2E_BASE_URL=http://127.0.0.1:3157 E2E_SERVE=start E2E_SHOT_DIR=<증거 폴더> pnpm exec playwright test e2e/register-v1-shots.spec.ts
// 못 보는 것: 진짜 Hub 자료의 긴 값(가짜 구조는 짧다) · 서비스 · 엔진 판정.
const SHOTS = process.env.E2E_SHOT_DIR?.trim() || "test-results"

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const HUB_ITEM = {
  aas_identifier: "urn:e2e:hub:aas",
  aas_id_short: "HubAAS",
  asset_id: "urn:e2e:hub:asset",
  platform: "e2e hub",
  updated_at: "2026-11-13T05:10:23+00:00",
  submodel_count: 2,
  deleted: false,
}
const HUB_LIST = {
  items: [{ ...HUB_ITEM, instance_key: 501, name: "시험 설비 회귀 모델", contains: ["AID", "AIMN"], status: "success" }],
  total: 1,
  total_not_deleted: 1,
  limit: 20,
  offset: 0,
  sync: { as_of: "2026-11-13T05:40:17+00:00", stalled: false, consecutive_failures: 0, last_attempt_at: "2026-11-13T05:40:17+00:00", last_error: null, newest_hub_updated_at: "2026-11-13T05:10:23+00:00" },
}
const STRUCTURE = {
  assetAdministrationShells: [
    {
      modelType: "AssetAdministrationShell",
      id: "urn:e2e:aas:1",
      idShort: "StructShell",
      assetInformation: { assetKind: "Instance" },
      submodels: [
        { type: "ModelReference", keys: [{ type: "Submodel", value: "urn:e2e:sm:ds" }] },
        { type: "ModelReference", keys: [{ type: "Submodel", value: "urn:e2e:sm:model" }] },
      ],
    },
  ],
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDataset", submodelElements: [prop("DatasetName", "e2e-shot-set"), prop("Version", "5.0")] },
    {
      modelType: "Submodel",
      id: "urn:e2e:sm:model",
      idShort: "AIModelNameplate",
      submodelElements: [prop("Version", "9.9"), prop("Framework", "catboost"), prop("Requirements", "catboost==1.2.5\nnumpy==1.26.4")],
    },
  ],
  conceptDescriptions: [],
}

async function useFakes(page: Page) {
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, { items: [], next_before: null }))
  await page.route(/\/api\/hub-instances(\?.*)?$/, (r) => json(r, 200, HUB_LIST))
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (r) => json(r, 200, { instance_key: 501, deleted: false, environment: STRUCTURE }))
}

/**
 * 글 조각 하나가 줄을 넘겨 접힌(내려간) 단추 · 칸 이름 · 제목, 그리고 옆으로 넘쳐 잘린 것. 보이는 것만 센다.
 * 단계 띠(「1단계」 위 · 이름 아래)나 카드 단추(이름 · 상태 두 줄)처럼 일부러 쌓은 조각은 조각마다 한 줄이라 세지 않는다.
 * 접기 머리(summary)는 제목만 보고, 곁의 회색 뜻 줄은 좁은 폭에서 아래로 접혀도 된다.
 */
async function wrapped(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    const nodes = document.querySelectorAll<HTMLElement>("main button, main label, main summary, main h2, main h3, main [role=combobox]")
    for (const el of Array.from(nodes)) {
      const box = el.getBoundingClientRect()
      if (box.width === 0 || box.height === 0 || !el.textContent?.trim()) continue
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (!t.textContent?.trim()) continue
        if (t.parentElement?.closest(".text-muted-foreground")) continue // 회색 뜻 줄은 좁으면 아래로 접혀도 된다(제목 · 이름만 본다)
        const range = document.createRange()
        range.selectNodeContents(t)
        const tops = Array.from(range.getClientRects())
          .filter((r) => r.width > 1)
          .map((r) => Math.round(r.top))
          .sort((a, b) => a - b)
        const lines = tops.filter((top, i) => i === 0 || top - tops[i - 1] > 6).length
        if (lines > 1) out.push(`${el.tagName.toLowerCase()} 글이 내려감: ${t.textContent.trim().slice(0, 40)}`)
      }
      const style = getComputedStyle(el)
      if (el.scrollWidth > el.clientWidth + 1 && style.overflowX !== "visible") out.push(`${el.tagName.toLowerCase()} 넘쳐 잘림: ${el.textContent.trim().slice(0, 40)}`)
    }
    return out
  })
}

async function toStep2(page: Page) {
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
}

for (const width of [1440, 390]) {
  test(`(가짜 응답) ${width} 폭: 세 단계 · 접기 닫힘/열림 캡처, 내려간 단추 · 칸 이름 0`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await useFakes(page)
    const found: string[] = []
    const english = new Map<string, Set<string>>() // 그려진 화면 글(main)의 영어 낱말 → 본 단계들. 고유명사만 남았는지 사람이 읽는다
    const shot = async (name: string) => {
      await page.screenshot({ path: `${SHOTS}/0188-${width}-${name}.png`, fullPage: true })
      found.push(...(await wrapped(page)).map((w) => `${name} · ${w}`))
      const text = await page.locator("main").innerText()
      for (const word of text.match(/[A-Za-z][A-Za-z0-9._-]*/g) ?? []) english.set(word, (english.get(word) ?? new Set<string>()).add(name))
    }

    // 1단계: 단계 띠는 한글 「1단계」
    await toStep2(page)
    await expect(page.getByText("1단계", { exact: true })).toBeVisible()
    await expect(page.getByText(/Step \d/)).toHaveCount(0)
    await shot("1단계")

    // 2단계 데이터셋: AAS 자세한 정보는 닫혀 있다
    await page.getByRole("button", { name: "다음", exact: true }).click()
    await expect(page.getByRole("heading", { name: "정보 입력 — 모델을 돌릴 계약서를 만듭니다" })).toBeVisible()
    await expectOpen(page, "A1")
    await shot("2단계-AAS-접힘")

    // 두 칸을 다 채우고 3단계로(fillSteps 는 「입력 내용 검토」 까지 누른다). 과제는 목록 첫 값(분류)이다
    await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" }, problem: "regression" })

    // 3단계: 적용 과제는 한글 값 · 등록에 쓰이는 값 글은 접혀 있다
    await expect(page.getByRole("heading", { name: "등록 내용 확인" })).toBeVisible()
    await expect(page.getByText("Classification", { exact: true })).toHaveCount(0)
    await expect(page.getByTestId("register-unused-note")).toBeHidden()
    await shot("3단계-접힘")
    await page.getByText("등록에 쓰이는 값 · 안 쓰이는 값").click()
    await expect(page.getByTestId("register-unused-note")).toBeVisible()
    await shot("3단계-열림")

    // 2단계로 돌아가: AAS 자세한 정보 · 모델 자산 유형(세부 설정) 닫힘 → 열림
    await page.getByRole("button", { name: "이전", exact: true }).click()
    await reopen(page, "A1")
    const more = page.getByTestId("aas-more-model")
    await expect(more).not.toHaveAttribute("open", /.*/)
    await expect(page.getByText("프레임워크 (Framework)", { exact: true })).toBeVisible()
    await shot("2단계-AAS-접힘-다시")
    await more.locator(":scope > summary").click()
    await shot("2단계-AAS-열림")
    await page.getByTestId("step2-next").click()
    for (const id of ["A2", "A3", "A4"] as const) {
      await expectOpen(page, id)
      await page.getByTestId("step2-next").click()
    }
    await expectOpen(page, "M1")
    const advanced = page.getByTestId("asset-type-details")
    await expect(advanced).not.toHaveAttribute("open", /.*/)
    await shot("2단계-모델-접힘")
    await advanced.locator(":scope > summary").click()
    await expect(advanced).toHaveAttribute("open", /.*/)
    await shot("2단계-모델-열림")

    const words = [...english].sort(([x], [y]) => x.localeCompare(y)).map(([w, at]) => `${w}\t${[...at].join(", ")}`)
    writeFileSync(`${SHOTS}/0188-${width}-영어-낱말.txt`, words.join("\n") + "\n", "utf-8")
    // 사람이 확인한 시안(0224)의 2 단계 제목은 길어 390 폭에서 두 줄로 접힌다 — 이 한 줄만 예외로 두고(합침 요청에 보고) 나머지 접힘은 0 이어야 한다
    const unexpected = found.filter((f) => !(width === 390 && f.startsWith("2단계-") && f.includes("h2 글이 내려감: 정보 입력 — 모델을 돌릴 계약서를 만듭니다")))
    expect(unexpected, unexpected.join("\n")).toEqual([])
  })
}
