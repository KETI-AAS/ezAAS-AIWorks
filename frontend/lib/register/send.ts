// 등록 보내기 — 화면 부품이 아는 것은 RegisterPort 하나이고, 견본 길과 실제 길이 같은 꼴로 이 파일에서 갈린다. React 없음 · 브라우저에서 부른다.
// 실제 길: 묶음 짓기(필요하면 실행 코드 본 받기) → 데이터셋 파일 올리기 → 지문을 실어 등록 → 데이터셋 카드. 같은 출처의 /api 중계만 부른다(파일은 서버 함수를 지나지 않는다).
// 오류는 서비스가 준 코드 그대로 돌려준다. 지어낸 성공 없음: 준비 판정은 등록 직후라 모르므로 null 이고, 카드가 저장되지 않았으면 그렇게 적는다.
import type { SourceKind } from "@/lib/data-source/fields"
import type { RegisterAsk, RegisterPort, RegisterSend, RegistrationView, RegResult } from "@/lib/data-source/contract"
import { fetchEntry } from "@/lib/register/bundle/assemble"
import { post, saveDatasetCard, type Registered } from "@/lib/register/client"
import { checkDraft } from "@/lib/register/draft"
import { registerMaterials, withDatasetSha, type RegisterValues } from "@/lib/register/request"
import { uploadThenRegister } from "@/lib/register/upload-then-register"

type ServerRegister = (ask: RegisterAsk) => Promise<RegResult<RegistrationView>>

const fail = (code: string, message: string): RegResult<never> => ({ ok: false, error: { status: 0, code, message } })

/** 등록 답 + 카드 저장 결과 → 결과 화면이 읽는 한 건. 서비스가 등록 답에 실은 superseded · training_dataset 은 있으면 그대로 옮긴다. */
function viewOf(data: Registered, values: RegisterValues, card: RegResult<unknown>): RegistrationView {
  const raw = data as unknown as Record<string, unknown>
  return {
    registered: data,
    modelName: values.header.modelName.trim(),
    readiness: null,
    visibility: card.ok ? values.datasetCard.visibility : null,
    supersedes: typeof raw.superseded === "number" ? raw.superseded : null,
    supersededBy: null,
    trainingDataset: raw.training_dataset ?? null,
    note: card.ok ? null : "등록은 끝났어요. 다만 데이터셋 소개(개요 · 키워드 · 공개 범위)는 아직 저장되지 않았어요.",
  }
}

/** 실제 길. 묶음을 먼저 짓는다 — 실행 코드 본을 못 받았을 때 데이터셋 파일만 올라가 남지 않게. */
export async function realSend({ values, source }: RegisterSend): Promise<RegResult<RegistrationView>> {
  const { picked, draft, facts, reads } = source
  const check = checkDraft(draft, picked.environment, facts, reads)
  let entry = ""
  if (check.materials && !check.passThrough && !check.materials.own) {
    const got = await fetchEntry()
    if (!got.ok) return got
    entry = got.text
  }

  let built: Awaited<ReturnType<typeof registerMaterials>>
  try {
    built = await registerMaterials({ picked, draft, facts, reads, entry })
  } catch {
    return fail("registration.bundle_build_failed", "묶음을 만들지 못했습니다.")
  }
  if (!built.ok) return fail("registration.file_missing", built.missing.message)

  const { bundle, headers, dataset, datasetCard } = built.materials
  const registered = await uploadThenRegister(dataset?.file ?? null, (sha256) =>
    post<Registered>("/api/model-registrations", bundle, sha256 ? withDatasetSha(headers, sha256) : headers),
  )
  if (!registered.ok) return registered

  const card = await saveDatasetCard(registered.data.ai_model_version_id, datasetCard)
  return { ok: true, data: viewOf(registered.data, values, card) }
}

/** 견본 길. 서버 함수에는 선을 건널 수 있는 값(values · 파일 이름과 크기)만 준다 — 파일 바이트와 초안은 넘기지 않는다. */
export const samplePort =
  (server: ServerRegister): RegisterPort =>
  ({ values, datasetFile }) =>
    server({ values, datasetFile })

/** 출처에 맞는 포트 하나. 어느 출처인지는 서버가 정해 내려 준다(components 는 환경값을 읽지 않는다). */
export const registerPort = (kind: SourceKind, server: ServerRegister): RegisterPort => (kind === "real" ? realSend : samplePort(server))
