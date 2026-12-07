// 데이터셋 파일 먼저 올리기 → 등록 순서(가짜 부름). 못 보는 것: 실제 서비스 응답 모양(끝 시험이 본다).
import { describe, expect, it } from "vitest"

import type { DatasetUpload, RegResult, Registered } from "@/lib/register/client"
import { DATASET_UPLOAD_FAILED, uploadThenRegister } from "@/lib/register/upload-then-register"

const file = new File(["a,b\n1,2\n"], "학습.csv", { type: "text/csv" })
const uploaded: DatasetUpload = { sha256: "a".repeat(64), sizeBytes: 8, fileName: "학습.csv", format: "csv", storageObjectId: 7 }
const registered = { ai_model_version_id: 3 } as Registered

describe("데이터셋 파일 먼저 올리기", () => {
  it("올리기가 먼저, 그 지문을 실어 등록이 두 번째로 간다", async () => {
    const calls: string[] = []
    const r = await uploadThenRegister(
      file,
      async (sha) => {
        calls.push(`register:${sha}`)
        return { ok: true, data: registered }
      },
      async () => {
        calls.push("upload")
        return { ok: true, data: uploaded }
      },
    )
    expect(calls).toEqual(["upload", `register:${"a".repeat(64)}`])
    expect(r).toEqual({ ok: true, data: registered })
  })

  it("올리기가 실패하면 등록 요청은 보내지 않고 서비스가 준 까닭을 앞말 뒤에 그대로 보인다", async () => {
    let registerCalled = false
    const r: RegResult<Registered> = await uploadThenRegister(
      file,
      async () => {
        registerCalled = true
        return { ok: true, data: registered }
      },
      async () => ({ ok: false, error: { status: 413, code: "registration.dataset_too_large", message: "파일이 너무 큽니다" } }),
    )
    expect(registerCalled).toBe(false)
    expect(r).toEqual({ ok: false, error: { status: 413, code: "registration.dataset_too_large", message: `${DATASET_UPLOAD_FAILED} — 파일이 너무 큽니다` } })
  })

  it("파일이 없으면 올리지 않고 지금처럼 등록만 보낸다", async () => {
    let uploadCalled = false
    const r = await uploadThenRegister(
      null,
      async (sha) => ({ ok: sha === undefined, data: registered }) as RegResult<Registered>,
      async () => {
        uploadCalled = true
        return { ok: true, data: uploaded }
      },
    )
    expect(uploadCalled).toBe(false)
    expect(r.ok).toBe(true)
  })
})
