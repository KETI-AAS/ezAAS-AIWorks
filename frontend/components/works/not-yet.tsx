/** 실제 자료 모드에서 아직 연결되지 않은 화면. 견본 값도, 0 같은 지어낸 값도 보이지 않는다. */
export function NotYet() {
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col items-center gap-3 px-4 py-24 text-center md:px-8">
      <h1 className="text-2xl font-bold tracking-tight">아직 없음</h1>
      <p className="text-[15px] text-muted-foreground">이 화면에 보여 줄 실제 자료가 아직 연결되지 않았어요.</p>
    </div>
  )
}
