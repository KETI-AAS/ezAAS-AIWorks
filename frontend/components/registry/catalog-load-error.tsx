import { AlertCircle } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

/** 등록된 자산(DB)을 읽지 못했을 때 상세 페이지 자리에 보이는 안내. */
export function CatalogLoadError({ title, message }: { title: string; message: string }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Alert>
    </div>
  )
}
