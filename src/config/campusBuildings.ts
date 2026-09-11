export interface CampusBuilding {
  id: string;
  name: string;
  description: string;
  /** 經度 */
  longitude: number;
  /** 緯度 */
  latitude: number;
  /** 相對地面高度（公尺） */
  height: number;
  /** 盒狀示意尺寸（公尺） */
  dimensions: { width: number; depth: number; height: number };
  /** 進入室內後載入的 GLB */
  interiorModelUrl: string;
  color: string;
}

/**
 * 示範用校園／園區建物。
 * 座標大致放在台中科博館附近，方便與現有「科博館數位展間」室內模型對應。
 */
export const CAMPUS_BUILDINGS: CampusBuilding[] = [
  {
    id: "museum",
    name: "數位展間",
    description: "點擊進入第一人稱室內導覽（科博館 GLB）",
    longitude: 120.6665,
    latitude: 24.1578,
    height: 0,
    dimensions: { width: 48, depth: 36, height: 18 },
    interiorModelUrl: encodeURI("/models/科博館數位展間.glb"),
    color: "#3b82f6",
  },
];

export function getCampusBuilding(id: string) {
  return CAMPUS_BUILDINGS.find((b) => b.id === id) ?? null;
}
