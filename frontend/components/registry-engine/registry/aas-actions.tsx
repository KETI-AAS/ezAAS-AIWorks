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
      <Button
        onClick={() => setOpen(true)}
        className="border-primary/25 bg-primary/10 text-primary hover:bg-primary/15 hover:border-primary/40"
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
