// 0167: 모델 주소 reg-N 의 N 은 어디서나 모델 버전 번호. 모델로 가는 주소는 model-links 한 곳에서 만든다.
// 못 보는 것: 화면에 실제로 어떻게 보이는지(끝 시험 e2e/model-version-address.spec.ts 가 본다).
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { expect, test } from "vitest"

import { deployHref as nextActionsDeployHref, TRAIN_HREF, trainLinkFor } from "@/components/registry/next-actions"
import { hrefOf as trackerHref } from "@/components/jobs/use-inference-tracker"
import { hrefOfEngineJob } from "@/lib/jobs/engine-jobs"
import { inferenceScreenHref } from "@/lib/jobs/request-activity"
import { servingHref } from "@/lib/jobs/serving-watch"
import { deployHref as trainDeployHref } from "@/lib/training/register-view"

import { modelAtVersion, toModel } from "./catalog-adapter"
import { modelItem } from "./catalog-fixtures"
import { catalogModelVersion } from "./catalog-ids"
import { deployEntryHref, deployHref, modelEntryHref, modelHref, representativeVersionId, trainHref } from "./model-links"
import type { CatalogModelDetail } from "./catalog-types"
import { toModelLines } from "./registration-rows"
import type { RegistrationRow } from "./registrations"

// 모델 11 · 버전 둘: 첫 버전 2, 둘째 버전 22(최신). 판 목록은 최신이 앞이다(등록 서비스 순서).
const twoVersions = (): CatalogModelDetail => ({
  ...modelItem({ ai_model_id: 11, first_version_id: 2, version_count: 2, name: "버전 둘 모델", latest_version: { ai_model_version_id: 22, version: "train-9", created_at: null } }),
  environment: null,
  overrides: {},
  versions: [
    { ai_model_version_id: 22, version: "train-9", created_at: "2026-11-26T02:00:00+00:00", metrics: {}, framework: null, algorithm: null },
    { ai_model_version_id: 2, version: "1.0", created_at: "2026-11-26T01:00:00+00:00", metrics: {}, framework: null, algorithm: null },
  ],
  pairs: [],
})

test("주소 함수: 버전 번호 → reg-N 상세 · 작업대, 줄 번호(견본 낱말 포함) → 같은 꼴", () => {
  expect([modelHref(22), deployHref(22)]).toEqual(["/models/reg-22", "/models/reg-22/deploy"])
  expect([modelEntryHref("reg-22"), deployEntryHref("reg-22")]).toEqual(["/models/reg-22", "/models/reg-22/deploy"])
  expect([modelEntryHref("predictive-maintenance"), deployEntryHref("predictive-maintenance")]).toEqual([
    "/models/predictive-maintenance", "/models/predictive-maintenance/deploy",
  ])
  // 주소 → 번호는 catalog-ids 가 푼다: 만든 주소의 N 이 그대로 돌아온다
  expect(catalogModelVersion(modelHref(22).replace("/models/", ""))).toBe(22)
})

// 0168: 학습 시작 주소도 같은 번호 — 「이 모델로 학습」 단추가 그 주소를 쓰고, 주소 문자열은 model-links.ts 한 곳에서만 만든다.
test("학습 시작 주소: 버전 번호 → ?model=reg-N, 단추의 주소와 같은 함수", () => {
  expect(trainHref(22)).toBe("/training/start?model=reg-22")
  expect(trainLinkFor("reg-22")).toBe(trainHref(22))
  expect(trainLinkFor("predictive-maintenance")).toBe(TRAIN_HREF) // 견본 줄은 인자 없이
})

test("학습 시작 주소의 model 인자 꼴은 model-links.ts 한 곳에만 있다", () => {
  const root = process.cwd()
  const found: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) {
        if (["node_modules", ".next", "e2e", "test-results"].includes(name)) continue
        walk(full)
        continue
      }
      if (!/\.(ts|tsx)$/.test(name) || /\.(test|spec)\.tsx?$/.test(name)) continue
      const rel = relative(root, full).split(sep).join("/")
      if (rel === "lib/registry/model-links.ts" || !/^(app|components|lib|hooks)\//.test(rel)) continue
      if (/training\/start\?model=/.test(readFileSync(full, "utf8"))) found.push(rel)
    }
  }
  walk(root)
  expect(found).toEqual([])
})

test("상세: 둘째 버전 주소는 같은 모델 · 둘째 버전, 첫 버전 주소(옛 주소)는 같은 모델 · 첫 버전", () => {
  const d = twoVersions()
  const second = modelAtVersion(d, 22)
  const first = modelAtVersion(d, 2)
  expect([second.model.name, first.model.name]).toEqual(["버전 둘 모델", "버전 둘 모델"]) // 같은 모델
  expect([second.model.id, first.model.id]).toEqual(["reg-22", "reg-2"]) // 줄 번호 = 주소의 N
  expect([second.model.tree?.id, first.model.tree?.id]).toEqual(["reg-22", "reg-2"])
  expect(second.selected).toEqual({ versionId: 22, label: "train-9" })
  expect(first.selected).toEqual({ versionId: 2, label: "1.0" })
  // 두 주소 모두 같은 판 목록(버전 고르기 칸의 선택지)을 싣는다
  expect(second.model.versions).toEqual(first.model.versions)
  expect(second.model.versions.map((v) => v.version)).toEqual(["train-9", "1.0"])
  // 판 목록에 없는 번호는 모델은 그대로 보이고 고른 이름만 모른다
  expect(modelAtVersion(d, 99).selected).toEqual({ versionId: 99, label: null })
})

test("목록의 모델 한 줄은 대표 버전(첫 버전)을 가리키고 그 주소로 상세 · 작업대가 열린다", () => {
  const d = twoVersions()
  expect(representativeVersionId(d)).toBe(2)
  expect(toModel(d).id).toBe("reg-2")
  expect(modelEntryHref(toModel(d).id)).toBe(modelHref(representativeVersionId(d)))
  expect([d].map(toModel)[0].id).toBe("reg-2") // .map(toModel) 로 써도 줄 번호가 어긋나지 않는다
})

test("주소를 만드는 모든 길이 같은 함수의 결과다: 등록 목록 · 종 · 학습 결과 · 추론 단추 · 서빙 알림 · 추적 · 업로드 완료", () => {
  const row = { ai_model_version_id: 22, ai_model_id: 11, name: "m", task_type: null, created_at: "", aas_composition_id: 3, aas_identifier: null, aas_version_label: null,
    dataset: { ai_dataset_id: 5, name: "d", product_aas_identifier: null, undecided: false, current_aid_version_id: null, current_version: "1" } } as RegistrationRow
  expect(toModelLines([row])[0].deployHref).toBe(deployHref(22))
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: 22 })).toBe(`${deployHref(22)}?job=12`)
  expect(trainDeployHref(22)).toBe(deployHref(22))
  expect(nextActionsDeployHref("reg-22")).toBe(deployHref(22))
  expect(servingHref("reg-22")).toBe(deployHref(22))
  expect(inferenceScreenHref("reg-22")).toBe(deployHref(22))
  expect(trackerHref({ modelId: "reg-22", jobId: 12 })).toBe(`${deployHref(22)}?job=12`)
})

// 새 곳이 주소를 손으로 짓지 못하게 한다: 화면 소스에 `/models/${…}` · `/models/reg-` 꼴 주소가 model-links.ts 밖에 없어야 한다.
// (견본 자료의 저장 경로 문자열 `storagePath: "/models/…"` 는 주소가 아니라 파일 경로라 registry-data 는 뺀다.)
test("주소 꼴 문자열은 model-links.ts 한 곳에만 있다", () => {
  const root = process.cwd()
  const found: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) {
        if (["node_modules", ".next", "e2e", "test-results"].includes(name)) continue
        walk(full)
        continue
      }
      if (!/\.(ts|tsx)$/.test(name) || /\.(test|spec)\.tsx?$/.test(name)) continue
      const rel = relative(root, full).split(sep).join("/")
      if (rel === "lib/registry/model-links.ts" || rel === "lib/registry-data.ts") continue
      if (!/^(app|components|lib|hooks)\//.test(rel)) continue
      const text = readFileSync(full, "utf8")
      if (/[`"']\/models\/(\$\{|reg-)/.test(text)) found.push(rel)
    }
  }
  walk(root)
  expect(found).toEqual([])
})
