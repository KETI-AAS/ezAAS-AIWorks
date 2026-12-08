// 등록 결과 화면을 주소(/register/result/<판 번호>)로 다시 붙을 때의 입력. 순수 모듈.
// 등록 서비스의 GET /model-registrations/{판} 한 행 + 엔진 GET /model-versions/{판} 의 올리기 검사 잡(prepare)으로
// 등록 직후 화면이 쓰는 꼴(Registered)을 다시 만든다 — 같은 부품(RegistrationResult)이 그대로 그린다. 새 표 · 새 저장은 없다.
// AASX 출처 · 못 담은 첨부는 등록 때 서비스가 행에 남긴 값을 읽는다(카드 0161 — 옛 행은 값이 없어 그 줄이 안 그려진다).
// 행에 없는 것(등록 요청 응답에만 있던 값)은 지어내지 않고 비운다: 데이터셋이 이미 있던 것인지 · 읽기 알림 · 메모.
import type { PrepareInfo } from "@/lib/de/client"
import type { Registered } from "@/lib/register/client"
import type { RegistrationRow } from "@/lib/registry/registrations"

/** 엔진에서 올리기 검사 잡을 읽은 결과: 잡 정보(없을 수도 있다) 또는 읽지 못함(null). */
export type PrepareLookup = { prepare: PrepareInfo | null } | null

// 엔진이 이 판의 올리기 검사를 모른다(prepare 가 null)면 시작이 안 받아졌던 것으로 보고 「다시 시작」 을 보인다.
export const PREPARE_NOT_STARTED = { code: "prepare.not_started", status: null } as const

export function registeredFromRow(row: RegistrationRow, lookup: PrepareLookup): Registered {
  const prepare = lookup?.prepare ?? null
  return {
    ai_model_id: row.ai_model_id,
    ai_model_version_id: row.ai_model_version_id,
    aas_composition_id: row.aas_composition_id,
    aas_instance_id: 0, // 행에 없고 결과 화면도 쓰지 않는다
    prepare: prepare ? { job_id: prepare.job_id, status: prepare.status } : null,
    prepare_error: lookup !== null && prepare === null ? { ...PREPARE_NOT_STARTED } : null,
    skipped: [],
    ...(row.aasx_source ? { aasx_source: row.aasx_source } : {}),
    ...(row.aasx_sha256 ? { aasx_sha256: row.aasx_sha256 } : {}),
    ...(row.hub_attachments ? { hub_attachments: row.hub_attachments } : {}),
    ...(row.hub_attachment_names ? { hub_attachment_names: row.hub_attachment_names } : {}),
    ...(row.training_dataset !== undefined ? { training_dataset: row.training_dataset } : {}),
    from_row: true,
    dataset: {
      ai_dataset_id: row.dataset.ai_dataset_id,
      aid_version_id: row.dataset.current_aid_version_id ?? 0,
      name: row.dataset.name,
      version: row.dataset.current_version ?? "",
      reused: false,
      notes: [],
    },
  }
}
