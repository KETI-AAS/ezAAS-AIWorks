// 출처: develop 535096b frontend/lib/config.ts 그대로
// 서버 전용. AI Works front 가 읽는 서버 설정은 모두 이 파일에서만 읽는다.
// 이름과 로컬 예시 값은 저장소 루트 .env.example 에 있다(docs/GLOSSARY.md 의 서비스 이름과 같다).
// 브라우저 표시 값(NEXT_PUBLIC_*)만 lib/visibility.ts 에 따로 있다 — 빌드 때 박혀야 브라우저가 읽을 수 있기 때문이다.
//
// 값은 요청 때마다 읽는다. 주소를 바꾸면 front 를 다시 빌드하지 않고 재시작만 하면 된다.
// 운영(next start)에서 서비스 주소가 비면 서버가 뜰 때 멈춘다(instrumentation.ts → checkConfig).
// 개발(next dev)에서 RegistryEngine · DatasetEngine 주소가 비면 화면은 예시 데이터로 동작한다.
if (typeof window !== "undefined") {
  throw new Error("lib/config.ts 는 서버에서만 불러올 수 있다")
}

export const CONFIG_NAMES = {
  registryEngineUrl: "REGISTRY_ENGINE_URL",
  datasetEngineUrl: "DATASET_ENGINE_URL",
  deployEngineUrl: "DEPLOY_ENGINE_URL",
  deployEngineDevActorUserId: "DEPLOY_ENGINE_DEV_ACTOR_USER_ID",
  deployEngineBindings: "DEPLOY_ENGINE_BINDINGS",
  registryRelayToken: "AIWORKS_RELAY_TOKEN",
  sampleMode: "AIWORKS_SAMPLE_MODE",
  hubAasxUploads: "AIWORKS_HUB_AASX_UPLOADS",
} as const

/** 운영에서 꼭 있어야 하는 서비스 주소. */
const REQUIRED_IN_PRODUCTION = [
  CONFIG_NAMES.registryEngineUrl,
  CONFIG_NAMES.datasetEngineUrl,
  CONFIG_NAMES.deployEngineUrl,
] as const

export class ConfigError extends Error {
  constructor(name: string) {
    super(`${name} 가 설정되지 않았다 — 저장소 루트 .env 를 확인한다(이름은 .env.example).`)
    this.name = "ConfigError"
  }
}

function read(name: string): string | undefined {
  const v = process.env[name]?.trim()
  return v ? v : undefined
}

function readUrl(name: string): string | undefined {
  return read(name)?.replace(/\/+$/, "")
}

function requireUrl(name: string): string {
  const v = readUrl(name)
  if (!v) throw new ConfigError(name)
  return v
}

/** 운영 서버 실행 중인가(빌드 단계는 제외). 이때는 서비스 주소가 비면 안 된다. */
function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build"
}

/** 운영에서도 예시 데이터로 띄우는 시연 모드. 명시적으로 켰을 때만. */
function sampleModeAllowed(): boolean {
  return read(CONFIG_NAMES.sampleMode) === "1"
}

/** 서버가 뜰 때 한 번 부른다. 운영에서 빠진 주소가 있으면 이름을 모두 담아 던진다. */
export function checkConfig(): void {
  if (!isProductionRuntime() || sampleModeAllowed()) return
  const missing = REQUIRED_IN_PRODUCTION.filter((name) => !readUrl(name))
  if (missing.length > 0) {
    throw new Error(`운영 설정이 빠졌다: ${missing.join(", ")} — 저장소 루트 .env 를 확인한다(이름은 .env.example).`)
  }
}

// RegistryEngine (services/registry-engine): AAS 등록 · 카탈로그 · 모델 등록 · 입력 파일 받기.
export function isRegistryEngineLive(): boolean {
  return readUrl(CONFIG_NAMES.registryEngineUrl) !== undefined
}
export function registryEngineUrl(): string {
  return requireUrl(CONFIG_NAMES.registryEngineUrl)
}

// DatasetEngine (services/dataset-engine): 원천 데이터 수집 · 의미 매핑 · 전처리 · AI-Ready 데이터셋.
// 브라우저는 /api/dataset-engine 중계로만 부른다.
export function isDatasetEngineLive(): boolean {
  return readUrl(CONFIG_NAMES.datasetEngineUrl) !== undefined
}
export function datasetEngineUrl(): string {
  return requireUrl(CONFIG_NAMES.datasetEngineUrl)
}

// DeployEngine (별도 저장소 KETI-AAS/DeployEngine): 학습 · 추론 실행.
// localhost 는 IPv6(::1)로 풀려 닿지 않을 수 있어 .env.example 에는 숫자 주소(127.0.0.1)로 적는다.
export function deployEngineUrl(): string {
  return requireUrl(CONFIG_NAMES.deployEngineUrl)
}

// 없으면 undefined. 이때는 머리글을 붙이지 않아 DeployEngine 이 400 request.invalid 로 알려 준다.
export function deployEngineDevActorUserId(): string | undefined {
  return read(CONFIG_NAMES.deployEngineDevActorUserId)
}

// 등록 서비스와 나누는 서버 사이 비밀(0279). 값은 사람만 서버 환경에 넣는다. 없으면 undefined — 서비스 쪽도 비어 있어야(검사 꺼짐) 닿는다.
export function registryRelayToken(): string | undefined {
  return read(CONFIG_NAMES.registryRelayToken)
}

// 화면 모델 id → DeployEngine 모델 버전 · 묶음 번호(JSON). 해석은 lib/deploy-engine/bindings.ts.
export function deployEngineBindingsJson(): string | undefined {
  return read(CONFIG_NAMES.deployEngineBindings)
}

// Hub 항목 번호 → 먼저 올려 둔 AASX 의 지문(쓰기 6). 「번호:지문[,번호:지문…]」 글을 그대로 준다. 해석 · 검사는 lib/registry/hub-aasx-uploads.ts.
// 없으면 undefined — 이때 등록 요청은 바뀌지 않는다.
export function hubAasxUploadsRaw(): string | undefined {
  return read(CONFIG_NAMES.hubAasxUploads)
}
