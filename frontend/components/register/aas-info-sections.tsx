// 등록 2 단계 「AAS에서 가져온 정보」 아래에 서브모델 내용을 구역별로 접어서 보인다. 읽기만 한다(값을 바꾸지 않는다).
import type { AasSection } from "@/lib/aas/ai-submodel"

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
