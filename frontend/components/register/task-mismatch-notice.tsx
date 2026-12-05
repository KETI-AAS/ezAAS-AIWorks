import { AlertCircle } from "lucide-react"

// 「적용 과제」 와 추론 칸 「문제 종류」 가 다를 때의 알림 한 줄. 두 칸 아래에 같은 모양 · 같은 글로 놓는다(글은 lib/register/task-mismatch).
export function TaskMismatchNotice({ text, testId }: { text: string | null; testId: string }) {
  if (!text) return null
  return (
    <p className="flex items-start gap-1.5 text-xs font-medium text-foreground" role="status" data-testid={testId}>
      <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden="true" />
      <span>{text}</span>
    </p>
  )
}
