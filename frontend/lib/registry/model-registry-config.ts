// 서버 전용. 모델 등록 서비스 주소.
if (typeof window !== "undefined") {
  throw new Error("lib/registry/model-registry-config.ts 는 서버에서만 불러올 수 있다")
}

export function registryModelRegistryUrl(): string {
  const raw = process.env.REGISTRY_MODEL_REGISTRY_URL?.trim() || "http://127.0.0.1:8102"
  return raw.replace(/\/+$/, "")
}
