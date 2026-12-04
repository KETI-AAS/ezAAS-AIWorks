// 등록 2 단계 「AAS에서 가져온 정보」 아래에 서브모델 내용을 구역별로 접어서 보인다. 읽기만 한다(값을 바꾸지 않는다).
import type { AasSection, RequirementsInfo } from "@/lib/aas/ai-submodel"

export function AasInfoSections({
  sections,
  classNameList,
  testId,
}: {
  sections: AasSection[]
  classNameList?: string[] // 데이터셋 쪽에서만: 이 데이터셋의 클래스 이름들
  testId: string
}) {
  const hasClasses = !!classNameList && classNameList.length > 0
  if (sections.length === 0 && !hasClasses) return null
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {hasClasses && (
        <p className="text-sm text-foreground" data-testid={`${testId}-classes`}>
          이 데이터셋의 클래스 이름: {classNameList.join(" · ")} (모델 입력 칸과 연결되지 않음)
        </p>
      )}
      {sections.map((section) => (
        <details key={section.title} className="rounded-xl border border-border bg-card px-3 py-2 text-sm">
          <summary className="cursor-pointer select-none font-medium">
            {section.title} <span className="text-xs font-normal text-muted-foreground">({section.rows.length})</span>
          </summary>
          <dl className="mt-2 flex flex-col divide-y divide-border/60">
            {section.rows.map((row, i) => (
              <div key={`${row.path}-${i}`} className="flex flex-col gap-0.5 py-1.5 md:flex-row md:gap-4">
                {row.path && <dt className="shrink-0 text-xs text-muted-foreground md:w-1/3">{row.path}</dt>}
                <dd className="min-w-0 whitespace-pre-wrap break-words">{row.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
    </div>
  )
}

/** 모델 쪽 Requirements 칸. 첨부 목록과 섞지 않고 따로 보인다. 없는 값은 지어내지 않는다. */
export function RequirementsBox({ info }: { info: RequirementsInfo }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-card px-3 py-2.5 text-sm" data-testid="aas-requirements">
      <p className="font-medium">
        Requirements <span className="text-xs font-normal text-muted-foreground">모델 실행에 필요한 라이브러리 목록</span>
      </p>
      {info.kind === "none" && <p className="text-muted-foreground">Hub 자료에 없음</p>}
      {info.kind === "text" && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{info.text}</p>}
      {info.kind === "path" && (
        <>
          <p className="font-mono [overflow-wrap:anywhere]" title={info.path}>{info.name}</p>
          <p className="text-xs text-muted-foreground">Hub 자료에 경로만 있음</p>
        </>
      )}
    </div>
  )
}
