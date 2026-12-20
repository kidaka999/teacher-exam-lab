const KEYS = {profile:"tel_profile_v1",history:"tel_history_v1"};
const read = (key,fallback) => { try { const value=localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; } };
export const storage = {
  getProfile(){ return read(KEYS.profile,{name:"ผู้เข้าสอบ",goal:"เตรียมสอบครูผู้ช่วย ภาค ก"}); },
  saveProfile(profile){ localStorage.setItem(KEYS.profile,JSON.stringify(profile)); },
  getHistory(){ return read(KEYS.history,[]); },
  saveAttempt(attempt){ const history=this.getHistory(); history.unshift(attempt); localStorage.setItem(KEYS.history,JSON.stringify(history)); },
  replaceAll(data){ if(data.profile) this.saveProfile(data.profile); if(Array.isArray(data.history)) localStorage.setItem(KEYS.history,JSON.stringify(data.history)); },
  exportAll(){ return {app:"Teacher Exam Lab",version:1,exportedAt:new Date().toISOString(),profile:this.getProfile(),history:this.getHistory()}; }
};
