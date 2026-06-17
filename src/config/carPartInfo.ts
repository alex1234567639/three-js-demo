export interface CarPartInfo {
  id: string;
  /** 對應 GLB 場景中的節點名稱 */
  rootName: string;
  title: string;
  description: string;
}

export const CAR_PARTS: CarPartInfo[] = [
  {
    id: "door-left",
    rootName: "BodyDoorLColor1",
    title: "左側車門",
    description:
      "左前車門外殼，採用 Carmine 紅色烤漆。包含車窗、後視鏡、門把及內裝面板。",
  },
  {
    id: "door-right",
    rootName: "BodyDoorRColor1",
    title: "右側車門",
    description:
      "右前車門外殼，採用 Carmine 紅色烤漆。包含車窗、後視鏡、門把及內裝面板。",
  },
  {
    id: "hood",
    rootName: "BodyHood",
    title: "引擎蓋",
    description:
      "前引擎蓋總成，含進氣格柵、頭燈組及內部結構。掀開後可檢視動力系統。",
  },
  {
    id: "engine",
    rootName: "Engine",
    title: "引擎",
    description: "概念跑車動力核心，採用精密的機械結構設計，展現高性能工程美學。",
  },
  {
    id: "headlights",
    rootName: "BodyHeadlights",
    title: "頭燈",
    description: "前照燈組，採用現代 LED 設計語彙，提供強烈的品牌識別與照明效果。",
  },
  {
    id: "taillights",
    rootName: "BodyTaillights",
    title: "尾燈",
    description: "後方煞車燈組，與車尾線條一體成型，強調速度感與科技感。",
  },
  {
    id: "windshield",
    rootName: "BodyWindshield",
    title: "擋風玻璃",
    description: "全景擋風玻璃，搭配雨刷及密封膠條，提供寬闊的前方視野。",
  },
  {
    id: "steering",
    rootName: "InteriorSteeringBase",
    title: "方向盤",
    description:
      "運動化三幅方向盤，整合儀表板及操縱桿，內裝採 Carmine 紅色點綴。",
  },
  {
    id: "seats",
    rootName: "InteriorSeatsColor1",
    title: "賽車座椅",
    description: "桶型賽車座椅，提供側向支撐。採雙色內裝搭配，強調駕駛專注感。",
  },
  {
    id: "wheel-fl",
    rootName: "WheelFrontL",
    title: "左前輪",
    description: "前輪總成含輪框、碟盤、來令片及輪胎，採用雙色輪圈設計。",
  },
  {
    id: "wheel-fr",
    rootName: "WheelFrontR",
    title: "右前輪",
    description: "前輪總成含輪框、碟盤、來令片及輪胎，採用雙色輪圈設計。",
  },
  {
    id: "wheel-rl",
    rootName: "WheelRearL",
    title: "左後輪",
    description: "後輪總成含輪框、碟盤、來令片及輪胎，負責傳遞動力至路面。",
  },
  {
    id: "wheel-rr",
    rootName: "WheelRearR",
    title: "右後輪",
    description: "後輪總成含輪框、碟盤、來令片及輪胎，負責傳遞動力至路面。",
  },
  {
    id: "rear",
    rootName: "BodyRearPanelsColor1",
    title: "車尾",
    description: "車尾面板總成，含後窗、尾燈、方向燈及車牌區域。",
  },
];

export const CAR_PART_MAP = new Map(
  CAR_PARTS.map((part) => [part.rootName, part])
);
