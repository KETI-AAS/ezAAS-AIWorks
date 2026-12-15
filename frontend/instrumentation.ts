// 서버가 뜰 때 한 번 불린다. 운영에서 빠진 설정이 있으면 여기서 멈춰, 화면이 조용히 예시 데이터로 뜨지 않게 한다.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const { checkConfig } = await import("@/lib/config")
  checkConfig()
}
