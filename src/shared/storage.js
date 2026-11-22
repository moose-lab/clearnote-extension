export const DEFAULT_SETTINGS = {
  explainLang: "zh", // "zh" | "en" - 语法纠错讲解语言
  doubleCopyTrigger: true, // 连按两次 Cmd+C / Ctrl+C 唤起翻译卡片（中/日/韩高频习惯）
  selectionDotTrigger: true, // 选中文字后在角落显示安静小图标，点击才展开，不遮挡原文
  autoReadClipboard: true, // 打开插件或侧边栏聚焦时自动读取最新剪贴板文本
  onboardingCompleted: false,
  aiSurveySubmitted: false
};

// 独立线上服务接口：自动回收 Chrome 应用商店第三方用户的 AI 进阶功能调研数据
export const SURVEY_WEBHOOK_URL = "https://clearnote-service.moosemosse19.workers.dev/api/survey";

export async function getSettings() {
  const data = await chrome.storage.local.get(["settings"]);
  return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
}

export async function updateSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

export async function getHistory() {
  const data = await chrome.storage.local.get(["history"]);
  return Array.isArray(data.history) ? data.history : [];
}

export async function addHistoryItem(item) {
  if (!item || !item.sourceText || !item.sourceText.trim()) return;
  const current = await getHistory();
  const normalized = item.sourceText.trim();
  const filtered = current.filter((x) => x.sourceText !== normalized);
  const next = [
    {
      id: Date.now().toString(36),
      sourceText: normalized,
      resultText: item.resultText || "",
      direction: item.direction || "",
      timestamp: Date.now()
    },
    ...filtered
  ].slice(0, 8);
  await chrome.storage.local.set({ history: next });
  return next;
}

export async function clearHistory() {
  await chrome.storage.local.set({ history: [] });
  return [];
}

export async function saveAiSurveyResponse(payload) {
  const data = await chrome.storage.local.get(["aiSurveyResponses"]);
  const list = Array.isArray(data.aiSurveyResponses) ? data.aiSurveyResponses : [];
  const entry = {
    ...payload,
    submittedAt: new Date().toISOString()
  };
  list.push(entry);
  await chrome.storage.local.set({ aiSurveyResponses: list });
  await updateSettings({ aiSurveySubmitted: true });

  if (SURVEY_WEBHOOK_URL) {
    try {
      await fetch(SURVEY_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry)
      });
    } catch (_) {
      // 离线或未联通时静默保留在本地存储中，不影响用户体验
    }
  }
  return entry;
}
