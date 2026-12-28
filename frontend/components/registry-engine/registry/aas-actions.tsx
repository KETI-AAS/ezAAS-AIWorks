"use client"

import { Network } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { type SeedVersionMeta, useAasVersions } from "@/lib/aas/aas-version-store"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import { AasViewerDialog } from "./aas-viewer-dialog"

export function AasActions({
  entityId,
  title,
  versionMeta,
  env,
}: {
  entityId: string
  title: string
  versionMeta: SeedVersionMeta[]
  env: AasEnvironment
}) {
  const versions = useAasVersions(entityId, () => parseAasTree(env), versionMeta)
  const [open, setOpen] = useState(false)

  return (
    <>
      {/* outline 이라야 기본 단추의 파란 그라데이션이 깔리지 않는다(그 위 파란 글씨는 안 읽혔다). 옆 「내려받기」와 같은 높이(lg) */}
      <Button
        variant="outline"
        size="lg"
        onClick={() => setOpen(true)}
        className="border-primary/25 bg-primary/10 text-primary hover:border-primary/40 hover:bg-primary/15 hover:text-primary"
      >
        <Network data-icon="inline-start" />
        AAS 구조 보기
      </Button>

      <AasViewerDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        versions={versions}
      />
    </>
  )
}
