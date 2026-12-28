import path from "node:path"
import { fileURLToPath } from "node:url"

// 화면 자료의 출처: real(실제, 기본) | sample(견본 — 시험용). 빌드 때 박힌다 — 바꾸면 다시 짓는다.
// 기본값은 real: 합친 화면(동료 ver2 + 우리 추론 · 학습)은 목업을 쓰지 않는다(12-18 합침).
const dataSource = process.env.AIWORKS_DATA_SOURCE || 'real'
if (!['sample', 'real'].includes(dataSource)) {
  throw new Error(`AIWORKS_DATA_SOURCE 는 sample 또는 real 이어야 한다: ${dataSource}`)
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    AIWORKS_DATA_SOURCE: dataSource,
  },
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
  // 127.0.0.1 은 늘 허용한다(localhost 와 다른 출처로 쳐서 http://127.0.0.1:포트 로 열면 화면 고침(HMR)이 막힌다).
  allowedDevOrigins: ("127.0.0.1," + (process.env.AIWORKS_DEV_ORIGINS ?? ""))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
}

export default nextConfig
