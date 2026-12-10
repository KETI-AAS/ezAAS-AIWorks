// 등록 201 뒤 데이터셋 공개 범위 저장 한 걸음(registry 0302 · a8 12-10 길 A). React 없음.
// 결과 셋: saved(저장됨) · skipped(데이터셋이 없거나 「미정」 — 409 no_dataset, 또는 보낼 값 없음 · 결과 화면에 줄을 두지 않는다)
// · failed(그 밖 실패 — 결과 화면에 실패와 다시 시도를 보인다. 성공처럼 보이면 안 된다).
import { saveDatasetVisibility, type RegResult } from "@/lib/register/client"
import type { Visibility } from "@/lib/register/visibility-word"

export const NO_DATASET = "registration.no_dataset"
export const DATASET_VISIBILITY_FAILED = "데이터셋 공개 범위를 저장하지 못했습니다"

export type DatasetVisibilitySave =
  | { state: "saved"; visibility: Visibility }
  | { state: "skipped" }
  | { state: "failed"; visibility: Visibility; message: string }

type Save = (versionId: number, visibility: Visibility) => Promise<RegResult<unknown>>

export async function saveDatasetVisibilityStep(
  versionId: number,
  visibility: Visibility | null,
  save: Save = saveDatasetVisibility,
): Promise<DatasetVisibilitySave> {
  if (!visibility) return { state: "skipped" }
  const r = await save(versionId, visibility)
  if (r.ok) return { state: "saved", visibility }
  if (r.error.code === NO_DATASET) return { state: "skipped" }
  return { state: "failed", visibility, message: r.error.message }
}
