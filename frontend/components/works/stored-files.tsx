import type { StoredFile } from "@/lib/data-source/contract"
import { fileSizeText } from "@/lib/works/admin-review"

/** 저장된 파일 표. 상세의 기술 정보와 관리의 저장소 둘러보기가 같이 쓴다. */
export function StoredFiles({ files }: { files: StoredFile[] }) {
  if (files.length === 0) return <p className="text-[15px] text-muted-foreground">없음</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium">파일</th>
            <th scope="col" className="py-2 pr-4 font-medium">크기</th>
            <th scope="col" className="py-2 pr-4 font-medium">저장 위치</th>
            <th scope="col" className="py-2 pr-4 font-medium">저장한 날</th>
            <th scope="col" className="py-2 font-medium">쓰는 곳</th>
          </tr>
        </thead>
        <tbody>
          {files.map((file) => (
            <tr key={`${file.bucket}/${file.key}`} className="border-t border-border">
              <td className="py-2 pr-4 font-medium">{file.name}</td>
              <td className="py-2 pr-4 tabular-nums">{fileSizeText(file.sizeBytes)}</td>
              <td className="py-2 pr-4 font-mono text-xs break-all">{`${file.bucket}/${file.key}`}</td>
              <td className="py-2 pr-4 tabular-nums">{file.createdAt}</td>
              <td className="py-2">{file.usedBy.length ? file.usedBy.join(", ") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
