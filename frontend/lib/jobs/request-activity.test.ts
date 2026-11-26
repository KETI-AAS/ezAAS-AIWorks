import { expect, test } from "vitest"

import { parseSaved } from "@/lib/jobs/activity-store"

import type { BackgroundJob } from "@/lib/background-jobs"
import {
  interruptedOf,
  registrationResultHref,
  requestActivityId,
  settleRegister,
  settleTrainRegister,
  settleUpload,
  trackRequest,
  trainRunActivityId,
  trainRunHref,
  trainRunTitle,
  type RequestActivity,
} from "@/lib/jobs/request-activity"
import type { Registered, RegisteredTrain } from "@/lib/register/client"

const registered = { ai_model_version_id: 22 } as Registered
const err = { ok: false as const, error: { status: 503, code: "registration.service_unreachable", message: "서버에 연결하지 못했습니다." } }

function recorder() {
  const seen: RequestActivity[] = []
  let t = 1000
  return { seen, deps: { upsert: (a: RequestActivity) => void seen.push(a), now: () => (t += 10) } }
}

test("trackRequest: 시작하면 올리는 중(breaksOnLeave)으로 올리고, 끝나면 응답이 정한 끝 상태 · 결과 주소로 바꾸며 응답을 그대로 돌려준다", async () => {
  const { seen, deps } = recorder()
  const out = await trackRequest(deps, {
    id: "register-x",
    type: "register",
    title: "모터 모델",
    breaksOnLeave: true,
    run: async () => ({ ok: true as const, data: registered }),
    settle: (r) => settleRegister("모터 모델", r),
  })
  expect(out).toEqual({ ok: true, data: registered })
  expect(seen).toHaveLength(2)
  expect(seen[0]).toMatchObject({ id: "register-x", type: "register", status: "running", title: "모터 모델", startedAt: 1010, breaksOnLeave: true })
  expect(seen[1]).toMatchObject({ status: "completed", title: "모터 모델 · 버전 22", href: "/register/result/22", startedAt: 1010, breaksOnLeave: false })
  expect(seen[1].silent).toBeUndefined()
})

test("trackRequest: 요청이 던지면 실패로 끝내고 다시 던진다 — 올리는 중 표시가 남지 않는다", async () => {
  const { seen, deps } = recorder()
  await expect(
    trackRequest(deps, {
      id: "upload-x",
      type: "upload",
      title: "a.csv",
      breaksOnLeave: true,
      run: async () => {
        throw new Error("boom")
      },
      settle: () => ({ status: "completed" }),
    }),
  ).rejects.toThrow("boom")
  expect(seen.map((a) => a.status)).toEqual(["running", "failed"])
  expect(seen[1].breaksOnLeave).toBe(false)
})

test("끝 상태: 등록 · 학습 결과 등록은 성공이면 등록 결과 주소(판 번호), 실패면 서비스 문구 · 주소 없음 / 학습 잡 열쇠 · 제목 · 주소는 엔진 목록의 줄과 같다", () => {
  expect(settleRegister("m", { ok: true, data: registered })).toEqual({ status: "completed", title: "m · 버전 22", href: "/register/result/22" })
  expect(settleRegister("m", err)).toEqual({ status: "failed", title: "m · 서버에 연결하지 못했습니다." })
  expect(settleTrainRegister("t", { ok: true, data: { ai_model_version_id: 9, state: "created" } as RegisteredTrain })).toMatchObject({ status: "completed", href: "/register/result/9" })
  expect(settleTrainRegister("t", err).href).toBeUndefined()
  expect(registrationResultHref(7)).toBe("/register/result/7")
  expect([trainRunActivityId(5), trainRunTitle(3, 5), trainRunTitle(null, 5), trainRunHref(5)]).toEqual(["train-5", "학습 · 버전 3 · 작업 5", "학습 · 작업 5", "/training/runs/5"])
  expect(requestActivityId("upload", 36, "x")).toBe("upload-10-x")
})

test("파일 올리기 끝: 화면이 있으면 알림 없이 끝내고, 올리는 사이 떠났으면 올리기까지만 끝났다고 알려 추론 화면으로 보낸다", () => {
  const ok = { ok: true as const, storageObjectId: 4 }
  const bad = { ok: false as const, code: "upload.network", message: "파일을 올리지 못했습니다." }
  expect(settleUpload("a.csv", ok, true, "/models/m/deploy")).toEqual({ status: "completed", silent: true })
  expect(settleUpload("a.csv", bad, true, "/models/m/deploy")).toMatchObject({ status: "failed", silent: true })
  expect(settleUpload("a.csv", ok, false, "/models/m/deploy")).toMatchObject({ status: "completed", href: "/models/m/deploy" })
  expect(settleUpload("a.csv", ok, false, "/models/m/deploy").silent).toBeUndefined()
  expect(settleUpload("a.csv", ok, false, "/models/m/deploy").title).toContain("올리기까지만 끝났습니다")
  expect(settleUpload("a.csv", bad, false, "/models/m/deploy")).toMatchObject({ status: "failed", href: "/models/m/deploy" })
})

test("새로고침이 끊은 일: 저장해 둔 줄 중 요청 몫의 진행 중만 「끊김」 대상이다 (엔진 · 서빙 몫과 끝난 줄은 그대로)", () => {
  const job = (id: string, type: BackgroundJob["type"], status: BackgroundJob["status"]): BackgroundJob => ({ id, type, status, title: id, updatedAt: 1 })
  const jobs = [
    job("register-a", "register", "running"),
    job("upload-b", "upload", "running"),
    job("train-register-c", "train-register", "running"),
    job("train-5", "training", "running"),
    job("serving-2", "serving", "running"),
    job("register-d", "register", "completed"),
  ]
  expect(interruptedOf(jobs).map((j) => j.id)).toEqual(["register-a", "upload-b", "train-register-c"])
})

test("stopsOnNavigate: 올리는 중에 켜지고 끝나면 꺼지며, 저장해 둔 줄에서도 되살아난다", async () => {
  const { seen, deps } = recorder()
  await trackRequest(deps, {
    id: "upload-x", type: "upload", title: "a.csv", breaksOnLeave: true, stopsOnNavigate: true,
    run: async () => 1, settle: () => ({ status: "completed" }),
  })
  expect(seen[0]).toMatchObject({ breaksOnLeave: true, stopsOnNavigate: true })
  expect(seen[1]).toMatchObject({ breaksOnLeave: false, stopsOnNavigate: false })
  const saved = parseSaved(JSON.stringify({ jobs: [{ id: "u", type: "upload", status: "running", title: "a", updatedAt: 1, breaksOnLeave: true, stopsOnNavigate: true }], unread: 0 }))
  expect(saved?.jobs[0]).toMatchObject({ breaksOnLeave: true, stopsOnNavigate: true })
})
