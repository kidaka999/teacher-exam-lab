// Data access boundary: UI calls this service, not localStorage directly.
// Later, this file can be replaced/adapted for a remote database provider.
import { storage } from "./storage.js";
export const dataService = {
  getProfile: () => storage.getProfile(),
  saveProfile: (profile) => storage.saveProfile(profile),
  getHistory: () => storage.getHistory(),
  saveAttempt: (attempt) => storage.saveAttempt(attempt),
  exportAll: () => storage.exportAll(),
  importAll: (data) => storage.replaceAll(data)
};
