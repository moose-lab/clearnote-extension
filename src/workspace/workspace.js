import { resolveInputIntent, formatSourceLabel } from "../shared/intent.js";

const SAMPLE_SENTENCES = [
  "Hi Sarah, please kindly check the informations below. We discussed about this on last Friday, and I look forward to hear your feedbacks.",
  "I very appreciate if you could confirm about the schedule on next Monday. Please revert back to me if you are convenient.",
  "According to me, I suggest you to review the proposal first. How do you think about our new timeline?"
];

let sampleIndex = 0;
let currentMode = "translate";
let preferredTarget = "auto";
let settings = {
  explainLang: "zh",
  doubleCopyTrigger: true,
  selectionDotTrigger: true,
  autoReadClipboard: true,
  aiSurveySubmitted: false
};

let lastSeenClipboard = "";
let lastTranslateResult = null;
let lastGrammarResult = null;
let translateTimer = null;
let grammarTimer = null;
let translateRequestSeq = 0;
let grammarRequestSeq = 0;

// DOM refs
const tabTranslate = document.getElementById("tabTranslate");
const tabGrammar = document.getElementById("tabGrammar");
const sectionTranslate = document.getElementById("sectionTranslate");
const sectionGrammar = document.getElementById("sectionGrammar");
const sourceContextText = document.getElementById("sourceContextText");
const syncPageSelectionBtn = document.getElementById("syncPageSelectionBtn");

const liveClipboardToggle = document.getElementById("liveClipboardToggle");
const pasteToTranslateBtn = document.getElementById("pasteToTranslateBtn");
const clearTranslateBtn = document.getElementById("clearTranslateBtn");
const translateInput = document.getElementById("translateInput");
const targetLangGroup = document.getElementById("targetLangGroup");
const translateStatusText = document.getElementById("translateStatusText");
const directionBadge = document.getElementById("directionBadge");
const translateOutput = document.getElementById("translateOutput");
const dictContainer = document.getElementById("dictContainer");
const translateActions = document.getElementById("translateActions");
const copyTranslationBtn = document.getElementById("copyTranslationBtn");
const sendToGrammarBtn = document.getElementById("sendToGrammarBtn");
const historySection = document.getElementById("historySection");
const historyList = document.getElementById("historyList");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

const explainZhBtn = document.getElementById("explainZhBtn");
const explainEnBtn = document.getElementById("explainEnBtn");
const trySampleBtn = document.getElementById("trySampleBtn");
const pasteToGrammarBtn = document.getElementById("pasteToGrammarBtn");
const grammarInput = document.getElementById("grammarInput");
const clearGrammarBtn = document.getElementById("clearGrammarBtn");
const runGrammarBtn = document.getElementById("runGrammarBtn");
const grammarOutputArea = document.getElementById("grammarOutputArea");

const openSidePanelBtn = document.getElementById("openSidePanelBtn");
const openPrefsBtn = document.getElementById("openPrefsBtn");
const prefsModal = document.getElementById("prefsModal");
const closePrefsBtn = document.getElementById("closePrefsBtn");
const prefDoubleCopy = document.getElementById("prefDoubleCopy");
const prefSelectionDot = document.getElementById("prefSelectionDot");
const prefAutoClip = document.getElementById("prefAutoClip");
const reopenOnboardingBtn = document.getElementById("reopenOnboardingBtn");
const exportSurveyDataBtn = document.getElementById("exportSurveyDataBtn");

const openSurveyBtn = document.getElementById("openSurveyBtn");
const surveyModal = document.getElementById("surveyModal");
const closeSurveyBtn = document.getElementById("closeSurveyBtn");
const cancelSurveyBtn = document.getElementById("cancelSurveyBtn");
const submitSurveyBtn = document.getElementById("submitSurveyBtn");
const surveyContactInput = document.getElementById("surveyContactInput");
const surveyBannerTitle = document.getElementById("surveyBannerTitle");
const surveyBannerDesc = document.getElementById("surveyBannerDesc");

const isSidePanel = document.body.getAttribute("data-view") === "sidepanel";

function sendMsg(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(res || { ok: false });
    });
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function flashBtn(btn, text) {
  const original = btn.textContent;
  btn.textContent = text;
  setTimeout(() => {
    btn.textContent = original;
  }, 1300);
}

// 兼容聚焦与侧边栏后台状态的剪贴板读取（依赖 manifest clipboardRead 权限）
async function readClipboardSmart() {
  try {
    if (navigator.clipboard?.readText && document.hasFocus()) {
      const t = await navigator.clipboard.readText();
      if (typeof t === "string") return t;
    }
  } catch (_) {}

  try {
    const helper = document.createElement("textarea");
    helper.style.position = "fixed";
    helper.style.left = "-9999px";
    helper.style.top = "0";
    document.body.appendChild(helper);
    helper.focus();
    document.execCommand("paste");
    const val = helper.value || "";
    helper.remove();
    return val;
  } catch (_) {
    return "";
  }
}

function switchTab(mode) {
  currentMode = mode;
  const isTranslate = mode === "translate";
  tabTranslate.classList.toggle("active", isTranslate);
  tabGrammar.classList.toggle("active", !isTranslate);
  sectionTranslate.classList.toggle("active", isTranslate);
  sectionGrammar.classList.toggle("active", !isTranslate);
}

function syncSettingsUI() {
  liveClipboardToggle.checked = !!settings.autoReadClipboard;
  prefDoubleCopy.checked = !!settings.doubleCopyTrigger;
  prefSelectionDot.checked = !!settings.selectionDotTrigger;
  prefAutoClip.checked = !!settings.autoReadClipboard;

  const isZh = settings.explainLang !== "en";
  explainZhBtn.classList.toggle("active", isZh);
  explainEnBtn.classList.toggle("active", !isZh);

  if (settings.aiSurveySubmitted) {
    surveyBannerTitle.textContent = "✅ 已记录你的 AI 进阶需求";
    surveyBannerDesc.textContent = "新功能内测准备好后我们会第一时间完善";
    openSurveyBtn.textContent = "补充想法";
  }
}

async function runTranslateNow(textOverride) {
  const text = (typeof textOverride === "string" ? textOverride : translateInput.value).trim();
  const reqId = ++translateRequestSeq;
  if (!text) {
    directionBadge.textContent = "中英实时互译";
    translateStatusText.textContent = "实时互译就绪";
    translateOutput.innerHTML = `<span class="empty-hint">复制一段英文工作消息，或在上方输入文字，这里会立刻显示清晰易读的译文。</span>`;
    dictContainer.style.display = "none";
    translateActions.style.display = "none";
    lastTranslateResult = null;
    return;
  }

  translateStatusText.textContent = "正在翻译…";
  const res = await sendMsg({
    type: "TRANSLATE_TEXT",
    text,
    preferredTarget
  });

  if (reqId !== translateRequestSeq) return;

  if (!res?.ok) {
    translateStatusText.textContent =
      res?.errorCode === "RATE_LIMITED" ? "通道繁忙" : "网络波动";
    translateOutput.innerHTML = `<span class="empty-hint">${escapeHtml(
      res?.error || "翻译暂时未响应，请检查网络后重试。"
    )} <button id="retryTranslateInlineBtn" class="text-btn" type="button" style="color:#177961;font-weight:600;margin-left:6px;">点击重试 ↻</button></span>`;
    dictContainer.style.display = "none";
    translateActions.style.display = "none";
    document
      .getElementById("retryTranslateInlineBtn")
      ?.addEventListener("click", () => runTranslateNow(text));
    return;
  }

  lastTranslateResult = res;
  directionBadge.textContent = res.directionLabel || "中英互译";
  translateStatusText.textContent = "已实时更新";
  translateOutput.textContent = res.translatedText;

  if (Array.isArray(res.dictionary) && res.dictionary.length > 0) {
    dictContainer.style.display = "block";
    dictContainer.innerHTML = res.dictionary
      .map(
        (d) =>
          `<div class="dict-line"><span class="dict-pos">${escapeHtml(
            d.pos
          )}</span>${escapeHtml(d.terms.join("；"))}</div>`
      )
      .join("");
  } else {
    dictContainer.style.display = "none";
  }

  translateActions.style.display = "flex";
  refreshHistory();
}

function renderGrammarResult() {
  const res = lastGrammarResult;
  const isZh = settings.explainLang !== "en";

  if (!res) {
    grammarOutputArea.innerHTML = `
      <div class="card">
        <div class="empty-hint">
          ${
            isZh
              ? "写完英文不敢直接发？粘贴到上方文本框，不仅会帮你改成自然得体的英文，还会用<strong>大白话</strong>告诉你原本哪里不自然、为什么这样改。"
              : "Paste your English email or message draft above. ClearNote will polish your grammar and explain <strong>why</strong> each change makes your English sound more natural."
          }
        </div>
      </div>
    `;
    return;
  }

  if (!res.ok) {
    grammarOutputArea.innerHTML = `<div class="card"><div class="empty-hint">暂时无法完成检查，请稍后重试。</div></div>`;
    return;
  }

  if (res.isChineseInput) {
    grammarOutputArea.innerHTML = `
      <div class="card corrected-card">
        <div class="result-header">
          <span class="badge-soft">${
            isZh ? "检测到中文内容 · 已为你译成英文草稿" : "Translated to English Draft"
          }</span>
        </div>
        <div class="readable-output">${escapeHtml(res.correctedText)}</div>
        <div class="result-actions">
          <button id="copyCorrectedDynamicBtn" class="primary-btn" type="button">
            ${isZh ? "一键复制英文草稿" : "Copy English Draft"}
          </button>
        </div>
      </div>
    `;
    document.getElementById("copyCorrectedDynamicBtn")?.addEventListener("click", (e) => {
      lastSeenClipboard = res.correctedText;
      navigator.clipboard.writeText(res.correctedText).catch(() => {});
      flashBtn(e.currentTarget, isZh ? "已复制 ✓" : "Copied ✓");
    });
    return;
  }

  const issues = Array.isArray(res.issues) ? res.issues : [];
  const diffHtml = (res.segments || [])
    .map((seg) =>
      seg.type === "change"
        ? `<span class="diff-highlight">${escapeHtml(seg.replacement)}</span>`
        : escapeHtml(seg.text)
    )
    .join("");

  const summaryBadge =
    issues.length > 0
      ? isZh
        ? `✨ 已优化 ${issues.length} 处语法与表达`
        : `✨ ${issues.length} Grammar & Phrasing Improvement${issues.length > 1 ? "s" : ""}`
      : isZh
        ? "✅ 表达地道自然"
        : "✅ Clear & Natural";

  const issuesListHtml =
    issues.length > 0
      ? `
        <div style="font-size:13px;font-weight:700;color:#4c5955;padding:2px 2px 0;">
          ${isZh ? "为什么要这样改（逐条讲解）：" : "Why these changes help:"}
        </div>
        <div class="issues-container">
          ${issues
            .map((item) => {
              const cat = isZh ? item.categoryZh : item.categoryEn;
              const why = isZh ? item.whyZh : item.whyEn;
              return `
                <div class="issue-item">
                  <div class="issue-change-row">
                    <span class="issue-cat">${escapeHtml(cat)}</span>
                    <span class="span-wrong">${escapeHtml(item.original)}</span>
                    <span style="color:#76847f;">→</span>
                    <span class="span-right">${escapeHtml(item.replacement)}</span>
                  </div>
                  <div class="issue-reason">💡 ${escapeHtml(why)}</div>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : `
        <div class="perfect-banner">
          🎉 ${
            isZh
              ? "没有发现语法错误或生硬搭配！这段英文清晰自然，可以放心发送。"
              : "No grammar or awkward phrasing issues found! Your message is clear, polite, and ready to send."
          }
        </div>
      `;

  grammarOutputArea.innerHTML = `
    <div class="card corrected-card">
      <div class="result-header">
        <span class="badge-soft">${escapeHtml(summaryBadge)}</span>
      </div>
      <div class="readable-output">${diffHtml}</div>
      <div class="result-actions">
        <button id="copyCorrectedDynamicBtn" class="primary-btn" type="button">
          ${isZh ? "一键复制修改后全文" : "Copy Corrected Text"}
        </button>
        <button id="translateCorrectedDynamicBtn" class="secondary-btn" type="button">
          ${isZh ? "查看中文意思确认无误" : "Check Chinese Meaning"}
        </button>
      </div>
    </div>
    ${issuesListHtml}
  `;

  document.getElementById("copyCorrectedDynamicBtn")?.addEventListener("click", (e) => {
    lastSeenClipboard = res.correctedText;
    navigator.clipboard.writeText(res.correctedText).catch(() => {});
    flashBtn(e.currentTarget, isZh ? "已复制 ✓" : "Copied ✓");
  });

  document.getElementById("translateCorrectedDynamicBtn")?.addEventListener("click", () => {
    translateInput.value = res.correctedText;
    preferredTarget = "zh-CN";
    syncTargetPills();
    switchTab("translate");
    runTranslateNow(res.correctedText);
  });
}

async function runGrammarNow(textOverride) {
  const text = (typeof textOverride === "string" ? textOverride : grammarInput.value).trim();
  const reqId = ++grammarRequestSeq;
  if (!text) {
    lastGrammarResult = null;
    renderGrammarResult();
    return;
  }

  const isZh = settings.explainLang !== "en";
  runGrammarBtn.textContent = isZh ? "检查中…" : "Checking…";
  runGrammarBtn.disabled = true;

  const res = await sendMsg({ type: "CHECK_GRAMMAR", text });
  if (reqId !== grammarRequestSeq) return;

  runGrammarBtn.textContent = isZh ? "立即检查语法" : "Check Grammar";
  runGrammarBtn.disabled = false;

  lastGrammarResult = res;
  renderGrammarResult();
}

async function refreshHistory() {
  const res = await sendMsg({ type: "GET_HISTORY" });
  const items = res?.history || [];
  if (!items.length) {
    historySection.style.display = "none";
    return;
  }
  historySection.style.display = "block";
  historyList.innerHTML = items
    .slice(0, 5)
    .map(
      (item, idx) => `
      <div class="history-item" data-idx="${idx}">
        <div class="history-src">${escapeHtml(item.sourceText)}</div>
        <div class="history-dst">${escapeHtml(item.resultText)}</div>
      </div>
    `
    )
    .join("");

  historyList.querySelectorAll(".history-item").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-idx"));
      const item = items[idx];
      if (!item) return;
      translateInput.value = item.sourceText;
      runTranslateNow(item.sourceText);
    });
  });
}

function syncTargetPills() {
  targetLangGroup.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-target") === preferredTarget);
  });
}

function updateSourceContextBar(source, isEditable = false, reason = "") {
  if (!sourceContextText) return;
  const label = formatSourceLabel(source, isEditable);
  sourceContextText.innerHTML = reason
    ? `来源：<strong>${escapeHtml(label)}</strong> · ${escapeHtml(reason)}`
    : `来源：<strong>${escapeHtml(label)}</strong>`;
}

async function getActivePageContext() {
  try {
    if (!chrome.tabs?.query || !chrome.tabs?.sendMessage) return { ok: false };
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs?.[0];
    if (!tab?.id) return { ok: false };

    return await new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: false });
        }
      }, 450);

      chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_CONTEXT" }, (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (chrome.runtime.lastError || !res?.ok) {
          resolve({ ok: false });
          return;
        }
        resolve(res);
      });
    });
  } catch (_) {
    return { ok: false };
  }
}

async function snapshotClipboardSilently() {
  try {
    const clip = (await readClipboardSmart()).trim();
    if (clip) lastSeenClipboard = clip;
  } catch (_) {}
}

async function applyRoutedInput({
  text,
  isEditable = false,
  source = "manual",
  modeOverride = null,
  preferredTargetOverride = null
}) {
  const clean = (text || "").trim();
  if (!clean) return false;

  const intent = resolveInputIntent({ text: clean, isEditable, source });
  const targetMode = modeOverride || intent.mode;
  const targetLang =
    preferredTargetOverride || (targetMode === "translate" ? intent.preferredTarget : "auto");

  updateSourceContextBar(source, isEditable, intent.reason);

  if (targetMode === "grammar") {
    grammarInput.value = clean;
    switchTab("grammar");
    await runGrammarNow(clean);
  } else {
    translateInput.value = clean;
    preferredTarget = targetLang;
    syncTargetPills();
    switchTab("translate");
    await runTranslateNow(clean);
  }
  return true;
}

async function tryAutoSyncClipboard(isInitialOpen = false) {
  if (!settings.autoReadClipboard) return;
  if (!isInitialOpen && currentMode !== "translate") return;

  const clip = (await readClipboardSmart()).trim();
  if (!clip || clip.length > 5000) return;

  if (clip !== lastSeenClipboard) {
    lastSeenClipboard = clip;
    // 仅在无页面选中而回退到剪贴板，或侧边栏检测到新复制内容时自动填入
    if (isInitialOpen || isSidePanel) {
      await applyRoutedInput({
        text: clip,
        isEditable: false,
        source: "clipboard"
      });
    }
  }
}

// 事件绑定
tabTranslate.addEventListener("click", () => switchTab("translate"));
tabGrammar.addEventListener("click", () => switchTab("grammar"));

syncPageSelectionBtn?.addEventListener("click", async () => {
  const ctx = await getActivePageContext();
  if (ctx?.ok && ctx.text) {
    await snapshotClipboardSilently();
    await applyRoutedInput({
      text: ctx.text,
      isEditable: !!ctx.isEditable,
      source: ctx.source || "page-selection"
    });
    flashBtn(syncPageSelectionBtn, "已同步 ✓");
  } else {
    flashBtn(syncPageSelectionBtn, "当前页无选中");
  }
});

translateInput.addEventListener("input", () => {
  updateSourceContextBar("manual", false);
  clearTimeout(translateTimer);
  translateTimer = setTimeout(() => runTranslateNow(), 520);
});

targetLangGroup.querySelectorAll(".pill-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    preferredTarget = btn.getAttribute("data-target") || "auto";
    syncTargetPills();
    runTranslateNow();
  });
});

pasteToTranslateBtn.addEventListener("click", async () => {
  const clip = (await readClipboardSmart()).trim();
  if (clip) {
    lastSeenClipboard = clip;
    updateSourceContextBar("clipboard", false, "手动粘贴剪贴板");
    translateInput.value = clip;
    runTranslateNow(clip);
  }
});

clearTranslateBtn.addEventListener("click", () => {
  translateInput.value = "";
  runTranslateNow("");
  translateInput.focus();
});

copyTranslationBtn.addEventListener("click", () => {
  if (!lastTranslateResult?.translatedText) return;
  lastSeenClipboard = lastTranslateResult.translatedText;
  navigator.clipboard.writeText(lastTranslateResult.translatedText).catch(() => {});
  flashBtn(copyTranslationBtn, "已复制译文 ✓");
});

sendToGrammarBtn.addEventListener("click", () => {
  if (!lastTranslateResult) return;
  // 智能选择英文那一段送去查语法（若原句是中文，则检查译出来的英文；若原句是英文，则检查原句）
  const englishCandidate =
    lastTranslateResult.sourceLang === "zh-CN"
      ? lastTranslateResult.translatedText
      : lastTranslateResult.sourceText;
  grammarInput.value = englishCandidate;
  switchTab("grammar");
  runGrammarNow(englishCandidate);
});

clearHistoryBtn.addEventListener("click", async () => {
  await sendMsg({ type: "CLEAR_HISTORY" });
  refreshHistory();
});

// 语法页事件
grammarInput.addEventListener("input", () => {
  updateSourceContextBar("manual", true);
  clearTimeout(grammarTimer);
  grammarTimer = setTimeout(() => runGrammarNow(), 550);
});

runGrammarBtn.addEventListener("click", () => runGrammarNow());

clearGrammarBtn.addEventListener("click", () => {
  grammarInput.value = "";
  lastGrammarResult = null;
  renderGrammarResult();
  grammarInput.focus();
});

pasteToGrammarBtn.addEventListener("click", async () => {
  const clip = (await readClipboardSmart()).trim();
  if (clip) {
    lastSeenClipboard = clip;
    updateSourceContextBar("clipboard", true, "粘贴剪贴板检查语法");
    grammarInput.value = clip;
    runGrammarNow(clip);
  }
});

trySampleBtn.addEventListener("click", () => {
  const sample = SAMPLE_SENTENCES[sampleIndex % SAMPLE_SENTENCES.length];
  sampleIndex += 1;
  grammarInput.value = sample;
  runGrammarNow(sample);
});

async function setExplainLang(lang) {
  settings.explainLang = lang;
  syncSettingsUI();
  await sendMsg({ type: "UPDATE_SETTINGS", patch: { explainLang: lang } });
  renderGrammarResult();
}

explainZhBtn.addEventListener("click", () => setExplainLang("zh"));
explainEnBtn.addEventListener("click", () => setExplainLang("en"));

// 偏好设置同步
liveClipboardToggle.addEventListener("change", async () => {
  const enabled = liveClipboardToggle.checked;
  settings.autoReadClipboard = enabled;
  prefAutoClip.checked = enabled;
  await sendMsg({ type: "UPDATE_SETTINGS", patch: { autoReadClipboard: enabled } });
  if (enabled) tryAutoSyncClipboard(true);
});

openSidePanelBtn?.addEventListener("click", async () => {
  const activeText =
    currentMode === "grammar" ? grammarInput.value.trim() : translateInput.value.trim();
  const res = await sendMsg({
    type: "OPEN_SIDE_PANEL",
    initialText: activeText,
    mode: currentMode,
    preferredTarget,
    isEditable: currentMode === "grammar"
  });
  if (res?.ok) {
    window.close();
  }
});

openPrefsBtn.addEventListener("click", () => prefsModal.classList.add("open"));
closePrefsBtn.addEventListener("click", () => prefsModal.classList.remove("open"));
prefsModal.addEventListener("click", (e) => {
  if (e.target === prefsModal) prefsModal.classList.remove("open");
});

prefDoubleCopy.addEventListener("change", () => {
  settings.doubleCopyTrigger = prefDoubleCopy.checked;
  sendMsg({ type: "UPDATE_SETTINGS", patch: { doubleCopyTrigger: prefDoubleCopy.checked } });
});
prefSelectionDot.addEventListener("change", () => {
  settings.selectionDotTrigger = prefSelectionDot.checked;
  sendMsg({ type: "UPDATE_SETTINGS", patch: { selectionDotTrigger: prefSelectionDot.checked } });
});
prefAutoClip.addEventListener("change", () => {
  settings.autoReadClipboard = prefAutoClip.checked;
  liveClipboardToggle.checked = prefAutoClip.checked;
  sendMsg({ type: "UPDATE_SETTINGS", patch: { autoReadClipboard: prefAutoClip.checked } });
});

reopenOnboardingBtn.addEventListener("click", () => {
  sendMsg({ type: "OPEN_ONBOARDING" });
});

exportSurveyDataBtn.addEventListener("click", async () => {
  const data = await chrome.storage.local.get(["aiSurveyResponses"]);
  const list = data.aiSurveyResponses || [];
  const blob = new Blob([JSON.stringify(list, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `clearnote-ai-survey-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

// AI 高阶需求用户调研交互
openSurveyBtn.addEventListener("click", () => surveyModal.classList.add("open"));
closeSurveyBtn.addEventListener("click", () => surveyModal.classList.remove("open"));
cancelSurveyBtn.addEventListener("click", () => surveyModal.classList.remove("open"));
surveyModal.addEventListener("click", (e) => {
  if (e.target === surveyModal) surveyModal.classList.remove("open");
});

document.querySelectorAll("[data-survey-group]").forEach((groupEl) => {
  const isMulti = groupEl.getAttribute("data-multi") === "true";
  groupEl.querySelectorAll(".choice-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (isMulti) {
        chip.classList.toggle("selected");
      } else {
        groupEl.querySelectorAll(".choice-chip").forEach((c) => c.classList.remove("selected"));
        chip.classList.add("selected");
      }
    });
  });
});

submitSurveyBtn.addEventListener("click", async () => {
  const collectGroup = (name) =>
    Array.from(
      document.querySelectorAll(`[data-survey-group="${name}"] .choice-chip.selected`)
    ).map((el) => el.getAttribute("data-val"));

  const payload = {
    scenes: collectGroup("scenes"),
    desiredFeatures: collectGroup("features"),
    preferredPlan: collectGroup("plan")[0] || "",
    noteOrContact: surveyContactInput.value.trim()
  };

  submitSurveyBtn.textContent = "提交中…";
  await sendMsg({ type: "SUBMIT_SURVEY", payload });
  settings.aiSurveySubmitted = true;
  syncSettingsUI();
  submitSurveyBtn.textContent = "已提交，感谢你 ✓";
  setTimeout(() => {
    surveyModal.classList.remove("open");
    submitSurveyBtn.textContent = "提交我的想法";
  }, 800);
});

// 初始化启动流程
async function init() {
  const res = await sendMsg({ type: "GET_SETTINGS" });
  if (res?.ok && res.settings) {
    settings = { ...settings, ...res.settings };
  }
  syncSettingsUI();
  refreshHistory();

  let handledInitialInput = false;

  // 优先级 1：来自网页悬浮卡“固定到侧边栏”传递过来的任务
  const store = await chrome.storage.local.get(["pendingWorkspaceTask"]);
  const task = store.pendingWorkspaceTask;
  if (task && task.text && Date.now() - (task.ts || 0) < 15000) {
    await chrome.storage.local.remove(["pendingWorkspaceTask"]);
    await snapshotClipboardSilently();
    await applyRoutedInput({
      text: task.text,
      isEditable: !!task.isEditable,
      source: task.source || "pending-task",
      modeOverride: task.mode || null,
      preferredTargetOverride: task.preferredTarget || null
    });
    handledInitialInput = true;
  }

  // 优先级 2：实时读取当前活跃标签页的选中文本或聚焦输入框内容（避免被过时剪贴板覆盖）
  if (!handledInitialInput) {
    const pageCtx = await getActivePageContext();
    if (pageCtx?.ok && pageCtx.text && pageCtx.text.length <= 5000) {
      await snapshotClipboardSilently();
      await applyRoutedInput({
        text: pageCtx.text,
        isEditable: !!pageCtx.isEditable,
        source: pageCtx.source || "page-selection"
      });
      handledInitialInput = true;
    }
  }

  // 优先级 3：页面无选中内容时，回退读取剪贴板
  if (!handledInitialInput) {
    await tryAutoSyncClipboard(true);
  }

  window.addEventListener("focus", () => {
    tryAutoSyncClipboard(false);
  });

  // 侧边栏伴读模式下，轻量监听剪贴板更新（仅当用户新复制内容时触发，不会覆盖已读取的页面选区）
  if (isSidePanel) {
    setInterval(() => {
      if (document.visibilityState === "visible") {
        tryAutoSyncClipboard(false);
      }
    }, 1200);
  }
}

init();
