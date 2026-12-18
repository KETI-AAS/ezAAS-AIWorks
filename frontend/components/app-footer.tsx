/** 모든 쪽의 바닥글. demoNotice 가 false(실제 출처)이면 「데모용 예시」 안내를 그리지 않는다. */
export function AppFooter({ demoNotice }: { demoNotice: boolean }) {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-1 px-4 py-6 text-sm text-muted-foreground md:flex-row md:justify-between md:px-8">
        <span>AI Works · Model Hub 연계 제조 AI 체험 공간</span>
        {demoNotice ? <span>이 화면의 추론·검증·학습 결과는 데모용 예시이며 실제 서버에서 처리되지 않습니다.</span> : null}
      </div>
    </footer>
  )
}
