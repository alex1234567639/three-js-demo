export interface InstrumentInfo {
  title: string;
  description: string;
}

const INSTRUMENT_INFO: Record<string, InstrumentInfo> = {
  Forklift_01: {
    title: "堆高機 01",
    description: "用於搬運棧板與大型物料的電動堆高機。",
  },
  Forklift_02: {
    title: "堆高機 02",
    description: "備用堆高機，可於主通道快速調度貨物。",
  },
  Generator_01: {
    title: "發電機 01",
    description: "工廠備援電力設備，停電時可維持關鍵區域運作。",
  },
  Generator_02: {
    title: "大型發電機",
    description: "高功率發電機組，供應主要產線與照明系統。",
  },
  Container_01: {
    title: "貨櫃 01",
    description: "存放原料與半成品的大型貨櫃。",
  },
  Container_02: {
    title: "貨櫃 02",
    description: "可移動式儲物貨櫃，便於物料分類管理。",
  },
  Locker_01: {
    title: "置物櫃 01",
    description: "員工個人物品與防護裝備存放櫃。",
  },
  Locker_02: {
    title: "置物櫃 02",
    description: "工具與文件收納櫃。",
  },
  Locker_03: {
    title: "置物櫃 03",
    description: "備用零件與耗材存放櫃。",
  },
  Locker_04: {
    title: "置物櫃 04",
    description: "清潔與維護用品存放櫃。",
  },
  Shelves_01: {
    title: "層架 01",
    description: "開放式層架，用於存放箱裝物料。",
  },
  Shelves_02: {
    title: "層架 02",
    description: "重型層架，可承受較大載重。",
  },
  Crate_01: {
    title: "木箱 01",
    description: "待出貨或待檢驗的物料木箱。",
  },
  Crate_03: {
    title: "木箱 03",
    description: "堆疊存放的標準尺寸木箱。",
  },
  Pallet_01: {
    title: "棧板 01",
    description: "標準物流棧板，方便堆高機搬運。",
  },
  Pallet_02: {
    title: "棧板 02",
    description: "已裝載物料的棧板。",
  },
  Sink_01: {
    title: "洗手台",
    description: "作業區域的清潔洗手設施。",
  },
  WC_01: {
    title: "衛浴設施",
    description: "員工休息區的衛浴空間。",
  },
  Chair_01: {
    title: "工作椅",
    description: "控制室或休息區使用的椅子。",
  },
  Ladder_01: {
    title: "梯子 01",
    description: "用於高處設備檢修與維護。",
  },
  Ladder_02: {
    title: "梯子 02",
    description: "可移動式梯子，方便倉儲區作業。",
  },
  Light_01: {
    title: "照明燈 01",
    description: "主要工作區域的照明設備。",
  },
  IndusLight_01: {
    title: "工業照明 01",
    description: "高亮度工業用照明燈具。",
  },
  Vent_01: {
    title: "通風口 01",
    description: "廠房通風與空氣循環設備。",
  },
  Pipes_01: {
    title: "管線 01",
    description: "工廠內部輸送管線系統。",
  },
  Sign_01: {
    title: "標示牌 01",
    description: "安全與方向指示標示。",
  },
  Cone_01: {
    title: "交通錐",
    description: "限制通行或標示危險區域。",
  },
  Sandbag_01: {
    title: "沙包",
    description: "用於固定物品或標示臨時區域。",
  },
};

const CATEGORY_DESCRIPTIONS: Array<{
  match: RegExp;
  title: (name: string) => string;
  description: string;
}> = [
  {
    match: /^Forklift_/,
    title: formatInstrumentName,
    description: "用於搬運棧板與物料的堆高機設備。",
  },
  {
    match: /^Generator_/,
    title: formatInstrumentName,
    description: "提供備援或主要電力的發電設備。",
  },
  {
    match: /^Locker_/,
    title: formatInstrumentName,
    description: "員工物品、工具或耗材的存放櫃。",
  },
  {
    match: /^Light_|^IndusLight_/,
    title: formatInstrumentName,
    description: "工廠照明設備，提供作業區域光源。",
  },
  {
    match: /^Pipes_/,
    title: formatInstrumentName,
    description: "連接各區域的工業管線。",
  },
  {
    match: /^WC_kit_|^WC_/,
    title: formatInstrumentName,
    description: "衛浴相關設施與設備。",
  },
  {
    match: /^Sign_/,
    title: formatInstrumentName,
    description: "安全、方向或區域標示牌。",
  },
  {
    match: /^Vent_/,
    title: formatInstrumentName,
    description: "通風與空氣循環設備。",
  },
  {
    match: /^Crate_|^Cube\.|^Cylinder\.|^Point/,
    title: formatInstrumentName,
    description: "存放工具、零件或物料的容器。",
  },
  {
    match: /^Container_/,
    title: formatInstrumentName,
    description: "大型物料或設備的存放貨櫃。",
  },
  {
    match: /^Plane\./,
    title: formatInstrumentName,
    description: "工作檯或平台設備。",
  },
];

export function formatInstrumentName(name: string) {
  return name
    .replace(/_/g, " ")
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getInstrumentInfo(name: string): InstrumentInfo {
  if (INSTRUMENT_INFO[name]) {
    return INSTRUMENT_INFO[name];
  }

  for (const category of CATEGORY_DESCRIPTIONS) {
    if (category.match.test(name)) {
      return {
        title: category.title(name),
        description: category.description,
      };
    }
  }

  const title = formatInstrumentName(name);
  return {
    title,
    description: `工廠場景中的 ${title} 設備。`,
  };
}
