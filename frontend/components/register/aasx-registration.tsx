"use client"

import { Check, ChevronDown, Info } from "lucide-react"
import { useRef, useState } from "react"

import { FileDrop, formatSize } from "@/components/register/file-drop"
import { Notice, ReasonLine, RequiredTag, StatePill, StepBar, StepCard, SumRow, type StepState } from "@/components/register/register-parts"
import { RegistrationResult } from "@/components/register/registration-result"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  registerModel,
  uploadAasx,
  type AasxUploaded,
  type RegError,
  type Registered,
} from "@/lib/register/client"
import { taskTypes } from "@/lib/registry-data"
import { cn } from "@/lib/utils"

type Preview = { kind: "none" } | { kind: "loading" } | { kind: "ok"; data: AasxUploaded } | { kind: "error"; error: RegError }

const FOCUS = "focus-visible:border-[color:var(--reg-ring)] focus-visible:ring-[3px] focus-visible:ring-[color:var(--reg-ring)]/35"
const TEXT_CLASS = cn("h-11 rounded-[10px] border-[1.5px] bg-card px-3 text-[15px] md:text-[15px]", FOCUS)
const SELECT_CLASS = cn("h-11 w-full rounded-[10px] border-[1.5px] border-input bg-card px-3 text-[15px] outline-none", FOCUS)
const HELP = "text-[13.5px] font-normal leading-normal text-muted-foreground"

const BUNDLE_CHIPS: { text: string; optional?: boolean }[] = [
  { text: "model/" },
  { text: "reference/input.json" },
  { text: "reference/output.json" },
  { text: "entry.py (선택)", optional: true },
  { text: "requirements.txt (선택)", optional: true },
]

function Field({ label, optional, hint, children }: { label: string; optional?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-center gap-2 text-[14.5px] font-semibold">
        {label}
        <RequiredTag optional={optional} />
      </span>
      {children}
      {hint && <span className={HELP}>{hint}</span>}
    </label>
  )
}

function ErrorBox({ title, error, className }: { title: string; error: RegError; className?: string }) {
  return (
    <Notice tone="err" title={title} className={className} data-testid="reg-error">
      {error.message} <code className="rounded border border-[color:var(--reg-req-bd)] bg-card px-1.5 text-[0.92em]">({error.code})</code>
    </Notice>
  )
}

function PreviewBox({ data }: { data: AasxUploaded }) {
  const rows: [string, string][] = [
    ["셸 id", data.shell_id],
    ["AAS 판", data.aas_version ?? "—"],
    ["판 이름", data.version_label ?? "—"],
    ["제품 URI", data.product_uri],
    ["데이터셋 이름", data.dataset.name],
    ["데이터셋 판", data.dataset.version],
    ["문제 종류", data.dataset.problem ?? "알 수 없음"],
  ]
  return (
    <div className="mt-3.5 overflow-hidden rounded-xl border-[1.5px] border-border bg-card" data-testid="aasx-preview">
      <h3 className="flex items-center gap-2.5 border-b border-[color:var(--reg-divider)] bg-accent px-4 py-2.5 text-sm font-semibold">
        <Info className="size-4 flex-none" aria-hidden />
        미리 보기 — 아직 등록되지 않았습니다
      </h3>
      <dl className="text-[14.5px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-6 border-b border-[color:var(--reg-divider)] px-4 py-2 last:border-0">
            <dt className="flex-none text-muted-foreground">{k}</dt>
            <dd className="break-all text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {data.dataset.notes.length > 0 && (
        <p className="border-t border-[color:var(--reg-divider)] px-4 py-2.5 text-sm">알림: {data.dataset.notes.join(" · ")}</p>
      )}
      {data.skipped.length > 0 && (
        <p className="border-t border-[color:var(--reg-divider)] px-4 py-2.5 text-sm text-muted-foreground">
          명판에서 옮기지 못한 요소 {data.skipped.length}개
        </p>
      )}
    </div>
  )
}

function CheckItem({ done, label }: { done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-1.5 text-[14.5px]" data-done={done}>
      <span
        aria-hidden
        className={cn(
          "flex size-5 flex-none items-center justify-center rounded-full border-2",
          done ? "border-[color:var(--reg-ok-bd)] bg-[color:var(--reg-ok-bd)] text-white" : "border-border bg-card",
        )}
      >
        {done && <Check className="size-3 stroke-[3.4]" />}
      </span>
      {label}
      <span className="sr-only">{done ? " — 됨" : " — 아직"}</span>
    </li>
  )
}

export function AasxRegistration() {
  const [aasx, setAasx] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview>({ kind: "none" })
  const [modelName, setModelName] = useState("")
  const [taskType, setTaskType] = useState("")
  const [pyVer, setPyVer] = useState("")
  const [bundle, setBundle] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [regError, setRegError] = useState<RegError | null>(null)
  const [result, setResult] = useState<Registered | null>(null)
  const seq = useRef(0)

  async function pickAasx(file: File | null) {
    setAasx(file)
    setRegError(null)
    const mine = ++seq.current
    if (!file) return setPreview({ kind: "none" })
    setPreview({ kind: "loading" })
    const r = await uploadAasx(file)
    if (mine !== seq.current) return
    setPreview(r.ok ? { kind: "ok", data: r.data } : { kind: "error", error: r.error })
  }

  const canRegister =
    preview.kind === "ok" && modelName.trim() !== "" && taskType !== "" && bundle !== null && !submitting && !result

  async function register() {
    if (preview.kind !== "ok" || !bundle) return
    setSubmitting(true)
    setRegError(null)
    const r = await registerModel({ aasxSha256: preview.data.aasx_sha256, modelName, taskType, pythonVersion: pyVer, bundle })
    setSubmitting(false)
    if (r.ok) setResult(r.data)
    else setRegError(r.error)
  }

  // 단계 줄 · 조건 체크 줄 — 겉모습만. 판정(canRegister)은 위 그대로다.
  const previewOk = preview.kind === "ok"
  const checks = [
    { label: "AASX 미리 보기", done: previewOk },
    { label: "모델 이름", done: modelName.trim() !== "" },
    { label: "작업 종류", done: taskType !== "" },
    { label: "모델 묶음", done: bundle !== null },
  ]
  const missing = checks.filter((c) => !c.done).map((c) => c.label)
  const stepStates: StepState[] = result ? ["done", "done", "cur"] : previewOk ? ["done", "cur", "todo"] : ["cur", "todo", "todo"]
  const stepBar = (
    <StepBar
      steps={[
        { label: "AASX 올리기", state: stepStates[0] },
        { label: "모델 정보 · 묶음", state: stepStates[1] },
        { label: "등록 · 검사", state: stepStates[2] },
      ]}
    />
  )

  if (result && aasx && bundle) {
    return (
      <div className="flex flex-col gap-4" data-testid="aasx-registration">
        {stepBar}
        <section className="rounded-[14px] border-[1.5px] border-border bg-card shadow-[0_1px_2px_#1b223014]">
          <SumRow first stepLabel="1 단계" k="AASX" v={`${aasx.name} · ${formatSize(aasx.size)}`} note="등록 뒤에는 파일 칸이 잠깁니다" />
          <SumRow stepLabel="2 단계" k="모델 정보" v={`${modelName} · ${taskType} · ${bundle.name}`} />
        </section>
        <RegistrationResult result={result} />
      </div>
    )
  }

  const step1Status =
    preview.kind === "none" ? (
      <StatePill tone="wait">파일을 기다리는 중</StatePill>
    ) : preview.kind === "loading" ? (
      <StatePill tone="run" spin>
        검사하는 중
      </StatePill>
    ) : preview.kind === "ok" ? (
      <StatePill tone="ok">검사 통과</StatePill>
    ) : (
      <StatePill tone="err">검사 실패</StatePill>
    )
  const complete = previewOk && modelName.trim() !== "" && taskType !== "" && bundle !== null
  const step2Status = !previewOk ? (
    <StatePill tone="wait">{preview.kind === "error" ? "1 단계가 통과해야 등록할 수 있습니다" : "1 단계 뒤에 채웁니다"}</StatePill>
  ) : complete ? (
    <StatePill tone="ok">채움</StatePill>
  ) : (
    <StatePill tone="run">{bundle === null && modelName.trim() !== "" && taskType !== "" ? "묶음이 남았습니다" : "채우는 중"}</StatePill>
  )

  let reason: React.ReactNode
  if (preview.kind === "error") reason = <ReasonLine>AASX 미리 보기가 통과해야 등록할 수 있습니다. 위의 오류를 먼저 해결하세요.</ReasonLine>
  else if (preview.kind === "loading") reason = <ReasonLine>AASX 검사가 끝나야 등록할 수 있습니다.</ReasonLine>
  else if (submitting) reason = <ReasonLine go>등록하는 중입니다. 끝날 때까지 기다려 주세요.</ReasonLine>
  else if (canRegister && regError) reason = <ReasonLine go>입력은 그대로 남아 있습니다. 「등록」을 다시 누르면 됩니다.</ReasonLine>
  else if (canRegister) reason = <ReasonLine go>조건을 모두 갖췄습니다. 「등록」을 누르면 레지스트리에 올라갑니다.</ReasonLine>
  else if (missing.length === 1 && missing[0] === "모델 묶음") reason = <ReasonLine>모델 묶음(.zip)을 고르면 등록할 수 있습니다.</ReasonLine>
  else if (missing.length === 4) reason = <ReasonLine>AASX 미리 보기와 모델 묶음이 있어야 등록할 수 있습니다.</ReasonLine>
  else reason = <ReasonLine>아직 채우지 않은 것: {missing.join(" · ")}. 모두 갖추면 등록할 수 있습니다.</ReasonLine>

  return (
    <div className="flex flex-col gap-4" data-testid="aasx-registration">
      {stepBar}

      <StepCard n={1} title="AASX 올리기" mark={preview.kind === "ok" ? "ok" : preview.kind === "error" ? "err" : "n"} status={step1Status}>
        <div className="flex flex-col gap-1.5">
          <div className="text-[14.5px] font-semibold">AASX 파일 (.aasx)</div>
          <FileDrop
            accept=".aasx"
            file={aasx}
            onFile={(f) => void pickAasx(f)}
            invalid={preview.kind === "error"}
            emptyText="AASX 파일을 끌어 놓거나, 눌러서 고르세요"
            ariaLabel="AASX 파일 (.aasx)"
          />
          <span className={HELP}>고르면 바로 검사하고 미리 봅니다. 등록은 아래 「등록」을 눌러야 됩니다.</span>
        </div>
        {preview.kind === "loading" && (
          <p className="mt-3.5 text-sm text-[color:var(--reg-run-fg)]">AASX 를 검사하는 중…</p>
        )}
        {preview.kind === "ok" && <PreviewBox data={preview.data} />}
        {preview.kind === "error" && <ErrorBox className="mt-3.5" title="AASX 를 등록할 수 없습니다" error={preview.error} />}
      </StepCard>

      <StepCard n={2} title="모델 정보 · 묶음" status={step2Status}>
        <div className="grid gap-x-5 gap-y-[18px] md:grid-cols-2">
          <Field label="모델 이름">
            <Input className={TEXT_CLASS} value={modelName} onChange={(e) => setModelName(e.target.value)} maxLength={255} />
          </Field>
          <Field label="작업 종류">
            <span className="relative block">
              <select className={cn(SELECT_CLASS, "appearance-none pr-9")} value={taskType} onChange={(e) => setTaskType(e.target.value)}>
                <option value="">고르세요</option>
                {taskTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            </span>
          </Field>
          <Field label="파이썬 판" optional hint="AAS 에 적혀 있으면 AAS 값이 먼저입니다.">
            <span className="relative block">
              <select className={cn(SELECT_CLASS, "appearance-none pr-9")} value={pyVer} onChange={(e) => setPyVer(e.target.value)}>
                <option value="">고르지 않음</option>
                <option value="3.9">3.9</option>
                <option value="3.12">3.12</option>
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            </span>
          </Field>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-[14.5px] font-semibold">
              모델 묶음 (.zip)
              <RequiredTag />
            </div>
            <FileDrop
              accept=".zip"
              compact
              file={bundle}
              onFile={setBundle}
              emptyText=".zip 을 끌어 놓거나 눌러서 고르세요"
              ariaLabel="모델 묶음 (.zip)"
            />
            <ul className="flex flex-wrap gap-1.5" aria-label="묶음에 들어갈 파일">
              {BUNDLE_CHIPS.map((c) => (
                <li key={c.text}>
                  <code
                    className={cn(
                      "rounded border border-[color:var(--reg-chip-bd)] bg-[color:var(--reg-chip-bg)] px-1.5 py-px text-[13px] text-foreground",
                      c.optional && "border-dashed",
                    )}
                  >
                    {c.text}
                  </code>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </StepCard>

      <StepCard n={3} title="등록 · 검사">
        {regError && <ErrorBox className="mb-3.5" title="등록하지 못했습니다" error={regError} />}
        <div className="flex items-center gap-6">
          <ul className="flex flex-1 flex-wrap gap-x-[18px] gap-y-2" aria-label="등록 조건">
            {checks.map((c) => (
              <CheckItem key={c.label} done={c.done} label={c.label} />
            ))}
          </ul>
          <Button
            disabled={!canRegister}
            onClick={register}
            className="h-11 rounded-[10px] border-[1.5px] border-primary px-[22px] text-[15.5px] font-semibold disabled:border-[color:var(--reg-dis-bd)] disabled:bg-[color:var(--reg-dis-bg)] disabled:text-[color:var(--reg-dis-fg)] disabled:opacity-100"
          >
            {submitting ? "등록하는 중…" : "등록"}
          </Button>
        </div>
        {reason}
      </StepCard>
    </div>
  )
}
