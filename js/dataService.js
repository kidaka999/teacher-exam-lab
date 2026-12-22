// Data access boundary: UI calls this service, not localStorage directly.
// Later, this file can be replaced/adapted for a remote database provider (e.g., Supabase).
import { storage } from "./storage.js";
import { profileImageStore } from "./profileImageStore.js";
export const dataService = {
  getProfile: () => storage.getProfile(),
  getActiveProfileId: () => storage.getActiveProfileId(),
  saveProfile: (profile) => storage.saveProfile(profile),
  getSettings: (profileId) => storage.getSettings(profileId),
  saveSettings: (profileId, settings) => storage.saveSettings(profileId, settings),
  getNavigationSettings: () => storage.getNavigationSettings(),
  saveNavigationSettings: (settings) => storage.saveNavigationSettings(settings),
  getProfileImage: (profileId) => profileImageStore.get(profileId),
  saveProfileImage: (profileId, blob) => profileImageStore.save(profileId, blob),
  deleteProfileImage: (profileId) => profileImageStore.delete(profileId),
  getHistory: () => storage.getHistory(),
  saveAttempt: (attempt) => storage.saveAttempt(attempt),
  getAdaptiveRecords: (itemType, profileId) => storage.getAdaptiveRecords(itemType, profileId),
  getAllAdaptiveRecords: (profileId) => storage.getAllAdaptiveRecords(profileId),
  saveAdaptiveRecord: (record, profileId) => storage.saveAdaptiveRecord(record, profileId),
  saveAdaptiveRecordsBatch: (records, profileId) => storage.saveAdaptiveRecordsBatch(records, profileId),
  getRecentSelection: (itemType, profileId) => storage.getRecentSelection(itemType, profileId),
  saveRecentSelection: (itemType, itemIds, profileId) => storage.saveRecentSelection(itemType, itemIds, profileId),
  exportAll: () => storage.exportAll(),
  importAll: (data) => storage.replaceAll(data)
};
