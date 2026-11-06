/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // 개발 서버는 이 목록 밖 출처의 개발용 자원을 막는다. 없으면 127.0.0.1 로 연 화면이 동작하지 않는다.
  allowedDevOrigins: ["127.0.0.1"],
}

export default nextConfig
