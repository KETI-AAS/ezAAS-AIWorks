// 학습 결과로 만드는 새 모델의 이름: 「<원래 모델 이름> · 학습 <작업 번호>」. 순수 모듈.
// 원래 이름은 사람이 붙인 제목이다. 알고리즘 · 데이터의 열 이름은 넣지 않는다.

// 학습으로 만든 모델을 다시 학습하면 앞 꼬리를 바꿔 단다(꼬리가 겹겹이 쌓이지 않게).
const TRAINED_TAIL = / · 학습 \d+$/
// 등록 서비스가 이름 머리글에서 받는 길이. 넘치면 꼬리가 아니라 원래 이름 쪽을 줄인다.
const NAME_MAX = 255

export function trainedName(baseName: string, jobId: number): string {
  const tail = ` · 학습 ${jobId}`
  return baseName.trim().replace(TRAINED_TAIL, "").slice(0, NAME_MAX - tail.length) + tail
}

// 등록 목록 몸통에서 그 판이 속한 모델의 이름. 학습으로 생긴 뒤 판은 첫 판 행의 later_versions 에 있다. 없으면 null.
export function modelNameOfVersion(body: unknown, versionId: number): string | null {
  const items = (body as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return null
  for (const it of items) {
    const row = it as { ai_model_version_id?: unknown; later_versions?: unknown; name?: unknown } | null
    const mine = row?.ai_model_version_id === versionId || (Array.isArray(row?.later_versions) && row.later_versions.includes(versionId))
    if (mine) return typeof row?.name === "string" && row.name.trim() ? row.name : null
  }
  return null
}
