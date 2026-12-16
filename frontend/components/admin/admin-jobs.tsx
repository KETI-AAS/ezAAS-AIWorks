import { StatusTag, type Tone } from "@/components/works/primitives"
import type { AdminJob } from "@/lib/data-source/contract"

const KIND_LABEL: Record<AdminJob["kind"], string> = { prep: "모델 등록 검사", inference: "대량 추론", train: "학습" }

const STATUS_META: Record<AdminJob["status"], { label: string; tone: Tone }> = {
  queued: { label: "대기", tone: "neutral" },
  preparing: { label: "추론 준비 중", tone: "neutral" },
  running: { label: "실행 중", tone: "warning" },
  succeeded: { label: "완료", tone: "success" },
  failed: { label: "실패", tone: "danger" },
  cancelled: { label: "취소됨", tone: "neutral" },
}

/** 관리 화면의 작업 목록. 읽기만 한다. */
export function AdminJobs({ jobs }: { jobs: AdminJob[] }) {
  if (jobs.length === 0) return <p className="text-[15px] text-muted-foreground">없음</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium">종류</th>
            <th scope="col" className="py-2 pr-4 font-medium">대상</th>
            <th scope="col" className="py-2 pr-4 font-medium">상태</th>
            <th scope="col" className="py-2 font-medium">요청한 날</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id} className="border-t border-border">
              <td className="py-2 pr-4">{KIND_LABEL[job.kind]}</td>
              <td className="py-2 pr-4 font-medium">{job.target}</td>
              <td className="py-2 pr-4">
                <StatusTag tone={STATUS_META[job.status].tone}>{STATUS_META[job.status].label}</StatusTag>
              </td>
              <td className="py-2 tabular-nums text-muted-foreground">{job.requestedAt}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
