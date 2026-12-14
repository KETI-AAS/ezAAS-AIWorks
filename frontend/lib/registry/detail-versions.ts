// 모델 상세(/models/reg-N)의 두 자리가 어느 판을 보는지 정하는 순수 함수.
//   「관리자 확인」 줄: 엔진 판정은 판마다 있으니 고른 판을 따른다.
//   「AI 엔진이 찾은 어긋남」 자리: 고친 값은 등록한 판(첫 판) 하나에 저장되므로 늘 등록한 판을 본다.
// 고른 판이 등록한 판이 아니면 자리 안에 어느 판 기준인지 한 줄을 붙인다. 판이 하나이거나 등록한 판을 골랐으면 아무것도 바뀌지 않는다.
export type DetailPanelVersions = {
  reviewVersionId: number
  conflictVersionId: number
  /** 고른 판이 등록한 판이 아닐 때만 있는 안내 한 줄. */
  conflictNote: string | null
}

export function detailPanelVersions(registeredVersionId: number, selectedVersionId?: number): DetailPanelVersions {
  const selected = selectedVersionId ?? registeredVersionId
  return {
    reviewVersionId: selected,
    conflictVersionId: registeredVersionId,
    conflictNote:
      selected === registeredVersionId
        ? null
        : `등록한 버전(버전 ${registeredVersionId})의 AAS 값 기준입니다. 고친 값은 등록한 버전에 저장됩니다.`,
  }
}
