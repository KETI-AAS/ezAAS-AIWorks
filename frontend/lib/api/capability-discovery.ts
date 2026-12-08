/**
 * RegistryEngine(services/capability-discovery) 등록 화면이 쓰는 도우미. 브라우저에서도 불린다.
 *
 * 연결 여부는 서버가 정한다(lib/config.ts 의 isRegistryEngineLive) — 등록 화면은 서버 페이지에서 live 값을 받는다.
 * 브라우저는 같은 출처의 /api 중계(app/api/hub-instances · app/api/model-registrations)만 부르고,
 * 중계가 서버에서 REGISTRY_ENGINE_URL 로 넘긴다(lib/registry/relay.ts).
 *
 * 실제 호출은 connect-de 에서 가져온 lib/register/client.ts · hub-client.ts 를 그대로 쓴다.
 */
import { exactSubmodelKind, inferenceFieldsGap, inferencePrefill } from "@/lib/aas/ai-submodel"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { formFromPrefill, toInferenceBody, type InferenceFieldsBody } from "@/lib/register/inference-fields"

/** 등록한 모델의 「추론하기」를 막아 둘 때 보이는 까닭. 추론 화면(배포 엔진)을 연결하면 지운다. */
export const DEPLOY_NOT_CONNECTED = "등록한 모델의 추론 화면은 아직 연결 전입니다."

/**
 * 추론에 필요한 칸(입력 종류 · 맞히는 열 · 출력 이름 · 문제 종류)을 AAS 에서 채운다.
 * 공통 front 등록 화면에는 이 칸이 없으므로 AAS 값만 쓴다. 다 채워지지 않으면 등록하지 않고 까닭을 돌려준다.
 */
export function inferenceFromAas(
  env: AasEnvironment,
): { ok: true; body: InferenceFieldsBody } | { ok: false; reason: string } {
  const submodels = env.submodels ?? []
  const datasetSm = submodels.find((s) => exactSubmodelKind(s) === "dataset")
  const modelSm = submodels.find((s) => exactSubmodelKind(s) === "model")
  const prefill = inferencePrefill(modelSm, datasetSm)
  const form = formFromPrefill(prefill)
  const gap = inferenceFieldsGap({
    modality: form.modality,
    outputTarget: form.outputTarget,
    outputNames: prefill.outputNames.value,
    problem: form.problem,
    classValues: [],
  })
  if (gap || prefill.problem.value === "classification") {
    return {
      ok: false,
      reason:
        gap ??
        "분류 모델은 분류 값이 필요한데 AAS 에 없습니다 — 지금 등록 화면은 AAS 값만 씁니다.",
    }
  }
  return { ok: true, body: toInferenceBody(form, prefill) }
}
