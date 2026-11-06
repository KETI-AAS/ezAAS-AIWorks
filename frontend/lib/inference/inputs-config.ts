// 서버 전용. 입력 파일 서비스 주소.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/inputs-config.ts 는 서버에서만 불러올 수 있다")
}

export function registryInputsUrl(): string {
  const raw = process.env.REGISTRY_INPUTS_URL?.trim() || "http://127.0.0.1:8101"
  return raw.replace(/\/+$/, "")
}
