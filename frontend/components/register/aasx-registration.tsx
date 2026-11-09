"use client"

import { useRef, useState } from "react"

import { RegistrationResult } from "@/components/register/registration-result"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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

type Preview = { kind: "none" } | { kind: "loading" } | { kind: "ok"; data: AasxUploaded } | { kind: "error"; error: RegError }

const SELECT_CLASS = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  )
}

function ErrorBox({ title, error }: { title: string; error: RegError }) {
  return (
    <Alert variant="destructive" data-testid="reg-error">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {error.message} <code>({error.code})</code>
      </AlertDescription>
    </Alert>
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
    <div className="rounded-lg border border-border p-4" data-testid="aasx-preview">
      <h3 className="text-sm font-semibold">미리 보기 — 아직 등록되지 않았습니다</h3>
      <dl className="mt-2 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-border py-1.5 last:border-0">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-all text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {data.dataset.notes.length > 0 && <p className="mt-2 text-sm">알림: {data.dataset.notes.join(" · ")}</p>}
      {data.skipped.length > 0 && (
        <p className="mt-1 text-sm text-muted-foreground">명판에서 옮기지 못한 요소 {data.skipped.length}개</p>
      )}
    </div>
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

  return (
    <div className="flex flex-col gap-6" data-testid="aasx-registration">
      <Field label="AASX 파일 (.aasx)" hint="고르면 바로 검사하고 미리 봅니다. 등록은 아래 「등록」을 눌러야 됩니다.">
        <Input type="file" accept=".aasx" disabled={!!result} onChange={(e) => void pickAasx(e.target.files?.[0] ?? null)} />
      </Field>
      {preview.kind === "loading" && <p className="text-sm text-muted-foreground">AASX 를 검사하는 중…</p>}
      {preview.kind === "ok" && <PreviewBox data={preview.data} />}
      {preview.kind === "error" && <ErrorBox title="AASX 를 등록할 수 없습니다" error={preview.error} />}

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="모델 이름 (필수)">
          <Input value={modelName} onChange={(e) => setModelName(e.target.value)} maxLength={255} />
        </Field>
        <Field label="작업 종류 (필수)">
          <select className={SELECT_CLASS} value={taskType} onChange={(e) => setTaskType(e.target.value)}>
            <option value="">고르세요</option>
            {taskTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="파이썬 판 (선택)" hint="AAS 에 적혀 있으면 AAS 값이 먼저입니다.">
          <select className={SELECT_CLASS} value={pyVer} onChange={(e) => setPyVer(e.target.value)}>
            <option value="">고르지 않음</option>
            <option value="3.9">3.9</option>
            <option value="3.12">3.12</option>
          </select>
        </Field>
        <Field
          label="모델 묶음 (.zip)"
          hint="model/ · reference/input.json · reference/output.json · (선택) entry.py · requirements.txt"
        >
          <Input type="file" accept=".zip" disabled={!!result} onChange={(e) => setBundle(e.target.files?.[0] ?? null)} />
        </Field>
      </div>

      {regError && <ErrorBox title="등록하지 못했습니다" error={regError} />}
      {!result && (
        <div>
          <Button disabled={!canRegister} onClick={register}>
            {submitting ? "등록하는 중…" : "등록"}
          </Button>
        </div>
      )}
      {result && <RegistrationResult result={result} />}
    </div>
  )
}
