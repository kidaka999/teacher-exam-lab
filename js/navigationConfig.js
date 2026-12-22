export const NAVIGATION_ITEMS = Object.freeze([
  {id:"home",label:"หน้าหลัก",route:"dashboard",icon:"home",required:true},
  {id:"learning",label:"เรียนรู้",route:"vocab",icon:"book-open"},
  {id:"statistics",label:"สถิติ",route:"analytics",icon:"bar-chart-3"},
  {id:"settings",label:"ตั้งค่า",route:"settings",icon:"settings",required:true},
  {id:"profile",label:"โปรไฟล์",route:"profile",icon:"user-round"},
  {id:"practice",label:"ฝึกฝน",route:"exam",icon:"clipboard-check"}
]);

const ITEM_IDS = NAVIGATION_ITEMS.map(item=>item.id);
const REQUIRED_ITEMS = new Set(NAVIGATION_ITEMS.filter(item=>item.required).map(item=>item.id));
const DEFAULT_ENABLED = Object.freeze(Object.fromEntries(ITEM_IDS.map(id=>[id,true])));

export const DEFAULT_NAVIGATION_SETTINGS = Object.freeze({
  style:"vanilla",
  position:"top",
  capacity:6,
  enabled:DEFAULT_ENABLED,
  order:Object.freeze([...ITEM_IDS]),
  transparency:10,
  blur:16,
  border:true,
  shadow:45,
  cornerRadius:28,
  iconSize:22,
  labels:true,
  autoHide:false,
  adaptiveLayout:true
});

function boundedNumber(value,fallback,min,max){
  const number=Number(value);
  return Number.isFinite(number) ? Math.min(max,Math.max(min,Math.round(number))) : fallback;
}

export function normalizeNavigationSettings(value){
  const input=value && typeof value==="object" && !Array.isArray(value) ? value : {};
  const enabledInput=input.enabled && typeof input.enabled==="object" && !Array.isArray(input.enabled) ? input.enabled : {};
  const enabled={};
  for(const id of ITEM_IDS){
    enabled[id]=REQUIRED_ITEMS.has(id) || (typeof enabledInput[id]==="boolean" ? enabledInput[id] : DEFAULT_ENABLED[id]);
  }

  const orderInput=Array.isArray(input.order) ? input.order : [];
  const order=[...new Set(orderInput.filter(id=>ITEM_IDS.includes(id)))];
  for(const id of ITEM_IDS){
    if(!order.includes(id)) order.push(id);
  }

  return {
    style:input.style==="dock" ? "dock" : "vanilla",
    position:input.position==="bottom" ? "bottom" : "top",
    capacity:[4,5,6].includes(Number(input.capacity)) ? Number(input.capacity) : DEFAULT_NAVIGATION_SETTINGS.capacity,
    enabled,
    order,
    transparency:boundedNumber(input.transparency,DEFAULT_NAVIGATION_SETTINGS.transparency,0,100),
    blur:boundedNumber(input.blur,DEFAULT_NAVIGATION_SETTINGS.blur,0,30),
    border:typeof input.border==="boolean" ? input.border : DEFAULT_NAVIGATION_SETTINGS.border,
    shadow:boundedNumber(input.shadow,DEFAULT_NAVIGATION_SETTINGS.shadow,0,100),
    cornerRadius:boundedNumber(input.cornerRadius,DEFAULT_NAVIGATION_SETTINGS.cornerRadius,8,40),
    iconSize:boundedNumber(input.iconSize,DEFAULT_NAVIGATION_SETTINGS.iconSize,16,40),
    labels:typeof input.labels==="boolean" ? input.labels : DEFAULT_NAVIGATION_SETTINGS.labels,
    autoHide:typeof input.autoHide==="boolean" ? input.autoHide : DEFAULT_NAVIGATION_SETTINGS.autoHide,
    adaptiveLayout:typeof input.adaptiveLayout==="boolean" ? input.adaptiveLayout : DEFAULT_NAVIGATION_SETTINGS.adaptiveLayout
  };
}
