import { ArrowDownToLine } from "lucide-react"

import { formatFileSize } from "@/components/registry/aas-viewer"
import { buttonVariants } from "@/components/ui/button"
import type { CatalogVersionFiles } from "@/lib/registry/catalog-types"
import { datasetFormatWord, fileDownloadHref, FILE_DOWNLOAD_NOTE, NO_DATASET_FILE_REASON, NO_MODEL_FILE_REASON } from "@/lib/registry/file-words"
import { cn } from "@/lib/utils"

// 모델 상세(진짜 줄만)의 고른 판 아래 「파일 내려받기」 두 단추(0221). 파일 정보가 없으면 단추를 막고 까닭 한 줄을 적는다.
// 단추는 같은 출처의 중계(/api/model-registrations/{판}/files/{종류})로 가는 링크다 — 브라우저가 파일을 받는다.
function FileButton({ testId, label, href, detail }: { testId: string; label: string; href: string | null; detail: string | null }) {
  const cls = cn(buttonVariants({ variant: "outline" }), "h-auto min-w-0 flex-col items-start gap-0.5 whitespace-normal py-2 text-left")
  const body = (
    <>
      <span className="inline-flex items-center gap-1.5">
        <ArrowDownToLine className="size-4" />
        {label}
      </span>
      {detail && <span className="break-all text-xs font-normal text-muted-foreground">{detail}</span>}
    </>
  )
  return href ? (
    <a href={href} download data-testid={testId} className={cls}>
      {body}
    </a>
  ) : (
    <button type="button" disabled data-testid={testId} className={cls}>
      {body}
    </button>
  )
}

export function ModelFiles({ versionId, files }: { versionId: number; files: CatalogVersionFiles }) {
  const { model, dataset } = files
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 md:p-5" data-testid="model-files">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold text-foreground">파일 내려받기</h2>
        <p className="text-xs text-muted-foreground">{FILE_DOWNLOAD_NOTE}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <FileButton
            testId="download-model-file"
            label="모델 파일 내려받기"
            href={model ? fileDownloadHref(versionId, "model") : null}
            detail={model ? `${model.name} · ${formatFileSize(model.size_bytes)}` : null}
          />
          {!model && (
            <p className="text-xs text-muted-foreground" data-testid="download-model-file-reason">
              {NO_MODEL_FILE_REASON}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <FileButton
            testId="download-dataset-file"
            label="데이터셋 파일 내려받기"
            href={dataset ? fileDownloadHref(versionId, "dataset") : null}
            detail={dataset ? `${dataset.name} · ${formatFileSize(dataset.size_bytes)} · ${datasetFormatWord(dataset.format)}` : null}
          />
          {!dataset && (
            <p className="text-xs text-muted-foreground" data-testid="download-dataset-file-reason">
              {NO_DATASET_FILE_REASON}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
