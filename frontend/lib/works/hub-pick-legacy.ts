/**
 * 임시 다리. 등록 2~4단계는 아직 ver2 견본 꼴(HubInstance)을 먹는다.
 * 2단계가 PickedHub 를 직접 받게 되면 이 파일째 지운다.
 */
import type { HubInstance } from "@/lib/data-source/contract"
import type { PickedHub } from "@/lib/works/hub-pick"

export function legacyInstanceOf(picked: PickedHub, instances: HubInstance[]): HubInstance | undefined {
  return instances.find((instance) => instance.id === picked.item.aas_id_short)
}
