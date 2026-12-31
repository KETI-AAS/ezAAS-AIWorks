import { ArrowRight, Check, CheckCircle2, FileUp, X } from "lucide-react"
import { useRef } from "react"

import { FileDrop } from "@/components/works/file-drop"
import { PrepLines, PrepProblemBox } from "@/components/works/training-steps/prep-lines"
import type { InferenceLane } from "@/lib/works/inference-lane"
import type { FileRead } from "@/lib/works/train/file-read"
import type { PrepState } from "@/lib/works/train/prep-state"

const TABLE_TEXT = {
  heading: "우리 라인에서 모은 기록을 올려 주세요",
  needs: ["센서 기록이 담긴 파일을 올려 주세요.", "불량 여부처럼 맞혀야 할 값이 담긴 열이 필요해요.", "열 이름이 달라도 다음 단계에서 짝을 골라요."],
}

const TEXT: Record<InferenceLane, { heading: string; needs: string[] }> = {
  image: {
    heading: "우리 라인에서 모은 사진을 올려 주세요",
    needs: ["검사 카메라로 찍은 사진을 올려 주세요.", "결함이 있는 사진에는 어디가 결함인지 표시(라벨)가 있으면 좋아요."],
  },
  table: TABLE_TEXT,
  timeseries: TABLE_TEXT,
  unsupported: {
    heading: "학습할 데이터를 올려 주세요",
    needs: ["이 종류의 모델에 필요한 데이터 안내는 아직 없음"],
  },
}

export function DataStep({ lane, file, read, live = null, onPick, onClear, onNext, headingRef }: {
  lane: InferenceLane
  file: { name: string; size: number } | null
  /** null = 읽는 중 */
  read: FileRead | null
  /** 실제 출처: 파일을 AI 엔진에 올리는 일의 상태. null 이면 견본(브라우저에서만 읽는다). */
  live?: PrepState | null
  onPick: (file: File) => void
  onClear: () => void
  onNext: () => void
  headingRef?: React.Ref<HTMLHeadingElement>
}) {
  const ref = useRef<HTMLInputElement>(null)
  const { heading, needs } = TEXT[lane]
  const uploading = live !== null && live.running === "ingest"
  const uploaded = live === null || (live.stage !== "none" && live.running === null)
  return (
    <section aria-labelledby="t-data" className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <h2 ref={headingRef} tabIndex={-1} id="t-data" className="text-2xl font-bold outline-none">{heading}</h2>
        {file ? (
          <div className="flex flex-col gap-4 rounded-2xl bg-success/10 p-6">
            <span className="flex items-center gap-2 font-semibold text-success">
              <CheckCircle2 aria-hidden className="size-5" /> 파일을 받았어요
            </span>
            <span className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-xl font-semibold">{file.name}</span>
                <span className="text-[15px] text-muted-foreground">{(file.size / 1e6).toFixed(1)} MB</span>
              </span>
              <button type="button" onClick={onClear} aria-label="파일 빼기" className="rounded-md p-2 hover:bg-card">
                <X aria-hidden className="size-5" />
              </button>
            </span>
            {read === null ? (
              <p className="text-[15px] text-muted-foreground" aria-live="polite">열과 행을 세는 중이에요.</p>
            ) : (
              <dl className="grid grid-cols-2 gap-3" aria-live="polite">
                <div className="rounded-xl bg-card p-4">
                  <dt className="text-sm text-muted-foreground">열</dt>
                  <dd className="text-2xl font-bold tabular-nums">{read.kind === "ok" ? `${read.headers.length.toLocaleString("ko-KR")}개` : "모름"}</dd>
                </div>
                <div className="rounded-xl bg-card p-4">
                  <dt className="text-sm text-muted-foreground">행</dt>
                  <dd className="text-2xl font-bold tabular-nums">{read.kind === "ok" ? `${read.rowCount.toLocaleString("ko-KR")}행` : "모름"}</dd>
                </div>
              </dl>
            )}
            {read?.kind === "unknown" ? <p className="text-sm text-muted-foreground">{read.why}</p> : null}
            {live ? <PrepLines lines={live.lines} op="ingest" /> : null}
            {live?.problem ? <PrepProblemBox problem={live.problem} /> : null}
            <button
              type="button"
              onClick={onNext}
              disabled={!uploaded}
              className="inline-flex h-12 items-center justify-center gap-2 self-start rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
            >
              {uploading ? "올리는 중…" : "다음: 자동 전처리"} <ArrowRight aria-hidden className="size-4" />
            </button>
          </div>
        ) : (
          <FileDrop
            inputRef={ref}
            inputProps={{ "aria-label": "학습 데이터 선택" }}
            onFiles={(files) => onPick(files[0])}
            className="flex min-h-[320px] flex-col items-center justify-center gap-5 rounded-2xl border-2 border-dashed border-border bg-card p-8 text-center"
          >
            <FileUp aria-hidden className="size-10 text-primary" />
            <span className="text-lg font-semibold">학습 데이터 파일을 고르세요</span>
            <span className="flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => ref.current?.click()} className="rounded-lg border border-border px-5 py-3 font-semibold hover:bg-muted">
                내 파일 고르기
              </button>
            </span>
          </FileDrop>
        )}
      </div>
      <aside className="flex flex-col gap-4 rounded-2xl bg-secondary p-6">
        <h3 className="text-lg font-semibold text-primary">어떤 데이터가 필요한가요?</h3>
        <ul className="flex flex-col gap-3 text-[15px] leading-relaxed">
          {needs.map((t) => (
            <li key={t} className="flex gap-2">
              <Check aria-hidden className="mt-1 size-4 shrink-0 text-primary" /> {t}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{live === null ? "파일은 데모 환경에서 서버로 보내지지 않아요." : "파일은 AI 엔진 서버로 올라가서 학습 데이터를 만드는 데 쓰여요."}</p>
      </aside>
    </section>
  )
}
