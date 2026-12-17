// 출처: develop 535096b frontend/lib/register/upload-then-register.ts
// 「등록」 한 번에 두 번 부른다(카드 0224 · 0221): 학습 데이터셋 파일을 먼저 올리고, 그 지문을 실어 등록 요청을 보낸다. React 없음.
// 올리기가 실패하면 등록 요청은 보내지 않는다 — 까닭은 서비스가 준 말 앞에 「데이터셋 파일을 올리지 못했습니다」 를 붙여 그대로 보인다.
// 등록이 실패해도 올린 파일은 저장소에 남는다(지문이 열쇠라 다시 올려도 한 벌).
import { uploadDataset, type RegResult, type Registered, type DatasetUpload } from "@/lib/register/client"

export const DATASET_UPLOAD_FAILED = "데이터셋 파일을 올리지 못했습니다"

type Upload = (file: File) => Promise<RegResult<DatasetUpload>>

/** file 이 있으면 먼저 올리고 지문을 register 에 넘긴다. 올리기가 실패하면 register 를 부르지 않는다. */
export async function uploadThenRegister(
  file: File | null,
  register: (datasetSha256: string | undefined) => Promise<RegResult<Registered>>,
  upload: Upload = uploadDataset,
): Promise<RegResult<Registered>> {
  if (!file) return register(undefined)
  const up = await upload(file)
  if (!up.ok) return { ok: false, error: { ...up.error, message: `${DATASET_UPLOAD_FAILED} — ${up.error.message}` } }
  return register(up.data.sha256)
}
