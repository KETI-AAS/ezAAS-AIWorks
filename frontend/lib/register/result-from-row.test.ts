import { expect, test } from "vitest"

import { aasxSourceText, aasxUnmatchedReasonText } from "@/lib/register/aasx-source"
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

test("행에 남은 AASX 출처 셋(0161)을 읽어 처음 등록 화면과 같은 꼴로 넘기고, 읽기 알림은 못 받았다는 표시(from_row)를 단다", () => {
  const hub = { packed: 2, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1 } }
  const r = registeredFromRow({ ...row, aasx_source: "mirror+hub", aasx_sha256: "a".repeat(64), hub_attachments: hub }, null)
  expect(r).toMatchObject({ aasx_source: "mirror+hub", aasx_sha256: "a".repeat(64), hub_attachments: hub, from_row: true })
  expect(aasxSourceText(r.aasx_source, r.hub_attachments)).toBe("서버2 포장 · Hub 첨부 2 건 · 못 담은 1 건")
  expect(aasxUnmatchedReasonText(r.hub_attachments)).toContain("not_in_hub_aasx")
  // 옛 행(값 없음 · null)은 줄을 그릴 값이 없다 — 오류 아님
  for (const old of [row, { ...row, aasx_source: null, aasx_sha256: null, hub_attachments: null }]) {
    const o = registeredFromRow(old, null)
    expect(o.aasx_source).toBeUndefined()
    expect(o.hub_attachments).toBeUndefined()
    expect(aasxSourceText(o.aasx_source, o.hub_attachments)).toBeNull()
    expect(aasxUnmatchedReasonText(o.hub_attachments)).toBeNull()
  }
  // 올린 파일 · 서버2 사본은 첨부 셈 없이 출처 줄만
  expect(aasxSourceText(registeredFromRow({ ...row, aasx_source: "upload" }, null).aasx_source)).toBe("올린 파일")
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

test("0245: 행의 training_dataset 은 결과 화면 꼴로 그대로 넘어가고, 행에 없으면 지어내지 않는다", () => {
  const td = { state: "column_mismatch" as const, missing: ["target_value"], extra: ["LOT_ID"] }
  expect(registeredFromRow({ ...row, training_dataset: td }, null).training_dataset).toEqual(td)
  expect(registeredFromRow({ ...row, training_dataset: null }, null).training_dataset).toBeNull() // 파일을 안 올림 — 줄 없음
  expect("training_dataset" in registeredFromRow(row, null)).toBe(false) // 옛 행
})
