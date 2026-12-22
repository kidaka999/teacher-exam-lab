import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NAVIGATION_SETTINGS,
  normalizeNavigationSettings
} from "../js/navigationConfig.js";
import { storage } from "../js/storage.js";

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key,value) { this.values.set(key,String(value)); }
}

globalThis.localStorage=new MemoryStorage();

test("navigation preferences default to all available items and persist independently",()=>{
  assert.deepEqual(storage.getNavigationSettings(),normalizeNavigationSettings());
  globalThis.localStorage.setItem("tel_history_v1",JSON.stringify([{id:"existing"}]));
  globalThis.localStorage.setItem("tel_settings_v1",JSON.stringify({"profile-existing":{fontSize:"large",colorTheme:"peach"}}));

  const saved=storage.saveNavigationSettings({...DEFAULT_NAVIGATION_SETTINGS,style:"dock",position:"bottom",capacity:5});

  assert.equal(saved.style,"dock");
  assert.equal(saved.position,"bottom");
  assert.equal(saved.capacity,5);
  assert.deepEqual(storage.getNavigationSettings(),saved);
  assert.deepEqual(JSON.parse(globalThis.localStorage.getItem("tel_history_v1")),[{id:"existing"}]);
  assert.deepEqual(JSON.parse(globalThis.localStorage.getItem("tel_settings_v1")),{"profile-existing":{fontSize:"large",colorTheme:"peach"}});
});

test("malformed navigation preferences normalize safely and preserve required items",()=>{
  const settings=normalizeNavigationSettings({
    style:"sidebar",
    position:"left",
    capacity:3,
    enabled:{home:false,settings:false,learning:false},
    order:["settings","learning","learning","unknown"],
    transparency:120,
    blur:-5,
    border:"yes",
    shadow:101,
    cornerRadius:50,
    iconSize:8,
    labels:false
  });

  assert.equal(settings.style,"vanilla");
  assert.equal(settings.position,"top");
  assert.equal(settings.capacity,6);
  assert.equal(settings.enabled.home,true);
  assert.equal(settings.enabled.settings,true);
  assert.equal(settings.enabled.learning,false);
  assert.deepEqual(settings.order,["settings","learning","home","statistics","profile","practice"]);
  assert.equal(settings.transparency,100);
  assert.equal(settings.blur,0);
  assert.equal(settings.border,true);
  assert.equal(settings.shadow,100);
  assert.equal(settings.cornerRadius,40);
  assert.equal(settings.iconSize,16);
  assert.equal(settings.labels,false);
});
