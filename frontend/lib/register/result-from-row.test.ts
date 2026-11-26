import { expect, test } from "vitest"

import { PREPARE_NOT_STARTED, registeredFromRow } from "@/lib/register/result-from-row"
import type { RegistrationRow } from "@/lib/registry/registrations"

const row: RegistrationRow = {
  ai_model_version_id: 22,
  ai_model_id: 11,
  name: "모터 모델",
  task_type: "Classification",
  created_at: "2026-11-26T01:00:00Z",
  aas_composition_id: 33,
  aas_identifier: "urn:e2e:aas",
  aas_version_label: "1.0",
  dataset: { ai_dataset_id: 5, name: "모터 데이터", product_aas_identifier: null, undecided: false, current_aid_version_id: 8, current_version: "2.0" },
}

test("등록 행 + 엔진의 올리기 검사 잡 → 결과 화면이 쓰는 꼴: 번호는 행에서, 검사 잡은 엔진에서, 행에 없는 값은 지어내지 않는다", () => {
  const r = registeredFromRow(row, { prepare: { job_id: 7, status: "running", error: null } })
  expect(r).toMatchObject({ ai_model_id: 11, ai_model_version_id: 22, aas_composition_id: 33 })
  expect(r.prepare).toEqual({ job_id: 7, status: "running" })
  expect(r.prepare_error).toBeNull()
  expect(r.dataset).toMatchObject({ ai_dataset_id: 5, aid_version_id: 8, name: "모터 데이터", version: "2.0", reused: false })
  expect(r.aasx_source).toBeUndefined() // 등록 요청 응답에만 있던 값
  expect(r.hub_attachments).toBeUndefined()
})

test("엔진이 이 판의 올리기 검사를 모르면 「시작 안 됨」 으로 보이고, 엔진을 못 읽으면(null) 검사 칸을 지어내지 않는다", () => {
  expect(registeredFromRow(row, { prepare: null }).prepare_error).toEqual(PREPARE_NOT_STARTED)
  const unknown = registeredFromRow(row, null)
  expect(unknown.prepare).toBeNull()
  expect(unknown.prepare_error).toBeNull()
})

test("데이터셋 버전이 아직 정해지지 않은 행은 번호 0 · 빈 글로 넘기고 화면이 「미정」 으로 보인다", () => {
  const r = registeredFromRow({ ...row, dataset: { ...row.dataset, current_aid_version_id: null, current_version: null, undecided: true } }, null)
  expect(r.dataset.aid_version_id).toBe(0)
  expect(r.dataset.version).toBe("")
})
