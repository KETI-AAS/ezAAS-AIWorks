/** @type {import('next').NextConfig} */
const nextConfig = {
  // 형 오류가 있으면 빌드가 멈춘다. true 로 두면 tsc 오류가 빌드를 지나쳐 묻힌다.
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  // 개발 서버는 이 목록 밖 출처의 개발용 자원을 막는다. 없으면 127.0.0.1 로 연 화면이 동작하지 않는다.
  allowedDevOrigins: ["127.0.0.1"],
}

export default nextConfig
