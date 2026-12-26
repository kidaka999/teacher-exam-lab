import { questions } from "./questions.js";
import { cefrVocabulary } from "./cefrVocabulary.js";
import { dataService } from "./dataService.js";
import { DEFAULT_NAVIGATION_SETTINGS, NAVIGATION_ITEMS } from "./navigationConfig.js";
import { bindDockNavigation, getDockItemIconMarkup, setDockActiveItem, setDockAvatar } from "./DockNavigation.js";
import { createVocabQuestions, getRetryIds, scoreVocabAnswers, selectVocabulary, getLevelAvailability, getVocabularyCounts } from "./vocabEngine.js";
import {
  MEMORY_LEVEL_META,
  combineMemorySummaries,
  computeMemorySummary,
  getRecordForItem,
  isItemDueForReview,
  recordAnswer,
  selectAdaptiveItems
} from "./adaptiveEngine.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const themeToggle = $("#themeToggle");
const themeColorMeta = $('meta[name="theme-color"]');
const FONT_SCALES = {small:"0.9",medium:"1",large:"1.15",extraLarge:"1.3"};
let profile = dataService.getProfile();
let currentSettings = dataService.getSettings(profile.id);
const isMobileOrTablet = window.matchMedia("(max-width: 1024px)").matches;
let navigationSettings = dataService.getNavigationSettings();
//ค่าเริ่มต้นมือถือและแท็บเล็ต Navbar
const hasSavedNav = Object.keys(localStorage).some(k => k.toLowerCase().includes("nav"));
if (isMobileOrTablet && !hasSavedNav) {
  navigationSettings = {
    ...navigationSettings,
    style: "dock",
    position: "bottom",
    capacity: 5,
    labels: false,        // <-- ซ่อน label (hide label)
    transparency: 100,
    blur: 8,
    border: true,
    cornerRadius: 40,
    iconSize: 32,
    enabled: {
      ...navigationSettings.enabled,
      practice: false
    }
  };
  dataService.saveNavigationSettings(navigationSettings);
}
function syncThemeColor(){
  const color = getComputedStyle(document.body).getPropertyValue("--theme-color").trim();
  if(color) themeColorMeta.setAttribute("content",color);
}

function applyTheme(theme){
  const isDark = theme === "dark";
  document.body.classList.toggle("dark-theme", isDark);
  syncThemeColor();
  themeToggle.setAttribute("aria-pressed", String(isDark));
  themeToggle.setAttribute("aria-label", isDark ? "เปิดโหมดสว่าง" : "เปิดโหมดมืด");
  themeToggle.querySelector("span").textContent = isDark ? "☀" : "☾";
  themeToggle.querySelector(".theme-toggle-text").textContent = isDark ? "โหมดสว่าง" : "โหมดมืด";
}

function renderSettingsControls(){
  $$('input[name="settingsFontSize"]').forEach(input=>{
    input.checked = input.value === currentSettings.fontSize;
  });
  $$(".settings-theme-option").forEach(button=>{
    button.setAttribute("aria-pressed",String(button.dataset.colorTheme === currentSettings.colorTheme));
  });
}

function applyAppSettings(settings){
  currentSettings = settings;
  document.documentElement.style.setProperty("--font-scale",FONT_SCALES[settings.fontSize]);
  document.body.dataset.colorTheme = settings.colorTheme;
  renderSettingsControls();
  syncThemeColor();
}

function persistAppSettings(settings){
  const status = $("#settingsStatus");
  try{
    const savedSettings = dataService.saveSettings(profile.id,settings);
    applyAppSettings(savedSettings);
    status.textContent = "บันทึกการตั้งค่าแล้ว";
    status.classList.remove("is-error");
  }catch(error){
    applyAppSettings(currentSettings);
    status.textContent = `บันทึกการตั้งค่าไม่สำเร็จ: ${error.message}`;
    status.classList.add("is-error");
    console.error("Settings save failed:",error);
  }
}

const savedTheme = localStorage.getItem("tel_theme_v1");

// ถ้าผู้ใช้ยังไม่เคยบันทึกการตั้งค่าธีมสีเอง ให้เริ่มต้นที่ธีมคริสต์มาส
const hasSavedTheme = Object.keys(localStorage).some(k => k.toLowerCase().includes("setting"));
if (!hasSavedTheme) {
  currentSettings = {
    ...currentSettings,
    colorTheme: "christmas"
  };
}

applyAppSettings(currentSettings);
// ถ้ายังไม่เคยเลือกโหมดมืด/สว่างเอง ให้เริ่มที่ "light" (โหมดสว่าง)
applyTheme(savedTheme || "light");
applyAppSettings(currentSettings);
applyTheme(savedTheme || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
themeToggle.addEventListener("click",()=>{const theme=document.body.classList.contains("dark-theme") ? "light" : "dark";localStorage.setItem("tel_theme_v1",theme);applyTheme(theme);});
let history = dataService.getHistory();
let currentIndex = 0, answers = [], timerInterval = null, secondsLeft = 900, examStarted = false;
let examQuestions = [...questions], examRecordedIds = new Set();
let vocabQuestions = [], vocabAnswers = [], vocabRevealed = [], vocabIndex = 0, vocabActive = false, vocabInstantReveal = false, vocabFlashMode = false, vocabFlashTimer = null, vocabRoundLevel = "A1";
let vocabRecordedIds = new Set();
const PROFILE_IMAGE_TYPES = new Set(["image/jpeg","image/png","image/webp"]);
const MAX_PROFILE_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PROFILE_IMAGE_PIXELS = 40000000;
const profileImageCropCanvas = $("#profileImageCropCanvas");
const profileImageCropContext = profileImageCropCanvas.getContext("2d");
let profileImageObjectUrl = null;
let profileCropSource = null, profileCropBaseScale = 1, profileCropZoom = 1;
let profileCropOffsetX = 0, profileCropOffsetY = 0, profileCropDragPoint = null;
let memoryFilter = "all", selectedMemoryLevel = null, memoryDetailQuery = "", memoryDetailLimit = 30;
let lastMemorySummary = null;

function escapeHtml(value){
  return String(value ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#39;");
}

function formatThaiDate(iso){
  if(!iso) return "ยังไม่เคยทบทวน";
  const date = new Date(iso);
  if(Number.isNaN(date.getTime())) return "ยังไม่เคยทบทวน";
  return date.toLocaleString("th-TH",{dateStyle:"medium",timeStyle:"short"});
}

function formatPercent(value){
  const num = Number(value) || 0;
  if(num === 0) return "0%";
  if(num < 0.1) return "<0.1%";
  return Number.isInteger(num) ? `${num}%` : `${num.toFixed(1)}%`;
}

function memoryBadgeText(level){
  const shortLabels = {
    0: "ยังไม่เคยฝึก",
    1: "จำไม่ได้",
    2: "กำลังฝึก",
    3: "จำได้",
    4: "จำได้แม่น"
  };
  return shortLabels[level] || "ยังไม่เคยฝึก";
}

function updateMemoryBadge(el, itemType, itemId){
  if(!el) return;
  const recordsMap = dataService.getAdaptiveRecords(itemType);
  const record = getRecordForItem(recordsMap, itemId, itemType, dataService.getActiveProfileId());
  const level = record.totalAttempts === 0 ? 0 : Math.min(4, Math.max(1, record.memoryLevel || 1));
  el.className = `memory-badge memory-level-${level}`;
  el.textContent = memoryBadgeText(level);
  el.title = `ถูก ${record.correctCount} · ผิด ${record.wrongCount} · ต่อเนื่อง ${record.correctStreak}`;
}

function recordAdaptiveOutcome(itemType, itemId, outcome, guardSet){
  if(!itemId || !["correct","wrong","unknown"].includes(outcome)) return null;
  if(guardSet && guardSet.has(itemId)) return null;
  const profileId = dataService.getActiveProfileId();
  const recordsMap = dataService.getAdaptiveRecords(itemType, profileId);
  const existing = recordsMap[itemId] || null;
  const updated = recordAnswer(existing, {
    userId: profileId,
    itemId,
    itemType,
    outcome,
    now: Date.now()
  });
  dataService.saveAdaptiveRecord(updated, profileId);
  if(guardSet) guardSet.add(itemId);
  return updated;
}

function getMemorySummaryForScope(scope = memoryFilter){
  const profileId = dataService.getActiveProfileId();
  const allRecords = dataService.getAllAdaptiveRecords(profileId);
  const vocabSummary = computeMemorySummary(cefrVocabulary, allRecords.vocabulary, "vocabulary");
  const questionSummary = computeMemorySummary(questions, allRecords.question, "question");
  if(scope === "vocabulary") return vocabSummary;
  if(scope === "question") return questionSummary;
  return combineMemorySummaries(vocabSummary, questionSummary);
}

function renderStackedBarHtml(summary){
  if(!summary || summary.total === 0) return "";
  return MEMORY_LEVEL_META.map(meta=>{
    const count = summary.counts[meta.level] || 0;
    const pct = summary.levelPercents[meta.level] || 0;
    if(count <= 0) return "";
    const widthPct = Math.max(pct, 0.8);
    return `<span class="memory-bar-seg memory-level-${meta.level}" style="width:${widthPct}%" title="Level ${meta.level} ${meta.labelTh}: ${count.toLocaleString("th-TH")} รายการ (${formatPercent(pct)})"></span>`;
  }).join("");
}

function renderDashboardMemorySummary(){
  const container = $("#dashboardMemorySummary");
  if(!container) return;
  const summary = getMemorySummaryForScope("all");
  const legendHtml = MEMORY_LEVEL_META.map(meta=>{
    const count = summary.counts[meta.level] || 0;
    return `<span class="memory-legend-item"><i class="memory-dot memory-level-${meta.level}"></i><span>${meta.labelTh}</span><strong>${count.toLocaleString("th-TH")}</strong></span>`;
  }).join("");
  container.innerHTML = `
    <div class="memory-compact-stats">
      <div class="memory-compact-stat"><span>ประเมินแล้ว</span><strong>${summary.assessed.toLocaleString("th-TH")} <small>/ ${summary.total.toLocaleString("th-TH")}</small></strong></div>
      <div class="memory-compact-stat"><span>จำได้ &amp; จำได้แม่น</span><strong>${formatPercent(summary.knownPercent)}</strong></div>
      <div class="memory-compact-stat"><span>ต้องฝึกเพิ่มเติม (Level 1)</span><strong>${summary.needsPractice.toLocaleString("th-TH")} <small>รายการ</small></strong></div>
    </div>
    <div class="memory-stacked-bar compact" role="img" aria-label="สรุปสัดส่วนระดับความจำ">${renderStackedBarHtml(summary)}</div>
    <div class="memory-compact-legend">${legendHtml}</div>`;
}

function renderMemoryDetailPanel(summary = lastMemorySummary){
  const panel = $("#memoryDetailPanel");
  if(!panel) return;
  if(selectedMemoryLevel === null || !summary){
    panel.classList.add("hidden");
    return;
  }
  const meta = MEMORY_LEVEL_META[selectedMemoryLevel];
  const entries = summary.itemsByLevel[selectedMemoryLevel] || [];
  const query = memoryDetailQuery.trim().toLocaleLowerCase("th-TH");
  const filtered = query
    ? entries.filter(({item, itemType})=>{
        if(itemType === "vocabulary"){
          return `${item.word || ""} ${item.meaningTh || ""} ${item.cefrLevel || ""} ${item.pos || ""}`.toLocaleLowerCase("th-TH").includes(query);
        }
        return `${item.question || ""} ${item.topic || ""} ${item.id || ""}`.toLocaleLowerCase("th-TH").includes(query);
      })
    : entries;

  panel.classList.remove("hidden");
  panel.className = `memory-detail-panel memory-detail-level-${meta.level}`;
  $("#memoryDetailTitle").innerHTML = `<span class="memory-badge memory-level-${meta.level}">Level ${meta.level}</span> ${escapeHtml(meta.labelTh)} (${escapeHtml(meta.labelEn)})`;
  $("#memoryDetailSubtitle").textContent = `${meta.description} · พบ ${filtered.length.toLocaleString("th-TH")} รายการ`;

  const listEl = $("#memoryDetailList");
  const visible = filtered.slice(0, memoryDetailLimit);
  if(!visible.length){
    listEl.innerHTML = `<div class="empty-state compact">${query ? "ไม่พบรายการที่ตรงกับคำค้นหา" : "ยังไม่มีรายการในระดับความจำนี้"}</div>`;
  } else {
    listEl.innerHTML = visible.map(({item, itemType, record})=>{
      if(itemType === "vocabulary"){
        const posText = item.pos ? `<span>${escapeHtml(item.pos)}${item.posThai ? ` (${escapeHtml(item.posThai)})` : ""}</span>` : "";
        const cefrTag = item.cefrLevel ? `<span class="memory-item-chip">${escapeHtml(item.cefrLevel)}</span>` : "";
        return `<article class="memory-detail-item">
          <div class="memory-item-main">
            <div class="memory-item-title"><strong>${escapeHtml(item.word)}</strong>${cefrTag}<span class="memory-item-type">Vocabulary</span></div>
            <p class="memory-item-sub">${escapeHtml(item.meaningTh)}${posText ? ` · ${posText}` : ""}</p>
          </div>
          <dl class="memory-item-metrics">
            <div><dt>ถูก</dt><dd>${record.correctCount}</dd></div>
            <div><dt>ผิด</dt><dd>${record.wrongCount}</dd></div>
            <div><dt>ต่อเนื่อง</dt><dd>${record.correctStreak}</dd></div>
            <div class="memory-item-date"><dt>ทบทวนล่าสุด</dt><dd>${escapeHtml(formatThaiDate(record.lastAnsweredAt))}</dd></div>
          </dl>
        </article>`;
      }
      const topicTag = item.topic ? `<span class="memory-item-chip">${escapeHtml(item.topic)}</span>` : "";
      return `<article class="memory-detail-item">
        <div class="memory-item-main">
          <div class="memory-item-title"><strong>${escapeHtml(item.question)}</strong>${topicTag}<span class="memory-item-type">Question Bank</span></div>
          <p class="memory-item-sub">รหัสข้อสอบ: ${escapeHtml(item.id)}</p>
        </div>
        <dl class="memory-item-metrics">
          <div><dt>ถูก</dt><dd>${record.correctCount}</dd></div>
          <div><dt>ผิด</dt><dd>${record.wrongCount}</dd></div>
          <div><dt>ต่อเนื่อง</dt><dd>${record.correctStreak}</dd></div>
          <div class="memory-item-date"><dt>ทบทวนล่าสุด</dt><dd>${escapeHtml(formatThaiDate(record.lastAnsweredAt))}</dd></div>
        </dl>
      </article>`;
    }).join("");
  }

  $("#memoryDetailCount").textContent = `แสดง ${visible.length.toLocaleString("th-TH")} จาก ${filtered.length.toLocaleString("th-TH")} รายการ`;
  const moreBtn = $("#memoryDetailMore");
  if(filtered.length > memoryDetailLimit){
    moreBtn.classList.remove("hidden");
    moreBtn.textContent = `แสดงเพิ่มเติม (+${Math.min(30, filtered.length - memoryDetailLimit)})`;
  } else {
    moreBtn.classList.add("hidden");
  }
}

function renderMemoryDashboard(){
  const root = $("#memoryDashboard");
  if(!root) return;
  const summary = getMemorySummaryForScope(memoryFilter);
  lastMemorySummary = summary;

  $$(".memory-filter-btn").forEach(btn=>{
    const isActive = btn.dataset.memoryFilter === memoryFilter;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
  });
const notRememberedTotal = summary.needsPractice + summary.unassessed; // Level 1 + Level 0
const notRememberedPercent = summary.total ? (notRememberedTotal / summary.total) * 100 : 0;

$("#memoryKeyMetrics").innerHTML = `
  <div class="memory-metric-card">
    <span class="memory-metric-label">ประเมินแล้ว</span>
    <strong>${formatPercent(summary.assessedPercent)}</strong>
    <small>${summary.assessed.toLocaleString("th-TH")} / ${summary.total.toLocaleString("th-TH")} รายการ</small>
  </div>
  <div class="memory-metric-card">
    <span class="memory-metric-label">จำได้แล้ว</span>
    <strong>${formatPercent(summary.knownPercent)}</strong>
    <small>${summary.knownTotal.toLocaleString("th-TH")} รายการ</small>
  </div>
  <div class="memory-metric-card">
    <span class="memory-metric-label">ยังจำไม่ได้</span>
    <strong>${formatPercent(notRememberedPercent)}</strong>
    <small>${notRememberedTotal.toLocaleString("th-TH")} รายการ</small>
  </div>`;
  const scopeLabel = memoryFilter === "vocabulary" ? "คลังคำศัพท์" : memoryFilter === "question" ? "คลังข้อสอบ" : "ทั้งหมด (คำศัพท์ + ข้อสอบ)";
  $("#memoryTotalCaption").textContent = `${scopeLabel} · รวม ${summary.total.toLocaleString("th-TH")} รายการ`;
  
  $("#memoryStackedBar").innerHTML = renderStackedBarHtml(summary);

  $("#memoryLevelGrid").innerHTML = MEMORY_LEVEL_META.map(meta=>{
    const count = summary.counts[meta.level] || 0;
    const pct = summary.levelPercents[meta.level] || 0;
    const isSelected = selectedMemoryLevel === meta.level;
    return `<button type="button" role="listitem" class="memory-level-card memory-level-${meta.level} ${isSelected?"is-active":""}" data-memory-level="${meta.level}" aria-expanded="${String(isSelected)}">
      <span class="memory-card-top">
        <span class="memory-card-code">Level ${meta.level}</span>
        <span class="memory-card-pct">${formatPercent(pct)}</span>
      </span>
      <strong class="memory-card-count">${count.toLocaleString("th-TH")}</strong>
      <span class="memory-card-title">${escapeHtml(meta.labelTh)}</span>
    </button>`;
  }).join("");

  $$("#memoryLevelGrid .memory-level-card").forEach(card=>{
    card.addEventListener("click",()=>{
      const level = Number(card.dataset.memoryLevel);
      if(selectedMemoryLevel === level){
        selectedMemoryLevel = null;
      } else {
        selectedMemoryLevel = level;
        memoryDetailLimit = 30;
        memoryDetailQuery = "";
        const searchInput = $("#memoryDetailSearch");
        if(searchInput) searchInput.value = "";
      }
      renderMemoryDashboard();
      if(selectedMemoryLevel !== null){
        $("#memoryDetailPanel").scrollIntoView({behavior:"smooth",block:"nearest"});
      }
    });
  });

  renderMemoryDetailPanel(summary);
}

const pageIds = new Set($$(".page").map(page => page.id.slice(5)));
let currentPage = "dashboard";
let draggedNavigationItem = null;
let pointerNavigationItem = null;
let lastNavigationScrollY = window.scrollY;

function navigationItem(id){
  return NAVIGATION_ITEMS.find(item=>item.id===id);
}

function enabledNavigationItems(){
  return navigationSettings.order.filter(id=>navigationSettings.enabled[id]);
}

function renderNavigationSettingsControls(){
  $$('input[name="navigationStyle"]').forEach(input=>{input.checked=input.value===navigationSettings.style;});
  $$('input[name="navigationPosition"]').forEach(input=>{input.checked=input.value===navigationSettings.position;});
  $("#navigationCapacity").value=String(navigationSettings.capacity);
  $("#navigationAdaptiveLayout").checked=navigationSettings.adaptiveLayout;
  $("#navigationBorder").checked=navigationSettings.border;
  $("#navigationLabels").checked=navigationSettings.labels;
  $("#navigationAutoHide").checked=navigationSettings.autoHide;

  const toggleContainer=$("#navigationItemToggles");
  if(!toggleContainer.children.length){
    toggleContainer.innerHTML=NAVIGATION_ITEMS.map(item=>`
      <label class="navigation-item-toggle">
        <input type="checkbox" data-navigation-toggle="${item.id}" ${item.required?"disabled":""}>
        <span>${item.label}${item.required?" · required":""}</span>
      </label>
    `).join("");
  }
  toggleContainer.querySelectorAll("[data-navigation-toggle]").forEach(input=>{
    input.checked=navigationSettings.enabled[input.dataset.navigationToggle];
  });

  const orderList=$("#navigationOrderList");
  const renderedOrder=[...orderList.children].map(item=>item.dataset.navigationItem);
  if(JSON.stringify(renderedOrder)!==JSON.stringify(navigationSettings.order)){
    orderList.innerHTML=navigationSettings.order.map((id,index)=>{
      const item=navigationItem(id);
      return `<li data-navigation-item="${id}" draggable="true">
        <button class="navigation-order-handle" type="button" aria-label="Drag to reorder ${item.label}">⠿</button>
        <span class="navigation-order-label">${item.label}${item.required?" · required":""}</span>
        <span class="navigation-order-buttons">
          <button type="button" data-navigation-order="up" aria-label="Move ${item.label} up" ${index===0?"disabled":""}>↑</button>
          <button type="button" data-navigation-order="down" aria-label="Move ${item.label} down" ${index===navigationSettings.order.length-1?"disabled":""}>↓</button>
        </span>
      </li>`;
    }).join("");
  }

  const rangeControls=[
    ["navigationTransparency","navigationTransparencyValue",navigationSettings.transparency,"%"],
    ["navigationBlur","navigationBlurValue",navigationSettings.blur," px"],
    ["navigationShadow","navigationShadowValue",navigationSettings.shadow,"%"],
    ["navigationRadius","navigationRadiusValue",navigationSettings.cornerRadius," px"],
    ["navigationIconSize","navigationIconSizeValue",navigationSettings.iconSize," px"]
  ];
  for(const [inputId,outputId,value,suffix] of rangeControls){
    $(`#${inputId}`).value=String(value);
    $(`#${outputId}`).value=`${value}${suffix}`;
  }
}

function navigationOverflowIds(){
  const enabled=enabledNavigationItems();
  if(navigationSettings.style!=="dock" || enabled.length<=navigationSettings.capacity) return [];
  const required=NAVIGATION_ITEMS.filter(item=>item.required).map(item=>item.id);
  const optional=enabled.filter(id=>!required.includes(id));
  const included=new Set([...required,...optional.slice(0,Math.max(0,navigationSettings.capacity-required.length))]);
  return enabled.filter(id=>!included.has(id));
}

function updateNavigationWarnings(renderedCount){
  const validation=$("#navigationValidation");
  const dockWarning=$("#dockCapacityWarning");
  const messages=[];
  const overflow=navigationOverflowIds();
  if(overflow.length){
    const omitted=overflow.map(id=>navigationItem(id).label).join(", ");
    messages.push(`Dock capacity is ${navigationSettings.capacity}, but ${enabledNavigationItems().length} items are enabled. Disable an optional item or increase capacity. Home and Settings remain enabled. Items not shown until corrected: ${omitted}.`);
  }
  const usableWidth=Math.max(0,Math.min(window.innerWidth,document.documentElement.clientWidth)-24);
  const itemWidth=renderedCount ? usableWidth/renderedCount : usableWidth;
  if(navigationSettings.style==="dock" && itemWidth<44){
    messages.push(navigationSettings.adaptiveLayout
      ? "Screen space is very limited. All enabled items are retained; consider hiding labels or reducing the Dock capacity."
      : "Screen space is very limited. Enable Adaptive Layout, hide labels, or reduce the Dock capacity.");
  }
  validation.textContent=messages.join(" ");
  dockWarning.textContent=messages.join(" ");
  validation.hidden=messages.length===0;
  dockWarning.hidden=navigationSettings.style!=="dock" || messages.length===0;
  const reservedSpace=navigationSettings.position==="bottom"
    ? navigationSettings.style==="dock" && messages.length ? 176 : 86
    : 0;
  document.documentElement.style.setProperty("--navigation-reserved-space",`${reservedSpace}px`);
}

function updateAdaptiveNavigationLayout(){
  const dock=$("#adaptiveDock");
  const count=dock.children.length;
  const availableWidth=Math.max(0,Math.min(window.innerWidth,document.documentElement.clientWidth)-24);
  dock.style.setProperty("--dock-width",`${Math.min(860,Math.max(128,count*96),availableWidth)}px`);
  const itemWidth=count ? availableWidth/count : availableWidth;
  const compact=navigationSettings.style==="dock" && navigationSettings.adaptiveLayout && itemWidth<(navigationSettings.labels?78:60);
  document.body.classList.toggle("navigation-compact",compact);
  updateNavigationWarnings(count);
}

function renderDockNavigation(){
  const mainNav=$("#mainNav");
  const host=$("#adaptiveNavigationHost");
  const dock=$("#adaptiveDock");
  if(!mainNav || !host || !dock) return;

  document.body.dataset.navStyle=navigationSettings.style;
  document.body.dataset.navPosition=navigationSettings.position;
  for(const id of navigationSettings.order){
    const item=mainNav.querySelector(`[data-nav-item="${id}"]`);
    if(item){
      item.hidden=!navigationSettings.enabled[id];
      mainNav.append(item);
    }
  }
  mainNav.querySelectorAll("[data-page]").forEach(button=>{
    const active=button.dataset.page===currentPage;
    button.classList.toggle("active",active);
    if(active) button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  });

  host.hidden=navigationSettings.style!=="dock";
  const enabled=enabledNavigationItems();
  const overflow=navigationOverflowIds();
  const overflowSet=new Set(overflow);
  const rendered=enabled.filter(id=>!overflowSet.has(id));
  dock.innerHTML=rendered.map(id=>{
    const item=navigationItem(id);
    return `<button class="nav-dock-item" type="button" data-page="${item.route}" data-nav-item="${item.id}" aria-label="${item.label}">
      ${getDockItemIconMarkup(item)}<span class="nav-dock-label">${item.label}</span>
    </button>`;
  }).join("");
  setDockActiveItem(dock,currentPage);
  setDockAvatar(dock,profileImageObjectUrl || profile.avatarUrl || null);
  dock.dataset.labels=String(navigationSettings.labels);
  dock.dataset.border=String(navigationSettings.border);
  dock.style.setProperty("--dock-opacity",`${100-navigationSettings.transparency}%`);
  dock.style.setProperty("--dock-blur",`${navigationSettings.blur}px`);
  dock.style.setProperty("--dock-radius",`${navigationSettings.cornerRadius}px`);
  dock.style.setProperty("--dock-icon-size",`${navigationSettings.iconSize}px`);
  dock.style.setProperty("--dock-shadow-opacity",String(navigationSettings.shadow/100*.24));
  if(navigationSettings.style!=="dock" || !navigationSettings.autoHide || examStarted || vocabActive){
    document.body.classList.remove("navigation-auto-hidden");
  }
  updateAdaptiveNavigationLayout();
}

function persistNavigationSettings(nextSettings){
  const status=$("#navigationSettingsStatus");
  try{
    navigationSettings=dataService.saveNavigationSettings(nextSettings);
    renderNavigationSettingsControls();
    renderDockNavigation();
    status.textContent="Navigation preferences saved.";
    status.classList.remove("is-error");
  }catch(error){
    status.textContent=`Could not save navigation preferences: ${error.message}`;
    status.classList.add("is-error");
    console.error("Navigation settings save failed:",error);
  }
}

function updateNavigationSettings(patch){
  persistNavigationSettings({
    ...navigationSettings,
    ...patch,
    enabled:patch.enabled ? {...navigationSettings.enabled,...patch.enabled} : navigationSettings.enabled,
    order:patch.order || navigationSettings.order
  });
}

function moveNavigationItem(sourceId,targetId){
  if(!sourceId || !targetId || sourceId===targetId) return;
  const order=[...navigationSettings.order];
  const sourceIndex=order.indexOf(sourceId);
  const targetIndex=order.indexOf(targetId);
  if(sourceIndex<0 || targetIndex<0) return;
  order.splice(sourceIndex,1);
  order.splice(targetIndex,0,sourceId);
  updateNavigationSettings({order});
}

bindDockNavigation($("#adaptiveDock"),navigate);
$("#adaptiveDock").addEventListener("focusin",()=>document.body.classList.remove("navigation-auto-hidden"));
$$('input[name="navigationStyle"]').forEach(input=>input.addEventListener("change",()=>{
  if(input.checked) updateNavigationSettings({style:input.value});
}));
$$('input[name="navigationPosition"]').forEach(input=>input.addEventListener("change",()=>{
  if(input.checked) updateNavigationSettings({position:input.value});
}));
$("#navigationCapacity").addEventListener("change",event=>updateNavigationSettings({capacity:Number(event.target.value)}));
$("#navigationAdaptiveLayout").addEventListener("change",event=>updateNavigationSettings({adaptiveLayout:event.target.checked}));
$("#navigationItemToggles").addEventListener("change",event=>{
  const input=event.target.closest("[data-navigation-toggle]");
  if(input) updateNavigationSettings({enabled:{[input.dataset.navigationToggle]:input.checked}});
});
$("#navigationBorder").addEventListener("change",event=>updateNavigationSettings({border:event.target.checked}));
$("#navigationLabels").addEventListener("change",event=>updateNavigationSettings({labels:event.target.checked}));
$("#navigationAutoHide").addEventListener("change",event=>updateNavigationSettings({autoHide:event.target.checked}));
[
  ["navigationTransparency","transparency"],
  ["navigationBlur","blur"],
  ["navigationShadow","shadow"],
  ["navigationRadius","cornerRadius"],
  ["navigationIconSize","iconSize"]
].forEach(([id,key])=>$(`#${id}`).addEventListener("input",event=>updateNavigationSettings({[key]:Number(event.target.value)})));

const navigationOrderList=$("#navigationOrderList");
navigationOrderList.addEventListener("click",event=>{
  const button=event.target.closest("[data-navigation-order]");
  const item=button?.closest("[data-navigation-item]");
  if(!button || !item) return;
  const order=[...navigationSettings.order];
  const index=order.indexOf(item.dataset.navigationItem);
  const nextIndex=index+(button.dataset.navigationOrder==="up" ? -1 : 1);
  if(nextIndex<0 || nextIndex>=order.length) return;
  [order[index],order[nextIndex]]=[order[nextIndex],order[index]];
  updateNavigationSettings({order});
});
navigationOrderList.addEventListener("dragstart",event=>{
  const item=event.target.closest("[data-navigation-item]");
  if(!item) return;
  draggedNavigationItem=item.dataset.navigationItem;
  event.dataTransfer.effectAllowed="move";
  event.dataTransfer.setData("text/plain",draggedNavigationItem);
});
navigationOrderList.addEventListener("dragover",event=>{
  if(event.target.closest("[data-navigation-item]")) event.preventDefault();
});
navigationOrderList.addEventListener("drop",event=>{
  const target=event.target.closest("[data-navigation-item]");
  if(!target) return;
  event.preventDefault();
  moveNavigationItem(draggedNavigationItem,target.dataset.navigationItem);
  draggedNavigationItem=null;
});
navigationOrderList.addEventListener("dragend",()=>{draggedNavigationItem=null;});
navigationOrderList.addEventListener("pointerdown",event=>{
  const handle=event.target.closest(".navigation-order-handle");
  if(!handle) return;
  pointerNavigationItem=handle.closest("[data-navigation-item]")?.dataset.navigationItem || null;
  if(pointerNavigationItem && event.pointerType==="touch") event.preventDefault();
});
document.addEventListener("pointerup",event=>{
  if(!pointerNavigationItem) return;
  const target=document.elementFromPoint(event.clientX,event.clientY)?.closest("[data-navigation-item]");
  if(target) moveNavigationItem(pointerNavigationItem,target.dataset.navigationItem);
  pointerNavigationItem=null;
});
document.addEventListener("pointercancel",()=>{pointerNavigationItem=null;});
$("#resetNavigationSettings").addEventListener("click",()=>persistNavigationSettings(DEFAULT_NAVIGATION_SETTINGS));
window.addEventListener("resize",updateAdaptiveNavigationLayout,{passive:true});
window.addEventListener("scroll",()=>{
  const currentY=window.scrollY;
  const delta=currentY-lastNavigationScrollY;
  if(navigationSettings.style==="dock" && navigationSettings.autoHide && !examStarted && !vocabActive){
    if(delta>8 && currentY>100) document.body.classList.add("navigation-auto-hidden");
    else if(delta< -8) document.body.classList.remove("navigation-auto-hidden");
  }else{
    document.body.classList.remove("navigation-auto-hidden");
  }
  lastNavigationScrollY=currentY;
},{passive:true});
window.visualViewport?.addEventListener("resize",()=>{
  const viewport=window.visualViewport;
  const keyboardOffset=Math.max(0,window.innerHeight-(viewport.offsetTop+viewport.height));
  document.documentElement.style.setProperty("--navigation-keyboard-offset",`${keyboardOffset}px`);
},{passive:true});

/* ==========================================================================
   Focus Mode Bar: สร้างแถว [← ออก] (ซ้าย) คู่กับ [โหมดมืด/สว่าง] (ขวา)
   ========================================================================== */
const originalThemeToggleParent = themeToggle.parentElement;
const originalThemeToggleNext = themeToggle.nextSibling;

let practiceFocusBar = null;
function ensurePracticeFocusBar() {
  if (practiceFocusBar) return practiceFocusBar;
  practiceFocusBar = document.createElement("div");
  practiceFocusBar.id = "practiceFocusBar";

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.className = "practice-exit-btn";
  exitBtn.textContent = "← ออก";
  exitBtn.addEventListener("click", () => {
    navigate("dashboard");
  });

  practiceFocusBar.appendChild(exitBtn);
  return practiceFocusBar;
}

function reportExamActivity() {
  const active = examStarted || vocabActive;
  document.body.classList.toggle("navigation-practice-active", active);

  const bar = ensurePracticeFocusBar();
  const activeWorkspace = vocabActive
    ? $("#vocabWorkspace")
    : examStarted
      ? $("#examWorkspace")
      : null;

  if (active && activeWorkspace && activeWorkspace.parentElement) {
    // เอาแถว [← ออก] + [โหมดมืด/สว่าง] ไปวางไว้เหนือกล่องโจทย์
    if (bar.nextSibling !== activeWorkspace) {
      activeWorkspace.parentElement.insertBefore(bar, activeWorkspace);
    }
    bar.appendChild(themeToggle);
  } else if (originalThemeToggleParent) {
    // พอเลิกทำ ย้ายปุ่มโหมดมืด/สว่างกลับไปไว้ที่เดิม
    originalThemeToggleParent.insertBefore(themeToggle, originalThemeToggleNext);
  }

  window.dispatchEvent(new CustomEvent("teacher-exam-activity-change", { detail: { active } }));
}

function setProfileUI(){
  const displayName = profile.name || "ผู้เข้าสอบ";
  const welcomeName = $("#welcomeName");
  if (welcomeName) welcomeName.textContent = displayName;
  const initial = displayName.trim().charAt(0) || "ผ";
  $("#profileAvatarInitial").textContent = initial;
  $("#profileName").value = profile.name || "";
  $("#profileGoal").value = profile.goal || "";
  renderDockNavigation();
}

function setProfileImageStatus(message,isError=false,target="#profileImageStatus"){
  const status = $(target);
  status.textContent = message;
  status.classList.toggle("is-error",isError);
}

function renderProfileImage(blob){
  const previousUrl = profileImageObjectUrl;
  profileImageObjectUrl = blob ? URL.createObjectURL(blob) : null;
  const image=$("#profileAvatarImage");
  const initial=$("#profileAvatarInitial");
  if(profileImageObjectUrl){
    image.src=profileImageObjectUrl;
    image.hidden=false;
    initial.hidden=true;
  }else{
    image.removeAttribute("src");
    image.hidden=true;
    initial.hidden=false;
  }
  setDockAvatar($("#adaptiveDock"),profileImageObjectUrl || profile.avatarUrl || null);
  if(previousUrl) URL.revokeObjectURL(previousUrl);
  $("#removeProfileImage").disabled = !blob;
}

async function loadProfileImage(){
  const profileId = dataService.getActiveProfileId();
  renderProfileImage(null);
  setProfileImageStatus("");
  try{
    const record = await dataService.getProfileImage(profileId);
    if(dataService.getActiveProfileId() !== profileId) return;
    renderProfileImage(record ? record.blob : null);
  }catch(error){
    setProfileImageStatus("โหลดรูปโปรไฟล์ไม่สำเร็จ",true);
    console.error("Profile image load failed:",error);
  }
}

function drawProfileImageCrop(){
  if(!profileCropSource || !profileImageCropContext) return false;
  const canvas = profileImageCropCanvas;
  const scale = profileCropBaseScale * profileCropZoom;
  const drawWidth = profileCropSource.naturalWidth * scale;
  const drawHeight = profileCropSource.naturalHeight * scale;
  profileCropOffsetX = Math.min(0,Math.max(canvas.width - drawWidth,profileCropOffsetX));
  profileCropOffsetY = Math.min(0,Math.max(canvas.height - drawHeight,profileCropOffsetY));
  profileImageCropContext.clearRect(0,0,canvas.width,canvas.height);
  profileImageCropContext.fillStyle = "#f4f6fb";
  profileImageCropContext.fillRect(0,0,canvas.width,canvas.height);
  profileImageCropContext.drawImage(profileCropSource,profileCropOffsetX,profileCropOffsetY,drawWidth,drawHeight);
  return true;
}

function decodeProfileImage(file){
  return new Promise((resolve,reject)=>{
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = ()=>{
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = ()=>{
      URL.revokeObjectURL(objectUrl);
      reject(new Error("เปิดไฟล์รูปนี้ไม่ได้ กรุณาเลือกรูปอื่น"));
    };
    image.src = objectUrl;
  });
}

function createCroppedProfileImage(){
  return new Promise((resolve,reject)=>{
    profileImageCropCanvas.toBlob(blob=>{
      if(blob) resolve(blob);
      else reject(new Error("สร้างไฟล์รูปโปรไฟล์ไม่สำเร็จ"));
    },"image/jpeg",0.88);
  });
}

function prepareProfileImageCrop(image){
  profileCropSource = image;
  profileCropZoom = 1;
  profileCropBaseScale = Math.max(
    profileImageCropCanvas.width / image.naturalWidth,
    profileImageCropCanvas.height / image.naturalHeight
  );
  const drawWidth = image.naturalWidth * profileCropBaseScale;
  const drawHeight = image.naturalHeight * profileCropBaseScale;
  profileCropOffsetX = (profileImageCropCanvas.width - drawWidth) / 2;
  profileCropOffsetY = (profileImageCropCanvas.height - drawHeight) / 2;
  $("#profileImageCropZoom").value = "1";
  return drawProfileImageCrop();
}

profileImageCropCanvas.addEventListener("pointerdown",event=>{
  if(!profileCropSource) return;
  profileCropDragPoint = {x:event.clientX,y:event.clientY};
  profileImageCropCanvas.setPointerCapture(event.pointerId);
  profileImageCropCanvas.classList.add("is-dragging");
});
profileImageCropCanvas.addEventListener("pointermove",event=>{
  if(!profileCropDragPoint) return;
  const rect = profileImageCropCanvas.getBoundingClientRect();
  profileCropOffsetX += (event.clientX - profileCropDragPoint.x) * profileImageCropCanvas.width / rect.width;
  profileCropOffsetY += (event.clientY - profileCropDragPoint.y) * profileImageCropCanvas.height / rect.height;
  profileCropDragPoint = {x:event.clientX,y:event.clientY};
  drawProfileImageCrop();
});
function stopProfileImageCropDrag(){
  profileCropDragPoint = null;
  profileImageCropCanvas.classList.remove("is-dragging");
}
profileImageCropCanvas.addEventListener("pointerup",stopProfileImageCropDrag);
profileImageCropCanvas.addEventListener("pointercancel",stopProfileImageCropDrag);
profileImageCropCanvas.addEventListener("keydown",event=>{
  const moves = {ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};
  const move = moves[event.key];
  if(!move || !profileCropSource) return;
  profileCropOffsetX += move[0];
  profileCropOffsetY += move[1];
  drawProfileImageCrop();
  event.preventDefault();
});
$("#profileImageCropZoom").addEventListener("input",event=>{
  if(!profileCropSource) return;
  const previousScale = profileCropBaseScale * profileCropZoom;
  const centerX = (profileImageCropCanvas.width / 2 - profileCropOffsetX) / previousScale;
  const centerY = (profileImageCropCanvas.height / 2 - profileCropOffsetY) / previousScale;
  profileCropZoom = Number(event.target.value);
  const nextScale = profileCropBaseScale * profileCropZoom;
  profileCropOffsetX = profileImageCropCanvas.width / 2 - centerX * nextScale;
  profileCropOffsetY = profileImageCropCanvas.height / 2 - centerY * nextScale;
  drawProfileImageCrop();
});
$("#profileImageInput").addEventListener("change",async event=>{
  const input = event.currentTarget;
  const file = input.files && input.files[0];
  input.value = "";
  if(!file) return;
  const mimeType = file.type.toLowerCase();
  if(!PROFILE_IMAGE_TYPES.has(mimeType)){
    setProfileImageStatus("รองรับไฟล์ JPEG, PNG หรือ WebP เท่านั้น",true);
    return;
  }
  if(file.size > MAX_PROFILE_IMAGE_BYTES){
    setProfileImageStatus("รูปต้องมีขนาดไม่เกิน 10 MB",true);
    return;
  }
  setProfileImageStatus("");
  try{
    const image = await decodeProfileImage(file);
    if(image.naturalWidth * image.naturalHeight > MAX_PROFILE_IMAGE_PIXELS){
      throw new Error("ความละเอียดรูปสูงเกินไป กรุณาเลือกรูปที่เล็กลง");
    }
    if(!profileImageCropContext || !prepareProfileImageCrop(image)){
      throw new Error("ไม่สามารถแสดงตัวอย่างการครอบตัดได้");
    }
    $("#profileImageCropStatus").textContent = "";
    $("#profileImageCropStatus").classList.remove("is-error");
    $("#profileImageCropDialog").showModal();
  }catch(error){
    profileCropSource = null;
    setProfileImageStatus(error.message,true);
    console.error("Profile image preview failed:",error);
  }
});
$("#profileImageCropDialog").addEventListener("close",()=>{
  profileCropSource = null;
  stopProfileImageCropDrag();
  $("#profileImageCropStatus").textContent = "";
  $("#profileImageCropStatus").classList.remove("is-error");
});
$("#cancelProfileImageCrop").addEventListener("click",()=>$("#profileImageCropDialog").close());
$("#saveProfileImageCrop").addEventListener("click",async event=>{
  const button = event.currentTarget;
  if(!profileCropSource) return;
  button.disabled = true;
  setProfileImageStatus("");
  $("#profileImageCropStatus").textContent = "กำลังบันทึกรูป...";
  $("#profileImageCropStatus").classList.remove("is-error");
  try{
    const croppedImage = await createCroppedProfileImage();
    await dataService.saveProfileImage(dataService.getActiveProfileId(),croppedImage);
    renderProfileImage(croppedImage);
    setProfileImageStatus("บันทึกรูปโปรไฟล์แล้ว");
    $("#profileImageCropDialog").close();
  }catch(error){
    $("#profileImageCropStatus").textContent = `บันทึกรูปไม่สำเร็จ: ${error.message}`;
    $("#profileImageCropStatus").classList.add("is-error");
    console.error("Profile image save failed:",error);
  }finally{
    button.disabled = false;
  }
});
$("#removeProfileImage").addEventListener("click",async event=>{
  const button = event.currentTarget;
  button.disabled = true;
  setProfileImageStatus("");
  try{
    await dataService.deleteProfileImage(dataService.getActiveProfileId());
    renderProfileImage(null);
    setProfileImageStatus("ลบรูปแล้ว ใช้ Avatar เริ่มต้น");
  }catch(error){
    button.disabled = !profileImageObjectUrl;
    setProfileImageStatus(`ลบรูปไม่สำเร็จ: ${error.message}`,true);
    console.error("Profile image deletion failed:",error);
  }
});

let exitConfirmDialog = null;
function showExitConfirm(message) {
  return new Promise((resolve) => {
    if (!exitConfirmDialog) {
      exitConfirmDialog = document.createElement("dialog");
      exitConfirmDialog.className = "custom-confirm-dialog";
      exitConfirmDialog.innerHTML = `
        <h3>ออกจากหน้าฝึก?</h3>
        <p class="custom-confirm-msg"></p>
        <div class="custom-confirm-actions">
          <button type="button" class="custom-confirm-cancel">ทำต่อ</button>
          <button type="button" class="custom-confirm-ok">ออกจากหน้านี้</button>
        </div>
      `;
      document.body.appendChild(exitConfirmDialog);
    }

    exitConfirmDialog.querySelector(".custom-confirm-msg").textContent = message;
    const cancelBtn = exitConfirmDialog.querySelector(".custom-confirm-cancel");
    const okBtn = exitConfirmDialog.querySelector(".custom-confirm-ok");

    const cleanup = (result) => {
      cancelBtn.removeEventListener("click", onCancel);
      okBtn.removeEventListener("click", onOk);
      exitConfirmDialog.removeEventListener("cancel", onCancel);
      exitConfirmDialog.close();
      resolve(result);
    };

    const onCancel = () => cleanup(false);
    const onOk = () => cleanup(true);

    cancelBtn.addEventListener("click", onCancel);
    okBtn.addEventListener("click", onOk);
    exitConfirmDialog.addEventListener("cancel", onCancel);
    exitConfirmDialog.showModal();
  });
}

async function navigate(page, fromHistory = false){
  if (!pageIds.has(page)) return;
  if((examStarted||vocabActive) && page!==currentPage){
    const ok = await showExitConfirm("กำลังทำแบบฝึกอยู่ ต้องการออกจากหน้านี้หรือไม่? ความคืบหน้าปัจจุบันจะยังคงอยู่");
    if(!ok){
      setDockActiveItem($("#adaptiveDock"),currentPage);
      if(fromHistory) window.history.pushState({page:currentPage},"",window.location.href);
      return;
    }
    // กดยืนยันออกจากหน้าฝึก -> ปิดโหมดโฟกัสเพื่อให้ Navbar กลับมา
    if(examStarted){
      clearInterval(timerInterval);
      examStarted = false;
    }
    if(vocabActive){
      clearTimeout(vocabFlashTimer);
      vocabFlashTimer = null;
      vocabActive = false;
    }
  }
  if (!fromHistory && page !== currentPage) window.history.pushState({page}, "", window.location.href);
  currentPage = page;
  if(page === "vocab" && !vocabActive) resetVocabSetup();
  if(page !== "vocab"){clearTimeout(vocabFlashTimer);vocabFlashTimer=null;}
  reportExamActivity();
  $$(".page").forEach(p=>p.classList.toggle("active",p.id===`page-${page}`));
  $$(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  renderDockNavigation();
  const nav = $("#mainNav");
  nav.classList.remove("open");
  $("#mobileMenu").setAttribute("aria-expanded", "false");
  if(page==="dashboard"||page==="history"||page==="analytics") renderAll();
  window.scrollTo({top:0, behavior:"smooth"});
}
window.history.replaceState({page:currentPage}, "", window.location.href);
window.addEventListener("popstate",event=>{
  const page = event.state && pageIds.has(event.state.page) ? event.state.page : "dashboard";
  navigate(page, true);
});
$$(".nav-link").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$$("[data-page]").filter(el=>!el.classList.contains("nav-link")).forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$$("[data-page-link]").forEach(b=>b.addEventListener("click",e=>{e.preventDefault();navigate(b.dataset.pageLink)}));
$$("[data-go]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.go)));
$("#mobileMenu").addEventListener("click",()=>{
  const nav = $("#mainNav");
  const isOpen = nav.classList.toggle("open");
  $("#mobileMenu").setAttribute("aria-expanded", String(isOpen));
});

$$('input[name="settingsFontSize"]').forEach(input=>{
  input.addEventListener("change",()=>{
    if(input.checked) persistAppSettings({...currentSettings,fontSize:input.value});
  });
});
$$(".settings-theme-option").forEach(button=>{
  button.addEventListener("click",()=>persistAppSettings({...currentSettings,colorTheme:button.dataset.colorTheme}));
});
$("#resetSettings").addEventListener("click",()=>persistAppSettings({fontSize:"medium",colorTheme:"default"}));

// Hero carousel controls
let activeHeroSlide = 0;
function showHeroSlide(index){
  const slides = $$(".hero-slide");
  const dots = $$(".hero-dot");
  if (!slides.length) return;
  activeHeroSlide = (index + slides.length) % slides.length;
  slides.forEach((slide,i)=>slide.classList.toggle("active",i===activeHeroSlide));
  dots.forEach((dot,i)=>dot.classList.toggle("active",i===activeHeroSlide));
}
$("#heroPrev").addEventListener("click",()=>showHeroSlide(activeHeroSlide-1));
$("#heroNext").addEventListener("click",()=>showHeroSlide(activeHeroSlide+1));
$$(".hero-dot").forEach(dot=>dot.addEventListener("click",()=>showHeroSlide(Number(dot.dataset.slideTo))));

// Search suggestions guide users to the currently available practice set.
const practiceSearch = $("#practiceSearch");
const searchResultNote = $("#searchResultNote");
function runPracticeSearch(term){
  const query = term.trim().toLocaleLowerCase("th-TH");
  const availableTerms = ["vocabulary","a1 vocabulary","คลังคำศัพท์","โคตรพ่อโคตรแม่คำศัพท์","คำศัพท์ภาษาอังกฤษ","ภาษาอังกฤษ","แบบทดสอบ 10 ข้อ","ครูผู้ช่วย ภาค ก"];
  const matched = !query || availableTerms.some(item=>item.toLocaleLowerCase("th-TH").includes(query) || query.includes(item.toLocaleLowerCase("th-TH")));
  if (matched){
    searchResultNote.textContent = query ? "พบแบบฝึกภาษาอังกฤษที่พร้อมใช้งาน" : "เลือกหัวข้อเพื่อเริ่มฝึกภาษาอังกฤษ";
    return true;
  }
  searchResultNote.textContent = "ยังไม่มีแบบฝึกหัวข้อนี้ในต้นแบบเวอร์ชันปัจจุบัน";
  return false;
}
practiceSearch.addEventListener("input",()=>{
  $("#practiceSearch").closest(".search-field").classList.toggle("has-value",Boolean(practiceSearch.value));
  runPracticeSearch(practiceSearch.value);
});
function getVocabReviewIds(){
  const recordsMap = dataService.getAdaptiveRecords("vocabulary");
  const now = Date.now();
  return Object.values(recordsMap)
    .filter((rec)=>rec && rec.itemId && isItemDueForReview(rec, now))
    .sort((a,b)=>(a.memoryLevel - b.memoryLevel) || ((b.wrongCount || 0) - (a.wrongCount || 0)))
    .map((rec)=>rec.itemId);
}

function getVocabFrequentWrongIds(){
  const recordsMap = dataService.getAdaptiveRecords("vocabulary");
  return Object.values(recordsMap)
    .filter((rec)=>rec && rec.itemId && (rec.wrongCount || 0) > 0)
    .sort((a,b)=>((b.wrongCount || 0) - (a.wrongCount || 0)) || (a.memoryLevel - b.memoryLevel))
    .map((rec)=>rec.itemId);
}

function updateQuickActionCounts(){
  const vocabTotalEl = $("#quickVocabCount");
  const cefrTotalEl = $("#quickCefrCount");
  const reviewCountEl = $("#quickReviewCount");
  const wrongCountEl = $("#quickWrongCount");
  const examCountEl = $("#quickExamCount");
  if(vocabTotalEl) vocabTotalEl.textContent = `${cefrVocabulary.length.toLocaleString("th-TH")} คำ`;
  if(cefrTotalEl) cefrTotalEl.textContent = `A1–B2`;
  if(reviewCountEl){
    const dueCount = getVocabReviewIds().length;
    reviewCountEl.textContent = `${dueCount.toLocaleString("th-TH")} คำ`;
  }
  if(wrongCountEl){
    const wrongCount = getVocabFrequentWrongIds().length;
    wrongCountEl.textContent = `${wrongCount.toLocaleString("th-TH")} คำ`;
  }
  if(examCountEl) examCountEl.textContent = `${questions.length.toLocaleString("th-TH")} ข้อ`;
}

$$("[data-quick-action]").forEach(button=>button.addEventListener("click",()=>{
  const action = button.dataset.quickAction;
  if(action === "vocab-bank"){
    searchResultNote.textContent = "เปิดคลังคำศัพท์ทั้งหมด";
    navigate("vocab");
    return;
  }
  if(action === "vocab-cefr"){
    searchResultNote.textContent = "เลือกระดับ CEFR (A1–B2) ให้พร้อมเริ่มฝึกแล้ว";
    navigate("vocab");
    const allRadio = $("input[name='vocabLevel'][value='all']");
    if(allRadio) allRadio.checked = true;
    return;
  }
  if(action === "vocab-review"){
    const dueIds = getVocabReviewIds();
    if(!dueIds.length){
      searchResultNote.textContent = "ยังไม่มีคำศัพท์ที่ถึงเวลาทบทวนในตอนนี้ — เริ่มฝึกคลังคำศัพท์ก่อนเพื่อให้ระบบบันทึกประวัติ";
      return;
    }
    searchResultNote.textContent = `กำลังเปิดชุดทบทวน ${dueIds.length.toLocaleString("th-TH")} คำ`;
    navigate("vocab");
    startVocabPractice(dueIds);
    return;
  }
  if(action === "vocab-wrong"){
    const wrongIds = getVocabFrequentWrongIds();
    if(!wrongIds.length){
      searchResultNote.textContent = "ยังไม่มีคำศัพท์ที่ตอบผิดในประวัติ — ระบบจะแสดงรายการทันทีเมื่อเริ่มฝึกและมีข้อที่ตอบผิด";
      return;
    }
    searchResultNote.textContent = `กำลังเปิดชุดฝึกคำที่เคยตอบผิด ${wrongIds.length.toLocaleString("th-TH")} คำ`;
    navigate("vocab");
    startVocabPractice(wrongIds);
    return;
  }
  if(action === "exam-bank"){
    searchResultNote.textContent = "เปิดคลังข้อสอบภาษาอังกฤษ";
    navigate("exam");
  }
}));
$("#clearSearch").addEventListener("click",()=>{
  practiceSearch.value = "";
  $("#practiceSearch").closest(".search-field").classList.remove("has-value");
  runPracticeSearch("");
});

function average(){return history.length?history.reduce((s,x)=>s+x.percent,0)/history.length:0;}
function chartHTML(records){
  if(!records.length)return '<div class="empty-state">ทำแบบทดสอบเพื่อดูกราฟพัฒนาการ</div>';
  const list=records.slice(0,5).reverse();
  return `<div class="bar-chart">${list.map((r,i)=>{
    const isNegative = r.percent < 0;
    const height = Math.max(6, Math.abs(r.percent));
    return `<div class="bar-col"><span class="bar-value${isNegative ? " is-negative-text" : ""}">${r.percent}%</span><div class="bar${isNegative ? " is-negative" : ""}" style="height:${height}%"></div><span class="bar-label">ครั้ง ${i+1}</span></div>`;
  }).join("")}</div>`;
}
function renderDashboard(){
  $("#statAttempts").textContent=history.length;
  $("#statAverage").textContent=history.length?`${average().toFixed(1)}%`:"—";
  $("#statBest").textContent=history.length?`${Math.max(...history.map(x=>x.percent))}%`:"—";
  $("#statCorrect").textContent=history.reduce((s,x)=>s+x.correct,0);
  $("#dashboardChart").innerHTML=chartHTML(history);
  if(history.length){
    const x = history[0];
    const shortTitle = (x.title || "").replace(/\s*·\s*คลังคำศัพท์$/, "");
    const shortDate = new Date(x.date).toLocaleString("th-TH", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
    const percentText = `${Number(x.percent).toFixed(x.score !== undefined ? 1 : 0)}%`;
    const isNeg = Number(x.percent) < 0;
    const recentSummary = x.score !== undefined
      ? `${Number(x.score).toFixed(1)}/${x.total} · ถูก ${x.correct} ผิด ${x.wrong} ไม่รู้ ${x.unknown}`
      : `${x.correct}/${x.total} ข้อ`;

    $("#recentActivity").innerHTML = `
      <div class="analysis-line recent-top">
        <span class="recent-title">${shortTitle}</span>
        <strong class="${isNeg ? "is-negative-text" : ""}">${percentText}</strong>
      </div>
      <div class="recent-sub muted small">${shortDate} · ${recentSummary}</div>`;
  } else {
    $("#recentActivity").innerHTML = "ยังไม่มีประวัติการสอบ<br>เริ่มทำแบบทดสอบเพื่อบันทึกผล";
  }
  renderDashboardMemorySummary();
  updateQuickActionCounts();
}
function renderHistory(){
  if(!history.length){$("#historyTable").innerHTML='<div class="empty-state">ยังไม่มีประวัติการสอบ</div>';return;}
  $("#historyTable").innerHTML=`<div class="table-wrap"><table><thead><tr><th>วันที่</th><th>แบบทดสอบ</th><th>คะแนน</th><th>ผล</th></tr></thead><tbody>${history.map(x=>`<tr><td>${new Date(x.date).toLocaleString("th-TH")}</td><td>${x.title}</td><td>${x.score!==undefined?`${Number(x.score).toFixed(1)}/${x.total}`:`${x.correct}/${x.total}`}</td><td><span class="score-pill">${Number(x.percent).toFixed(x.score!==undefined?1:0)}%</span></td></tr>`).join("")}</tbody></table></div>`;
}
function renderAnalytics(){
  $("#analyticsAverage").textContent=history.length?`${average().toFixed(1)}%`:"—";
  $("#analyticsAttempts").textContent=history.length;
  $("#analyticsChart").innerHTML=chartHTML(history);
  const levels=["A1","A2","B1","B2"];
  $("#cefrAnalytics").innerHTML=levels.map(level=>{const records=history.filter(item=>item.cefrLevel===level);const levelAvg=records.length?`${(records.reduce((sum,item)=>sum+item.percent,0)/records.length).toFixed(1)}%`:"—";return `<div class="cefr-analytics-item"><strong>${level}</strong><span>${records.length} ครั้ง</span><b>${levelAvg}</b></div>`}).join("");
  renderMemoryDashboard();
  if(!history.length){$("#strengthWeakness").textContent="ทำแบบทดสอบเพื่อดูการวิเคราะห์";return;}
  const avg=average();
  $("#strengthWeakness").innerHTML=`<div class="analysis-line"><span>ภาพรวม</span><strong>${avg.toFixed(1)}%</strong></div><div class="analysis-line"><span>คะแนนสูงสุด</span><strong>${Math.max(...history.map(x=>x.percent))}%</strong></div><div class="analysis-line"><span>คะแนนต่ำสุด</span><strong>${Math.min(...history.map(x=>x.percent))}%</strong></div>`;
}
function renderAll(){history=dataService.getHistory();renderDashboard();renderHistory();renderAnalytics();}
function startTimer(){
  clearInterval(timerInterval);secondsLeft=900;updateTimer();
  timerInterval=setInterval(()=>{secondsLeft--;updateTimer();if(secondsLeft<=0){clearInterval(timerInterval);finishExam(true);}},1000);
}
function updateTimer(){const m=String(Math.floor(secondsLeft/60)).padStart(2,"0"),s=String(secondsLeft%60).padStart(2,"0");$("#timer").textContent=`${m}:${s}`;}
function startExam(){
  const profileId = dataService.getActiveProfileId();
  const recordsMap = dataService.getAdaptiveRecords("question", profileId);
  const recentIds = dataService.getRecentSelection("question", profileId);
  examQuestions = selectAdaptiveItems({
    items: questions,
    itemType: "question",
    count: questions.length,
    recordsMap,
    recentIds
  });
  dataService.saveRecentSelection("question", examQuestions.map(q=>q.id), profileId);
  examRecordedIds = new Set();
  currentIndex=0;answers=Array(examQuestions.length).fill(null);examStarted=true;
  $("#examIntro").classList.add("hidden");$("#examResult").classList.add("hidden");$("#examWorkspace").classList.remove("hidden");
  startTimer();renderQuestion();reportExamActivity();
}
function renderQuestion(){
  const q=examQuestions[currentIndex];
  $("#questionCounter").textContent=`ข้อ ${currentIndex+1} จาก ${examQuestions.length}`;
  $("#questionNumber").textContent=`QUESTION ${String(currentIndex+1).padStart(2,"0")}`;
  $("#questionText").textContent=q.question;
  $("#answeredCounter").textContent=`ตอบแล้ว ${answers.filter(x=>x!==null).length}/${examQuestions.length}`;
  $("#examProgress").style.width=`${((currentIndex+1)/examQuestions.length)*100}%`;
  updateMemoryBadge($("#examMemoryBadge"), "question", q.id);
  $("#answerOptions").innerHTML=q.options.map((o,i)=>`<label class="option ${answers[currentIndex]===i?"selected":""}"><input type="radio" name="answer" value="${i}" ${answers[currentIndex]===i?"checked":""}><span class="option-key">${"ABCD"[i]}.</span><span>${o}</span></label>`).join("");
  $$("#answerOptions input").forEach(input=>input.addEventListener("change",e=>{answers[currentIndex]=Number(e.target.value);renderQuestion();}));
  $("#prevQuestion").disabled=currentIndex===0;
  $("#nextQuestion").textContent=currentIndex===examQuestions.length-1?"กลับไปตรวจคำตอบ":"ถัดไป →";
}
function finishExam(auto=false){
  if(!examStarted)return;
  if(!auto && answers.some(x=>x===null)){if(!confirm(`ยังตอบไม่ครบ ${answers.filter(x=>x===null).length} ข้อ ต้องการส่งคำตอบหรือไม่?`))return;}
  clearInterval(timerInterval);examStarted=false;
  const details=examQuestions.map((q,i)=>({id:q.id,question:q.question,selected:answers[i],correct:q.answer,options:q.options,explanation:q.explanation,isCorrect:answers[i]===q.answer}));
  // Record each answered question once into Adaptive Learning (leave unanswered as Level 0 / unassessed).
  for(const item of details){
    if(item.selected !== null){
      recordAdaptiveOutcome("question", item.id, item.isCorrect ? "correct" : "wrong", examRecordedIds);
    }
  }
  const correct=details.filter(x=>x.isCorrect).length;
  const attempt={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),date:new Date().toISOString(),title:"English Vocabulary Diagnostic Test",total:examQuestions.length,correct,percent:Math.round(correct/examQuestions.length*100),details};
  dataService.saveAttempt(attempt);history=dataService.getHistory();
  $("#examWorkspace").classList.add("hidden");$("#examResult").classList.remove("hidden");
  $("#examResult").innerHTML=`<div class="panel result-score"><span class="eyebrow">TEST COMPLETED</span><div class="score-circle">${attempt.percent}%</div><h2>${correct} / ${examQuestions.length} คะแนน</h2><p class="muted">${auto?"หมดเวลาทำข้อสอบแล้ว ระบบส่งคำตอบให้อัตโนมัติ":"บันทึกผลการสอบเรียบร้อยแล้ว"}</p><button class="btn primary" id="backDashboard">กลับหน้าภาพรวม</button><button class="btn secondary" id="retryExam">ทำข้อสอบอีกครั้ง</button></div><div class="panel"><h2>เฉลยและคำอธิบายรายข้อ</h2><div class="review-list">${details.map((d,i)=>`<div class="review-item ${d.isCorrect?"correct":"wrong"}"><strong>${i+1}. ${d.question}</strong><p>คำตอบของคุณ: ${d.selected===null?"ไม่ได้ตอบ":`${"ABCD"[d.selected]}. ${d.options[d.selected]}`}<br>เฉลย: ${"ABCD"[d.correct]}. ${d.options[d.correct]}</p><p>${d.explanation}</p></div>`).join("")}</div></div>`;
  $("#backDashboard").addEventListener("click",()=>navigate("dashboard"));
  $("#retryExam").addEventListener("click",startExam);
  renderAll();
  reportExamActivity();
}
$("#startExam").addEventListener("click",startExam);
$("#prevQuestion").addEventListener("click",()=>{if(currentIndex>0){currentIndex--;renderQuestion();}});
$("#nextQuestion").addEventListener("click",()=>{if(currentIndex<examQuestions.length-1){currentIndex++;renderQuestion();}else{currentIndex=0;renderQuestion();}});
$("#submitExam").addEventListener("click",()=>finishExam(false));

// A1 vocabulary practice: bilingual prompt direction, four randomized answers + E = ไม่รู้.

// CEFR vocabulary counts and availability
const vocabCounts = getVocabularyCounts();
const levelAvailability = getLevelAvailability();

const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

// Update total vocabulary counts
$("#vocabBankCount").textContent =
  vocabCounts.all.toLocaleString("th-TH");

$("#vocabHeaderCount").textContent =
  vocabCounts.all.toLocaleString("th-TH");

// Update individual CEFR level counts
CEFR_LEVELS.forEach(level => {
  const countEl = $(`#count${level}`);

  if (countEl) {
    countEl.textContent =
      (vocabCounts[level] ?? 0).toLocaleString("th-TH");
  }
});

// Update all-level count
$("#countAll").textContent =
  vocabCounts.all.toLocaleString("th-TH");

// Determine highest available CEFR level
const highestAvailableLevel = ["C2", "C1", "B2", "B1", "A2", "A1"]
  .find(level => levelAvailability[level]) || "B2";

$(".level-all b").textContent = `A1–${highestAvailableLevel}`;

// Update C1 and C2 cards
const levelDescriptions = {
  C1: "Advanced",
  C2: "Proficiency"
};

["C1", "C2"].forEach(level => {
  // Find card using data-level, not level-pending
  const card = $(`[data-level="${level}"]`);

  if (!card) {
    console.warn(`CEFR card not found: ${level}`);
    return;
  }

  const input = card.querySelector(
    `input[name="vocabLevel"][value="${level}"]`
  );

  const small = card.querySelector("small");

  const count = vocabCounts[level] ?? 0;
  const available = Boolean(levelAvailability[level]) && count > 0;

  // Enable or disable the level
  if (input) {
    input.disabled = !available;
  }

  // Apply pending style only when unavailable
  card.classList.toggle("level-pending", !available);

  // Update card description and count
  if (small) {
    if (available) {
      small.innerHTML =
        `${levelDescriptions[level]} · <i id="count${level}">${count.toLocaleString("th-TH")}</i> คำ`;
    } else {
      small.textContent = "Coming soon";
    }
  }
});

function resetVocabSetup(){
  clearTimeout(vocabFlashTimer);
  vocabFlashTimer=null;
  vocabActive=false;
  vocabQuestions=[];
  vocabAnswers=[];
  vocabRevealed=[];
  vocabIndex=0;
  $("#vocabWorkspace").classList.add("hidden");
  $("#vocabResult").classList.add("hidden");
  $("#vocabIntro").classList.remove("hidden");
  reportExamActivity();
}
function startVocabPractice(retryIds = []){
  const isRetry = retryIds.length > 0;
  const count = $("input[name='vocabQuestionCount']:checked").value;
  const level = isRetry ? vocabRoundLevel : $("input[name='vocabLevel']:checked").value;
  const available = level === "all" ? vocabCounts.all : vocabCounts[level];
  const profileId = dataService.getActiveProfileId();
  const adaptiveRecords = dataService.getAdaptiveRecords("vocabulary", profileId);
  const recentIds = dataService.getRecentSelection("vocabulary", profileId);
  const words = selectVocabulary({
    count: isRetry ? retryIds.length : count,
    level,
    retryIds,
    adaptiveRecords,
    recentIds
  });
  if(!words.length){alert("ไม่พบคำศัพท์สำหรับรอบฝึกนี้");return;}
  if(!isRetry && count !== "all" && Number(count)>available) alert(`ระดับ ${level} มี ${available} คำ ระบบจะเริ่มฝึกเท่าที่มี`);
  if(!isRetry){
    dataService.saveRecentSelection("vocabulary", words.map(w=>w.id), profileId);
  }
  vocabRoundLevel = level;
  vocabQuestions = createVocabQuestions(words);
  vocabAnswers = Array(vocabQuestions.length).fill(null);
  vocabRevealed = Array(vocabQuestions.length).fill(false);
  vocabRecordedIds = new Set();
  vocabIndex = 0;
  vocabActive = true;
  $("#vocabIntro").classList.add("hidden");
  $("#vocabResult").classList.add("hidden");
  $("#vocabWorkspace").classList.remove("hidden");
 $("#vocabQuestionTag").textContent = isRetry ? `แก้มือ · ${level}` : `${level}`;
  $("#vocabFinish").textContent = isRetry ? "จบรอบแก้มือและดูคะแนน" : "ส่งคำตอบและดูคะแนน";
  $("#instantRevealToggle").checked = vocabInstantReveal;
  $("#flashModeToggle").checked = vocabFlashMode;
  renderVocabQuestion();
  $("#vocabWorkspace").scrollIntoView({behavior:"smooth",block:"start"});
  reportExamActivity();
}
function vocabAnswerLabel(question, selection){
  if(selection === null || selection === undefined) return "ยังไม่ได้เลือก";
  if(selection === 4) return "E. ไม่รู้";
  return `${"ABCD"[selection]}. ${question.options[selection]}`;
}
function vocabCorrectMapping(question){
  const partOfSpeech = question.word.pos ? ` · ${question.word.pos}${question.word.posThai ? ` (${question.word.posThai})` : ""}` : "";
  return `${question.word.word} = ${question.word.meaningTh}${partOfSpeech}`;
}
function renderVocabFeedback(question, selected){
  const feedback = $("#vocabFeedback");
  if(!vocabRevealed[vocabIndex]){
    feedback.className = "vocab-feedback hidden";
    feedback.innerHTML = "";
    return;
  }
  const isCorrect = selected !== null && selected !== 4 && selected === question.answerIndex;
  const isUnknown = selected === null || selected === 4;
  feedback.hidden = true;

/* เผื่ออยากเปิดกลับมาใช้ทีหลัง
feedback.hidden = false;
feedback.className = `vocab-feedback ${isCorrect?"is-correct":isUnknown?"":"is-wrong"}`;
const heading = isCorrect ? "ถูกต้อง! +1 คะแนน" : isUnknown ? "ข้อนี้นับเป็นไม่รู้ · 0 คะแนน" : "ยังไม่ถูก · −0.5 คะแนน";
const note = isCorrect ? "เยี่ยมมาก รักษาความแม่นยำไว้!" : isUnknown ? "จดจำคำนี้ไว้ แล้วกลับมาเอาคืนในรอบแก้มือ" : "ไม่เป็นไร อ่านคำแปลให้แม่น แล้วกลับมาแก้มือได้";
feedback.innerHTML = `<strong>${heading}</strong><span>${note}</span><br><b>เฉลย: ${vocabCorrectMapping(question)}</b>`;
*/
}
function renderVocabQuestion(){
  if(!vocabQuestions.length) return;
  const q = vocabQuestions[vocabIndex];
  const selected = vocabAnswers[vocabIndex];
  const revealed = vocabRevealed[vocabIndex];
  $("#vocabQuestionCounter").textContent = `ข้อ ${vocabIndex+1} จาก ${vocabQuestions.length}`;
  $("#vocabAnsweredCounter").textContent = `เลือกแล้ว ${vocabAnswers.filter(x=>x!==null).length}/${vocabQuestions.length}`;
  $("#vocabQuestionNumber").textContent = `QUESTION ${String(vocabIndex+1).padStart(2,"0")}`;
  $("#vocabPromptLabel").textContent = q.promptLabel;
  $("#vocabQuestionText").textContent = q.prompt;
  $("#vocabProgress").style.width = `${((vocabIndex+1)/vocabQuestions.length)*100}%`;
  updateMemoryBadge($("#vocabMemoryBadge"), "vocabulary", q.id);
  const optionMarkup = q.options.map((option,index)=>{
    const isSelected = selected === index;
    const isCorrectOption = revealed && index === q.answerIndex;
    const isWrongOption = revealed && isSelected && index !== q.answerIndex;
    const classes = ["option",isSelected?"selected":"",isCorrectOption?"correct-option":"",isWrongOption?"wrong-option":"",revealed?"disabled":""].filter(Boolean).join(" ");
    return `<label class="${classes}"><input type="radio" name="vocabAnswer" value="${index}" ${isSelected?"checked":""} ${revealed?"disabled":""}><span class="option-key">${"ABCD"[index]}.</span><span>${option}</span></label>`;
  }).join("");
  const unknownMarkup = `<label class="option ${selected===4?"selected":""} ${revealed?"disabled":""}"><input type="radio" name="vocabAnswer" value="4" ${selected===4?"checked":""} ${revealed?"disabled":""}><span class="option-key">E.</span><span>ไม่รู้</span></label>`;
  $("#vocabOptions").innerHTML = optionMarkup + unknownMarkup;
  if(!revealed){
    $$("#vocabOptions input").forEach(input=>input.addEventListener("change",e=>{
      if(vocabRevealed[vocabIndex]) return;
      vocabAnswers[vocabIndex] = Number(e.target.value);
      if(vocabInstantReveal || vocabFlashMode){
        vocabRevealed[vocabIndex] = true;
        recordVocabAnswerOnce(q, vocabAnswers[vocabIndex]);
      }
      renderVocabQuestion();
      if(vocabFlashMode) scheduleFlashAdvance(vocabIndex);
    }));
  }
  renderVocabFeedback(q,selected);
  $("#vocabPrev").disabled = vocabIndex===0;
  $("#vocabNext").textContent = revealed ? (vocabIndex===vocabQuestions.length-1 ? "ดูผลคะแนน →" : "ข้อถัดไป →") : "เฉลยคำตอบ →";
}
function recordVocabAnswerOnce(question, selected){
  if(!question || selected === null || selected === undefined) return;
  const outcome = selected === 4 ? "unknown" : selected === question.answerIndex ? "correct" : "wrong";
  recordAdaptiveOutcome("vocabulary", question.id, outcome, vocabRecordedIds);
}
function scheduleFlashAdvance(questionIndex){
  clearTimeout(vocabFlashTimer);
  vocabFlashTimer=setTimeout(()=>{
    if(vocabActive && vocabFlashMode && vocabIndex===questionIndex && vocabRevealed[questionIndex]) advanceVocabQuestion();
  },2000);
}
function advanceVocabQuestion(){
  clearTimeout(vocabFlashTimer);
  vocabFlashTimer=null;
  if(!vocabActive) return;
  if(!vocabRevealed[vocabIndex]){
    if(vocabAnswers[vocabIndex]===null) vocabAnswers[vocabIndex]=4;
    vocabRevealed[vocabIndex]=true;
    recordVocabAnswerOnce(vocabQuestions[vocabIndex], vocabAnswers[vocabIndex]);
    renderVocabQuestion();
    return;
  }
  if(vocabIndex < vocabQuestions.length-1){
    vocabIndex += 1;
    renderVocabQuestion();
  }else finishVocabPractice(false);
}
function finishVocabPractice(force){
  if(!vocabActive) return;
  clearTimeout(vocabFlashTimer);
  vocabFlashTimer=null;
  const unanswered = vocabAnswers.filter(x=>x===null).length;
  if(!force && unanswered>0 && !confirm(`ยังไม่ได้เลือก ${unanswered} ข้อ จะนับเป็น “ไม่รู้” และส่งผลเลยหรือไม่?`)) return;
  // Record any explicitly answered (not yet revealed) items once; leave untouched null items unassessed.
  vocabQuestions.forEach((question, index)=>{
    const selected = vocabAnswers[index];
    if(selected !== null && selected !== undefined){
      recordVocabAnswerOnce(question, selected);
    }
  });
  const result = scoreVocabAnswers(vocabQuestions,vocabAnswers);
  const attempt = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    date: new Date().toISOString(),
    title: `${vocabRoundLevel === "all" ? "A1–B2" : vocabRoundLevel} Vocabulary · คลังคำศัพท์`,
    category: "CEFR Vocabulary",
    cefrLevel: vocabRoundLevel,
    total: vocabQuestions.length,
    correct: result.correct,
    wrong: result.wrong,
    unknown: result.unknown,
    score: result.score,
    percent: Number(result.percent.toFixed(1)),
    details: result.details
  };
  dataService.saveAttempt(attempt);
  history = dataService.getHistory();
  vocabActive = false;
  $("#vocabWorkspace").classList.add("hidden");
  $("#vocabResult").classList.remove("hidden");
  renderVocabResult(attempt);
  renderAll();
  $("#vocabResult").scrollIntoView({behavior:"smooth",block:"start"});
  reportExamActivity();
}
function renderVocabResult(attempt){
  const retryIds = getRetryIds(attempt.details);
  const scoreText = Number(attempt.score).toFixed(1);
  const review = attempt.details.map((item, index) => {
    const statusText = item.status === "correct" ? "ถูกต้อง" : item.status === "wrong" ? "ตอบผิด" : "ไม่รู้";
    const selectedText = vocabAnswerLabel({ options: item.options }, item.selected);
    const correctText = item.direction === "en-th" ? item.word.meaningTh : item.word.word;
    return `<article class="vocab-review-item ${item.status}">
      <strong>${index + 1}. ${item.prompt}</strong>
      <p>ผล: ${statusText} · คุณตอบ: ${selectedText}</p>
      <p class="vocab-review-answer">เฉลย: <b>${correctText}</b></p>
    </article>`;
  }).join("");
  $("#vocabResult").innerHTML = `
    <section class="vocab-result-score"><span class="eyebrow">PRACTICE COMPLETED · ${attempt.cefrLevel === "all" ? "A1–B2" : attempt.cefrLevel}</span><div class="score-number">${scoreText} / ${attempt.total}</div><h2>คะแนนสุทธิ</h2>
      <div class="vocab-result-summary">
        <div class="vocab-result-stat correct"><span>ตอบถูก</span><strong>${attempt.correct}</strong></div>
        <div class="vocab-result-stat wrong"><span>ตอบผิด</span><strong>${attempt.wrong}</strong></div>
        <div class="vocab-result-stat unknown"><span>ไม่รู้</span><strong>${attempt.unknown}</strong></div>
        <div class="vocab-result-stat"><span>คะแนนคิดเป็น</span><strong>${Number(attempt.percent).toFixed(1)}%</strong></div>
      </div>
      <div class="vocab-result-actions">
        ${retryIds.length?`<button class="btn vengeance" id="vocabRevenge">กูแค้น ไอ้เหี้ยกูแค้น 🔥 (${retryIds.length} คำ)</button>`:`<span class="score-pill">ยอดเยี่ยม! ไม่มีคำที่ต้องแก้มือ</span>`}
        <button class="btn primary" id="vocabNewRound">สุ่มชุดใหม่</button>
        <button class="btn secondary" id="vocabHome">กลับหน้าหลัก</button>
      </div>
    </section>
    <section class="panel vocab-review-panel"><h2>สรุปคำตอบและเฉลยรายข้อ</h2>${review}</section>`;
  const revenge = $("#vocabRevenge");
  if(revenge) revenge.addEventListener("click",()=>startVocabPractice(retryIds));
  $("#vocabNewRound").addEventListener("click",()=>{
    resetVocabSetup();
    $("#vocabIntro").scrollIntoView({behavior:"smooth",block:"start"});
  });
  $("#vocabHome").addEventListener("click",()=>navigate("dashboard"));
}
$("#startVocabPractice").addEventListener("click",()=>startVocabPractice());
$("#vocabPrev").addEventListener("click",()=>{clearTimeout(vocabFlashTimer);vocabFlashTimer=null;if(vocabIndex>0){vocabIndex-=1;renderVocabQuestion();}});
$("#vocabNext").addEventListener("click",advanceVocabQuestion);
$("#vocabFinish").addEventListener("click",()=>finishVocabPractice(false));
$("#instantRevealToggle").addEventListener("change",e=>{
  vocabInstantReveal = e.target.checked;
  if(vocabInstantReveal && vocabAnswers[vocabIndex]!==null){
    vocabRevealed[vocabIndex]=true;
    recordVocabAnswerOnce(vocabQuestions[vocabIndex], vocabAnswers[vocabIndex]);
  }
  renderVocabQuestion();
});
$("#flashModeToggle").addEventListener("change",e=>{
  vocabFlashMode=e.target.checked;
  clearTimeout(vocabFlashTimer);
  vocabFlashTimer=null;
  if(vocabFlashMode && vocabAnswers[vocabIndex]!==null){
    vocabRevealed[vocabIndex]=true;
    recordVocabAnswerOnce(vocabQuestions[vocabIndex], vocabAnswers[vocabIndex]);
    renderVocabQuestion();
    scheduleFlashAdvance(vocabIndex);
  }
});

$$(".memory-filter-btn").forEach(btn=>{
  btn.addEventListener("click",()=>{
    memoryFilter = btn.dataset.memoryFilter;
    memoryDetailLimit = 30;
    memoryDetailQuery = "";
    const searchInput = $("#memoryDetailSearch");
    if(searchInput) searchInput.value = "";
    renderMemoryDashboard();
  });
});
const memoryDetailSearch = $("#memoryDetailSearch");
if(memoryDetailSearch){
  memoryDetailSearch.addEventListener("input",()=>{
    memoryDetailQuery = memoryDetailSearch.value;
    memoryDetailLimit = 30;
    renderMemoryDetailPanel(lastMemorySummary);
  });
}
const memoryDetailClose = $("#memoryDetailClose");
if(memoryDetailClose){
  memoryDetailClose.addEventListener("click",()=>{
    selectedMemoryLevel = null;
    renderMemoryDashboard();
  });
}
const memoryDetailMore = $("#memoryDetailMore");
if(memoryDetailMore){
  memoryDetailMore.addEventListener("click",()=>{
    memoryDetailLimit += 30;
    renderMemoryDetailPanel(lastMemorySummary);
  });
}

$("#profileForm").addEventListener("submit",e=>{e.preventDefault();profile={name:$("#profileName").value.trim()||"ผู้เข้าสอบ",goal:$("#profileGoal").value.trim()};dataService.saveProfile(profile);setProfileUI();alert("บันทึกโปรไฟล์แล้ว");});
function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
$("#exportHistory").addEventListener("click",()=>downloadJSON({history:dataService.getHistory()},"teacher-exam-history.json"));
$("#exportAll").addEventListener("click",()=>downloadJSON(dataService.exportAll(),"teacher-exam-backup.json"));
$("#importFile").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!data.profile&&!Array.isArray(data.history))throw new Error("รูปแบบไฟล์ไม่ถูกต้อง");if(!confirm("การนำเข้าจะเขียนทับข้อมูลโปรไฟล์และประวัติเดิม ต้องการดำเนินการหรือไม่?"))return;dataService.importAll(data);profile=dataService.getProfile();currentSettings=dataService.getSettings(profile.id);applyAppSettings(currentSettings);setProfileUI();loadProfileImage();renderAll();alert("นำเข้าข้อมูลสำเร็จ");}catch(err){alert("ไม่สามารถนำเข้าไฟล์ได้: "+err.message);}e.target.value="";});

setProfileUI();renderNavigationSettingsControls();renderDockNavigation();renderAll();loadProfileImage();

/* ==========================================================================
   Christmas Snowfall Generator
   ========================================================================== */
function updateChristmasSnow() {
  const layer = document.getElementById('snowLayer');
  if (!layer) return;

  const isChristmas = document.body.getAttribute('data-color-theme') === 'christmas';

  // ถ้าไม่ได้อยู่ธีมคริสต์มาส ให้ล้างทิ้งเพื่อไม่ให้กินเครื่อง
  if (!isChristmas) {
    layer.innerHTML = '';
    return;
  }

  // ถ้ามีเกล็ดหิมะอยู่แล้ว ไม่ต้องสร้างซ้ำ
  if (layer.children.length > 0) return;

  const rand = (min, max) => Math.random() * (max - min) + min;
  const count = window.innerWidth < 640 ? 22 : 36;

  for (let i = 0; i < count; i++) {
    const flake = document.createElement('span');
    const size = rand(3.5, 8.5);
    flake.className = 'snowflake';
    flake.style.width = `${size}px`;
    flake.style.height = `${size}px`;
    flake.style.left = `${rand(0, 100)}%`;
    flake.style.setProperty('--dur', `${rand(8, 17)}s`);
    flake.style.setProperty('--delay', `${rand(-16, 0)}s`);
    flake.style.setProperty('--sway', `${rand(-45, 45)}px`);
    flake.style.setProperty('--op', rand(0.55, 0.95).toFixed(2));
    layer.appendChild(flake);
  }
}

new MutationObserver(updateChristmasSnow).observe(document.body, {
  attributes: true,
  attributeFilter: ['data-color-theme']
});
updateChristmasSnow();