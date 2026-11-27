import { expect, test } from "vitest"

import { toDatasetLines, toModelLines, toPairLines } from "./registration-rows"
import type { RegistrationRow } from "./registrations"

const mk = (id: number, dsId: number, undecided: boolean): RegistrationRow => ({
  ai_model_version_id: id,
  ai_model_id: id,
  name: `m${id}`,
  task_type: null,
  created_at: "2026-11-09T00:00:00Z",
  aas_composition_id: id + 100,
  aas_identifier: null,
  aas_version_label: null,
  dataset: { ai_dataset_id: dsId, name: `d${dsId}`, product_aas_identifier: null, undecided, current_aid_version_id: null, current_version: undecided ? null : "v1" },
})

test("행 둘(하나 미정, 같은 데이터셋)이 세 목록으로 나뉘고 데이터셋은 하나로 모인다", () => {
  const rows = [mk(2, 7, true), mk(1, 7, false)]
  const models = toModelLines(rows)
  expect(models.map((m) => m.deployHref)).toEqual(["/models/reg-2/deploy", "/models/reg-1/deploy"])
  expect(models.map((m) => m.datasetUndecided)).toEqual([true, false])
  expect(toPairLines(rows)).toEqual([
    { pairNo: 102, modelName: "m2", datasetName: "d7", datasetUndecided: true },
    { pairNo: 101, modelName: "m1", datasetName: "d7", datasetUndecided: false },
  ])
  const ds = toDatasetLines(rows)
  expect(ds).toHaveLength(1)
  expect(ds[0]).toMatchObject({ datasetId: 7, usedByVersions: 2 })
})

test("데이터셋 이름이 「Null」 이면 세 목록 모두 「이름 없음(AAS 값 Null)」 으로 보이고 번호는 그대로다", () => {
  const rows = [{ ...mk(1, 7, false), dataset: { ...mk(1, 7, false).dataset, name: "Null" } }]
  expect(toModelLines(rows)[0].datasetName).toBe("이름 없음(AAS 값 Null)")
  expect(toPairLines(rows)[0].datasetName).toBe("이름 없음(AAS 값 Null)")
  expect(toDatasetLines(rows)[0]).toMatchObject({ datasetId: 7, name: "이름 없음(AAS 값 Null)" })
})
