// registry 0267: v1 에 단위 시험 틀이 없어 lib 의 순수 함수 시험만 돌리는 최소 설정(우리 화면 reg-v1 의 설정에서 globalSetup 을 뺌).
import path from "node:path"

import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname) },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts"],
  },
})
