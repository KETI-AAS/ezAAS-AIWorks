/**
 * 화면 자료의 입구. app 아래 page.tsx 만 부른다.
 *
 * AIWORKS_DATA_SOURCE=sample(기본) | real — next.config.mjs 가 빌드 때 박는다.
 */
import type { DataSource } from "./contract"

export async function dataSource(): Promise<DataSource> {
  if (process.env.AIWORKS_DATA_SOURCE === "real") return (await import("./real")).real
  return (await import("./sample")).sample
}
