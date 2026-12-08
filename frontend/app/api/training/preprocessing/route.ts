import { execFile } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

import { getModel } from "@/lib/registry-data"

export const runtime = "nodejs"
const run = promisify(execFile)
const maxUploadBytes = 10 * 1024 * 1024
let running = false

export async function POST(request: Request) {
  const image = process.env.AIWORKS_CODEGEN_IMAGE
  if (!image) {
    return Response.json({ error: "서버에 AIWORKS_CODEGEN_IMAGE를 설정해 주세요." }, { status: 503 })
  }
  const origin = request.headers.get("origin")
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== request.headers.get("host"))) {
    return Response.json({ error: "같은 사이트에서 전처리를 실행해 주세요." }, { status: 403 })
  }
  const length = Number(request.headers.get("content-length"))
  if (!length || length > maxUploadBytes + 128 * 1024) {
    return Response.json({ error: "CSV는 최대 10MB까지 업로드할 수 있습니다." }, { status: 413 })
  }
  if (running) {
    return Response.json({ error: "다른 전처리 작업이 실행 중입니다. 완료 후 다시 시도해 주세요." }, { status: 409 })
  }
  running = true
  let directory: string | undefined
  try {
    const form = await request.formData()
    const file = form.get("file")
    const spec = form.get("spec")
    const modelId = form.get("modelId")
    const model = typeof modelId === "string" ? getModel(modelId) : undefined
    if (!model || !(file instanceof File) || !file.name.toLowerCase().endsWith(".csv")
      || !file.size || file.size > maxUploadBytes || typeof spec !== "string" || spec.length > 65_536) {
      return Response.json({ error: "AI 모델, CSV 파일, 모델 입력 명세 JSON을 확인해 주세요." }, { status: 400 })
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(spec.replace(/^\uFEFF/, ""))
      if (!parsed || typeof parsed !== "object" || !("columns" in parsed) || !Array.isArray(parsed.columns)) throw new Error()
    } catch {
      return Response.json({ error: "모델 입력 명세는 columns 배열을 포함한 JSON이어야 합니다." }, { status: 400 })
    }
    directory = await mkdtemp(path.join(tmpdir(), "aiworks-preprocessing-"))
    const input = path.join(directory, "input.csv")
    const specification = path.join(directory, "spec.json")
    const output = path.join(directory, "result")
    await Promise.all([
      writeFile(input, Buffer.from(await file.arrayBuffer())),
      writeFile(specification, JSON.stringify(parsed)),
    ])
    const args = [
      path.resolve(process.cwd(), "../services/preproecessing_agent/main.py"),
      input, "--spec", specification, "--task", model.task, "--output", output,
      "--codegen-image", image,
    ]
    const samplingRate = form.get("samplingRate")
    if (typeof samplingRate === "string" && samplingRate !== "") {
      const hz = Number(samplingRate)
      if (!Number.isFinite(hz) || hz <= 0) {
        return Response.json({ error: "실제 수집 주파수는 양수여야 합니다." }, { status: 400 })
      }
      const metadata = path.join(directory, "metadata.json")
      await writeFile(metadata, JSON.stringify({ sampling_rate_hz: hz }))
      args.push("--metadata", metadata)
    }
    const readResult = async (name: string) => {
      try {
        return JSON.parse(await readFile(path.join(output, name + ".json"), "utf8"))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
        throw error
      }
    }
    let failed = false
    try {
      await run(process.env.AIWORKS_PREPROCESSING_PYTHON || "python", args, {
        timeout: 20 * 60 * 1000, windowsHide: true,
      })
    } catch (error) {
      failed = true
      console.error("Preprocessing agent failed:", (error as NodeJS.ErrnoException).code)
    }
    const [profile, cleaning, plan, validation] = await Promise.all([
      readResult("initial_profile"), readResult("cleaning_log"),
      readResult("ai_preprocessing_plan"), readResult("validation_report"),
    ])
    if (failed && !validation) {
      return Response.json({ error: "전처리 에이전트 실행에 실패했습니다. 서버의 Python 환경과 모델 입력 명세를 확인해 주세요." }, { status: 502 })
    }
    return Response.json({
      columns: profile?.column_profiles?.map(({ column_name, sample_values }: { column_name: string; sample_values: unknown[] }) => ({
        name: column_name, values: sample_values.slice(0, 5),
      })) ?? null,
      cleaning,
      plan: plan?.summary ?? null,
      passed: !failed && validation?.passed === true,
      failedStage: validation?.passed === false ? validation.stage : undefined,
    })
  } catch {
    return Response.json({ error: "전처리 요청을 처리하지 못했습니다." }, { status: 500 })
  } finally {
    try {
      if (directory) await rm(directory, { recursive: true, force: true })
    } finally {
      running = false
    }
  }
}
