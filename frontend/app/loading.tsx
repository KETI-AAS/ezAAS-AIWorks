import { PageContainer } from "@/components/layout/page"
import { Skeleton } from "@/components/ui/skeleton"

/** 서버에서 페이지를 읽는 동안 머리말 · 카드 자리를 회색 틀로 먼저 보인다. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="불러오는 중">
      <section className="border-b border-border bg-muted/30 px-4 py-8 md:px-8 md:py-10">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
      </section>
      <PageContainer>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      </PageContainer>
    </div>
  )
}
