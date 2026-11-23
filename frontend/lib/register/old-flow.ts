// 옛 등록 세 단계에서 「등록」을 켜는 조건과 진짜 요청 몸통. React 없음.
// 진짜 길(registerModel)은 AASX 의 sha256 · 모델 이름 · 작업 종류 · 파이썬 판 · 모델 묶음(.zip) 만 받는다.
import type { AasxSource, RegisterInput } from "@/lib/register/client"
import { HUB_REGISTER_REASON } from "@/lib/register/hub-view"

// 모델 묶음(.zip)을 받을 수 있는 옛 「모델 자산 유형」. 그 밖의 유형(가중치 · 체크포인트 · 런타임 · 컨테이너 · 외부 참조)은 진짜 길이 못 받는다.
export const ZIP_ASSET_TYPES = ["package", "adapter", "graph"] as const

export type GateInput = {
  source: "aasx" | "sample" | "hub" | null
  aasxSha256: string | null
  hubKey?: string | null // 허브에서 가져온 인스턴스 키. 있으면 서비스가 Hub 에서 AASX 를 받아 등록한다
  assetType: string
  assetLabel: string
  fileName: string | null
  title: string
  task: string
}

export type Gate = { ok: true } | { ok: false; reason: string }

export const SAMPLE_REASON = "견본은 등록할 수 없음 — AASX 를 올리세요."

export function registerGate(i: GateInput): Gate {
  if (i.source === "sample") return { ok: false, reason: SAMPLE_REASON }
  if (i.source === "hub" && !i.hubKey) return { ok: false, reason: HUB_REGISTER_REASON }
  if (i.source !== "hub" && (i.source !== "aasx" || !i.aasxSha256)) return { ok: false, reason: "AASX 를 올려야 등록할 수 있습니다." }
  if (!(ZIP_ASSET_TYPES as readonly string[]).includes(i.assetType)) {
    return {
      ok: false,
      reason: `「${i.assetLabel}」 유형은 아직 등록하지 못합니다 — .zip 으로 올리는 모델 패키지 · 어댑터 · 실행 그래프를 고르세요.`,
    }
  }
  if (!i.fileName || !i.fileName.toLowerCase().endsWith(".zip")) return { ok: false, reason: "모델 파일은 .zip 만 등록할 수 있습니다." }
  if (!i.title.trim() || !i.task) return { ok: false, reason: "모델 제목과 적용 Task 가 있어야 등록할 수 있습니다." }
  return { ok: true }
}

// 옛 칸의 값 → 진짜 요청 몸통.
// AASX 출처는 올린 AASX(aasxSha256) 또는 허브 인스턴스 키(hubInstanceKey) 중 정확히 하나.
export function toRegisterInput(i: AasxSource & { title: string; task: string; pythonVersion: string; bundle: File }): RegisterInput {
  const common = { modelName: i.title, taskType: i.task, pythonVersion: i.pythonVersion, bundle: i.bundle }
  return i.hubInstanceKey !== undefined ? { ...common, hubInstanceKey: i.hubInstanceKey } : { ...common, aasxSha256: i.aasxSha256 }
}
