import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getNavigationIconMarkup, NAVIGATION_ICONS } from "../js/icons.js";
import { NAVIGATION_ITEMS } from "../js/navigationConfig.js";

test("all navigation items resolve to Lucide-style duotone icons",()=>{
  assert.deepEqual(
    NAVIGATION_ITEMS.map(item=>item.icon),
    ["home","book-open","bar-chart-3","settings","user-round","clipboard-check"]
  );
  for(const item of NAVIGATION_ITEMS){
    const markup=getNavigationIconMarkup(item.icon);
    assert.match(markup,/viewBox="0 0 24 24"/);
    assert.match(markup,/stroke="currentColor"/);
    assert.match(markup,/stroke-width="1\.75"/);
    assert.match(markup,/stroke-linecap="round"/);
    assert.match(markup,/stroke-linejoin="round"/);
    assert.match(markup,/class="icon-fill"/);
    assert.equal(NAVIGATION_ICONS[item.icon],markup);
  }
});

test("vanilla navigation and its mobile dropdown contain only text labels",async()=>{
  const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
  const match=html.match(/<nav class="nav" id="mainNav"[^>]*>([\s\S]*?)<\/nav>/);
  assert.ok(match);
  const buttons=[...match[1].matchAll(/<button class="nav-link[^"]*"[^>]*>([\s\S]*?)<\/button>/g)];
  assert.equal(buttons.length,6);
  for(const [,content] of buttons){
    assert.match(content,/<span class="nav-label">[^<]+<\/span>/);
    assert.doesNotMatch(content,/<(?:svg|img)\b|nav-icon|avatar/i);
  }
});

test("unknown navigation icon names fail explicitly",()=>{
  assert.throws(()=>getNavigationIconMarkup("unknown"),RangeError);
});
