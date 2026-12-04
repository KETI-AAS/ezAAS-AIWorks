// 화면이 값을 줄여 보일 때 그 사실을 알리는 한 줄.
export const PERCENT_NOTE = "확률은 소수 한 자리로 줄여 보입니다. 원값은 「받은 그대로 보기」 와 CSV 내려받기에 있습니다."
export const PERCENT_NOTE_NO_CSV = "확률은 소수 한 자리로 줄여 보입니다. 원값은 「받은 그대로 보기」 에 있습니다."
export const TIME_NOTE = "시간은 소수 한 자리로 줄여 보입니다. 원값은 「받은 그대로 보기」 에 있습니다."

export function RoundingNote({ children }: { children: string }) {
  return (
    <p className="text-xs text-muted-foreground" data-testid="rounding-note">
      {children}
    </p>
  )
}
