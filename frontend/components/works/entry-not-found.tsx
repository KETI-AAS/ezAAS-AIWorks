import { SearchX } from "lucide-react"
import Link from "next/link"

import { NOT_FOUND } from "@/lib/works/entry-title"

/**
 * 상세 · AAS 수정 페이지에서 notFound() 를 던졌을 때의 화면.
 * <title> 을 넣지 않는다 — Next 기본 404 화면은 자기 <title> 로 generateMetadata 의 탭 제목을 가린다.
 */
export function EntryNotFound({ message, href, linkText }: { message: string; href: string; linkText: string }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3 px-4 py-24 text-center md:px-8">
      <SearchX aria-hidden className="size-10 text-muted-foreground" />
      <h1 className="text-2xl font-bold text-foreground">{NOT_FOUND}</h1>
      <p className="text-[15px] text-muted-foreground">{message}</p>
      <Link href={href} className="text-[15px] font-semibold text-primary hover:underline">
        {linkText}
      </Link>
    </div>
  )
}
