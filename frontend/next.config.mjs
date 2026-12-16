// 화면 자료의 출처: sample(견본, 기본) | real(실제). 빌드 때 박힌다 — 바꾸면 다시 짓는다.
const dataSource = process.env.AIWORKS_DATA_SOURCE || 'sample'
if (!['sample', 'real'].includes(dataSource)) {
  throw new Error(`AIWORKS_DATA_SOURCE 는 sample 또는 real 이어야 한다: ${dataSource}`)
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    AIWORKS_DATA_SOURCE: dataSource,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
