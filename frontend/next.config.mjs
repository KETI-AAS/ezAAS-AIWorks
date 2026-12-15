import path from "node:path"
import { fileURLToPath } from "node:url"

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 상위 폴더(예: 홈 디렉터리)의 lockfile 때문에 작업 루트를 잘못 잡지 않도록 frontend 폴더로 고정
  turbopack: {
    root: path.dirname(fileURLToPath(import.meta.url)),
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // 개발 서버(pnpm dev)를 localhost 말고 내부망 주소로 열 때, 그 주소에서 오는 개발용 자원(/_next/…) 요청을 허용한다.
  // 값은 저장소 루트 .env 의 AIWORKS_DEV_ORIGINS(쉼표로 여러 개). 운영 빌드(next start)에는 영향이 없다.
  allowedDevOrigins: (process.env.AIWORKS_DEV_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
}

export default nextConfig
