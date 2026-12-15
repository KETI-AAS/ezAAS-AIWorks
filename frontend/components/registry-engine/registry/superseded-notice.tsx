import { Info } from "lucide-react"
import Link from "next/link"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { supersededNotice } from "@/lib/registry/superseded"

// 대신된 판의 옛 주소(0289): 같은 AAS 의 같은 판을 다시 등록하면 옛 판은 숨고 새 판이 이어받는다. 404 대신 새 판으로 안내한다.
export function SupersededNotice({ oldVersionId, newVersionId }: { oldVersionId: number; newVersionId: number }) {
  const n = supersededNotice(oldVersionId, newVersionId)
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 md:px-8" data-testid="superseded-notice" data-new-version={newVersionId}>
      <Alert role="note" className="border-border bg-primary/5 text-foreground">
        <Info />
        <AlertTitle>{n.title}</AlertTitle>
        <AlertDescription>
          <Link href={n.href} className="underline" data-testid="superseded-link">
            {n.linkText}
          </Link>
        </AlertDescription>
      </Alert>
    </div>
  )
}
