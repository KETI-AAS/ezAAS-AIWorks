// 화면 모델 → DeployEngine 모델 버전 · 묶음 번호. 올린 판(reg-<판>)은 등록 서비스 행에서 만든다(lib/registry/deploy-target.ts).
export type Binding = { versionId: number; compositionId: number }
