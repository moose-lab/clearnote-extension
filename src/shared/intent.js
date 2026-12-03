/**
 * 精准输入意图路由模块：
 * 根据文本来源（只读网页 vs 可编辑输入框）与文本语言（中文 vs 英文），
 * 确定唯一且可预测的处理模式与目标语言。
 */

export function classifyTextLanguage(text) {
  const sample = (text || "").trim();
  if (!sample) return "other";

  const cjkMatches = sample.match(/[\u4e00-\u9fff]/g) || [];
  const latinMatches = sample.match(/[a-zA-Z]/g) || [];

  const cjkCount = cjkMatches.length;
  const latinCount = latinMatches.length;
  const cjkRatio = cjkCount / Math.max(sample.length, 1);

  const isChinese =
    cjkCount >= 1 &&
    (cjkCount > latinCount ||
      (cjkCount >= 2 && (cjkRatio > 0.12 || cjkCount * 2 >= latinCount)));

  if (isChinese) return "zh";
  if (latinCount >= 1) return "en";
  return "other";
}

export function resolveInputIntent({ text = "", isEditable = false, source = "manual" } = {}) {
  const clean = (text || "").trim();
  const language = classifyTextLanguage(clean);

  if (isEditable) {
    if (language === "zh") {
      return {
        mode: "translate",
        preferredTarget: "en",
        language,
        isEditable: true,
        primaryLabel: "译成英文",
        secondaryMode: "grammar",
        secondaryLabel: "查语法",
        reason: "可编辑框中文 · 自动译为英文",
        source
      };
    }
    return {
      mode: "grammar",
      preferredTarget: "auto",
      language,
      isEditable: true,
      primaryLabel: "查语法",
      secondaryMode: "translate",
      secondaryLabel: "译",
      reason: "可编辑框英文 · 自动检查语法",
      source
    };
  }

  if (language === "zh") {
    return {
      mode: "translate",
      preferredTarget: "en",
      language,
      isEditable: false,
      primaryLabel: "译成英文",
      secondaryMode: "grammar",
      secondaryLabel: "查语法",
      reason: "只读中文 · 实时译为英文",
      source
    };
  }

  return {
    mode: "translate",
    preferredTarget: "zh-CN",
    language,
    isEditable: false,
    primaryLabel: "译成中文",
    secondaryMode: "grammar",
    secondaryLabel: "查语法",
    reason: "只读英文 · 实时译为中文",
    source
  };
}

export function formatSourceLabel(source, isEditable = false) {
  switch (source) {
    case "page-selection":
      return isEditable ? "当前输入框选中" : "当前网页选中";
    case "page-editable-value":
      return "当前聚焦输入框";
    case "pending-task":
      return "来自网页卡片";
    case "clipboard":
      return "剪贴板";
    case "manual":
      return "手动输入";
    default:
      return "当前输入";
  }
}
