import { ArrowDownToLine } from "lucide-react"

import { formatFileSize } from "@/components/registry/aas-viewer"
import { InfoRow } from "@/components/registry/stat-tile"
import { noteWord } from "@/lib/register/code-words"
import type { CatalogAnnotationFile } from "@/lib/registry/catalog-types"
import {
  ANNOTATION_FORMAT_WORDS,
  ANNOTATION_LABEL,
  ANNOTATION_NO_DOWNLOAD,
  ANNOTATION_NOT_PACKED,
  fileDownloadHref,
} from "@/lib/registry/file-words"

// 데이터셋 · AI 페어 상세의 「주석 파일 (Annotation)」 줄(0258). 등록이 담은 파일이면 이름 · 꼴 · 크기와 받기 링크,
// 담기지 않았으면 그 까닭, 담겼지만 읽지 못했으면 읽기 알림 한 줄을 함께 적는다. 알림 낱말은 code-words 를 거친다.
export function AnnotationFileRow({ file }: { file: CatalogAnnotationFile }) {
  // 이름은 첫 줄(받기 링크), 꼴 · 크기는 둘째 줄 — 좁은 카드에서 한 줄 글이 잘게 쪼개지지 않게
  const meta = [file.format ? ANNOTATION_FORMAT_WORDS[file.format] : null, file.size_bytes != null ? formatFileSize(file.size_bytes) : null]
    .filter((p): p is string => !!p)
    .join(" · ")
  const reason = !file.name ? ANNOTATION_NOT_PACKED : file.download_version_id == null ? ANNOTATION_NO_DOWNLOAD : null
  const issue = file.issue && file.issue !== "annotation_file_missing" ? noteWord(file.issue) : null
  return (
    <InfoRow
      label={ANNOTATION_LABEL}
      value={
        <span className="flex flex-col items-end gap-0.5" data-testid="annotation-file">
          {file.name && file.download_version_id != null ? (
            <a
              href={fileDownloadHref(file.download_version_id, "annotation")}
              download
              className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline"
              data-testid="download-annotation-file"
            >
              <ArrowDownToLine className="size-4 shrink-0" />
              <span className="break-all">{file.name}</span>
            </a>
          ) : (
            file.name && <span className="break-all">{file.name}</span>
          )}
          {meta && <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">{meta}</span>}
          {reason && (
            <span className="text-xs font-normal text-muted-foreground" data-testid="annotation-file-reason">
              {reason}
            </span>
          )}
          {issue && (
            <span className="text-xs font-normal text-muted-foreground" data-testid="annotation-file-issue">
              {issue}
            </span>
          )}
        </span>
      }
    />
  )
}
