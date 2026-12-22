import { normalizeNavigationSettings } from "./navigationConfig.js";

const KEYS = {profile:"tel_profile_v1",history:"tel_history_v1",adaptive:"tel_adaptive_v1",settings:"tel_settings_v1",navigation:"tel_navigation_v1"};
const DEFAULT_PROFILE_ID = "profile-default";
const VALID_ITEM_TYPES = new Set(["vocabulary","question"]);
const VALID_FONT_SIZES = new Set(["small","medium","large","extraLarge"]);
const VALID_COLOR_THEMES = new Set([
  "default",
  "lavender",
  "sage",
  "rose",
  "peach",
  "cherry-burgundy",
  "ocean-mist",
  "monochrome",
  "pure-monochrome",
  "midnight-indigo",
  "mocha-espresso",
  "butter-honey",
  "matcha-olive",
  "christmas",
  "candy-crush",
  "amethyst-dream"
]);
const DEFAULT_SETTINGS = Object.freeze({fontSize:"medium",colorTheme:"default"});

const read = (key,fallback) => { try { const value=localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const write = (key,value) => { localStorage.setItem(key,JSON.stringify(value)); };
const emptyAdaptiveStore = () => ({version:1,users:{},recentSelection:{}});

function ensureAdaptiveStore(){
  const raw = read(KEYS.adaptive,null);
  if(!raw || typeof raw !== "object") return emptyAdaptiveStore();
  return {
    version: raw.version || 1,
    users: raw.users && typeof raw.users === "object" ? raw.users : {},
    recentSelection: raw.recentSelection && typeof raw.recentSelection === "object" ? raw.recentSelection : {}
  };
}

function ensureUserBucket(store, profileId){
  const uid = profileId || DEFAULT_PROFILE_ID;
  if(!store.users[uid] || typeof store.users[uid] !== "object"){
    store.users[uid] = {vocabulary:{},question:{}};
  }
  if(!store.users[uid].vocabulary || typeof store.users[uid].vocabulary !== "object") store.users[uid].vocabulary = {};
  if(!store.users[uid].question || typeof store.users[uid].question !== "object") store.users[uid].question = {};
  return store.users[uid];
}

function safeItemType(itemType){
  if(!VALID_ITEM_TYPES.has(itemType)) throw new Error(`Invalid itemType: ${itemType}`);
  return itemType;
}

function validateProfileId(profileId){
  if(typeof profileId !== "string" || !profileId.trim()){
    throw new Error("ต้องระบุ profileId เพื่อจัดการการตั้งค่า");
  }
}

function normalizeSettings(settings){
  const value = settings && typeof settings === "object" ? settings : {};
  return {
    fontSize: VALID_FONT_SIZES.has(value.fontSize) ? value.fontSize : DEFAULT_SETTINGS.fontSize,
    colorTheme: VALID_COLOR_THEMES.has(value.colorTheme) ? value.colorTheme : DEFAULT_SETTINGS.colorTheme
  };
}

export const storage = {
  getProfile(){
    const profile = read(KEYS.profile,{id:DEFAULT_PROFILE_ID,name:"ผู้เข้าสอบ",goal:"เตรียมสอบครูผู้ช่วย ภาค ก"});
    return {...profile, id: profile.id || DEFAULT_PROFILE_ID};
  },
  getActiveProfileId(){ return this.getProfile().id || DEFAULT_PROFILE_ID; },
  saveProfile(profile){
    const current = this.getProfile();
    write(KEYS.profile,{...current,...profile,id:profile.id || current.id || DEFAULT_PROFILE_ID});
  },
  getSettings(profileId = this.getActiveProfileId()){
    validateProfileId(profileId);
    const stored = read(KEYS.settings,{});
    const settingsByProfile = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
    return normalizeSettings(Object.prototype.hasOwnProperty.call(settingsByProfile,profileId) ? settingsByProfile[profileId] : DEFAULT_SETTINGS);
  },
  saveSettings(profileId,settings){
    validateProfileId(profileId);
    if(!settings || typeof settings !== "object"){
      throw new Error("การตั้งค่าที่บันทึกไม่ถูกต้อง");
    }
    if(!VALID_FONT_SIZES.has(settings.fontSize) || !VALID_COLOR_THEMES.has(settings.colorTheme)){
      throw new Error("ค่าขนาดตัวอักษรหรือธีมสีไม่ถูกต้อง");
    }
    const stored = read(KEYS.settings,{});
    const settingsByProfile = stored && typeof stored === "object" && !Array.isArray(stored)
      ? Object.assign(Object.create(null),stored)
      : Object.create(null);
    const savedSettings = normalizeSettings(settings);
    settingsByProfile[profileId] = savedSettings;
    write(KEYS.settings,settingsByProfile);
    return savedSettings;
  },
  getNavigationSettings(){
    return normalizeNavigationSettings(read(KEYS.navigation,{}));
  },
  saveNavigationSettings(settings){
    const savedSettings=normalizeNavigationSettings(settings);
    write(KEYS.navigation,savedSettings);
    return savedSettings;
  },
  getHistory(){ return read(KEYS.history,[]); },
  saveAttempt(attempt){ const history=this.getHistory(); history.unshift(attempt); write(KEYS.history,history); },
  getAdaptiveStore(){ return ensureAdaptiveStore(); },
  getAdaptiveRecords(itemType, profileId){
    const type = safeItemType(itemType);
    const uid = profileId || this.getActiveProfileId();
    const store = ensureAdaptiveStore();
    const bucket = store.users[uid] && store.users[uid][type];
    return bucket && typeof bucket === "object" ? {...bucket} : {};
  },
  getAllAdaptiveRecords(profileId){
    const uid = profileId || this.getActiveProfileId();
    return {
      vocabulary: this.getAdaptiveRecords("vocabulary", uid),
      question: this.getAdaptiveRecords("question", uid)
    };
  },
  saveAdaptiveRecord(record, profileId){
    if(!record || !record.itemId) return null;
    const type = safeItemType(record.itemType);
    const uid = profileId || record.profileId || record.userId || this.getActiveProfileId();
    const store = ensureAdaptiveStore();
    const bucket = ensureUserBucket(store, uid);
    const saved = {...record, userId: uid, profileId: uid, itemType: type};
    bucket[type][record.itemId] = saved;
    write(KEYS.adaptive, store);
    return saved;
  },
  saveAdaptiveRecordsBatch(records, profileId){
    if(!Array.isArray(records) || !records.length) return [];
    const uid = profileId || this.getActiveProfileId();
    const store = ensureAdaptiveStore();
    const savedList = [];
    for(const record of records){
      if(!record || !record.itemId) continue;
      const type = safeItemType(record.itemType);
      const recordUid = profileId || record.profileId || record.userId || uid;
      const bucket = ensureUserBucket(store, recordUid);
      const saved = {...record, userId: recordUid, profileId: recordUid, itemType: type};
      bucket[type][record.itemId] = saved;
      savedList.push(saved);
    }
    write(KEYS.adaptive, store);
    return savedList;
  },
  getRecentSelection(itemType, profileId){
    const type = safeItemType(itemType);
    const uid = profileId || this.getActiveProfileId();
    const store = ensureAdaptiveStore();
    const list = store.recentSelection[uid] && store.recentSelection[uid][type];
    return Array.isArray(list) ? [...list] : [];
  },
  saveRecentSelection(itemType, itemIds, profileId){
    const type = safeItemType(itemType);
    const uid = profileId || this.getActiveProfileId();
    const store = ensureAdaptiveStore();
    if(!store.recentSelection[uid] || typeof store.recentSelection[uid] !== "object"){
      store.recentSelection[uid] = {vocabulary:[],question:[]};
    }
    const unique = [...new Set((Array.isArray(itemIds) ? itemIds : []).filter(Boolean))];
    store.recentSelection[uid][type] = unique.slice(0, 60);
    write(KEYS.adaptive, store);
  },
  replaceAll(data){
    if(data.profile) this.saveProfile(data.profile);
    if(Array.isArray(data.history)) write(KEYS.history,data.history);
    if(data.adaptive && typeof data.adaptive === "object") write(KEYS.adaptive,data.adaptive);
  },
  exportAll(){
    return {
      app:"Teacher Exam Lab",
      version:2,
      exportedAt:new Date().toISOString(),
      profile:this.getProfile(),
      history:this.getHistory(),
      adaptive:ensureAdaptiveStore()
    };
  }
};
