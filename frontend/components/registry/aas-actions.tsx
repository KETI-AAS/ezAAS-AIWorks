"use client"

import Link from "next/link"
import { FileEdit, Network } from "lucide-react"
import { useState } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { type SeedVersionMeta, useAasVersions } from "@/lib/aas/aas-version-store"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import { cn } from "@/lib/utils"
import { AasViewerDialog } from "./aas-viewer-dialog"

export function AasActions({
  entityId,
  entityKind,
  title,
  versionMeta,
  env,
  editable = true,
}: {
  entityId: string
  entityKind: "model" | "dataset"
  title: string
  versionMeta: SeedVersionMeta[]
  env: AasEnvironment
  // 진짜 줄(DB)은 AAS 를 고쳐 저장하는 길이 없다(쓰기 길 없음) — 편집 단추를 두지 않는다
  editable?: boolean
}) {
  const versions = useAasVersions(entityId, () => parseAasTree(env), versionMeta)
  const [open, setOpen] = useState(false)

  const editHref = `/${entityKind}s/${entityId}/aas/edit`

  return (
    <>
      <Button
        onClick={() => setOpen(true)}
        className="border-primary/25 bg-primary/10 text-primary hover:bg-primary/15 hover:border-primary/40"
      >
        <Network data-icon="inline-start" />
        AAS 구조 보기
      </Button>

      {editable && (
      <Link
        href={editHref}
        className={cn(
          buttonVariants({ variant: "outline" }),
          "border-warning/25 bg-warning/10 text-warning-strong hover:bg-warning/15 hover:border-warning/40"
        )}
      >
        <FileEdit data-icon="inline-start" />
        수정
      </Link>
      )}

      <AasViewerDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        versions={versions}
      />
    </>
  )
}
