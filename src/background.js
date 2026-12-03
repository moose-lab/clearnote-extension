import { translateText } from "./shared/translator.js";
import { checkEnglishGrammar } from "./shared/grammar.js";
import {
  getSettings,
  updateSettings,
  addHistoryItem,
  getHistory,
  clearHistory,
  saveAiSurveyResponse
} from "./shared/storage.js";

function setupContextMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "clearnote-translate",
      title: "轻译 ClearNote：翻译这段文字",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "clearnote-grammar",
      title: "轻译 ClearNote：检查英文语法与原因",
      contexts: ["selection"]
    });
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  setupContextMenus();
  const current = await getSettings();
  await updateSettings(current);

  if (details.reason === "install") {
    chrome.tabs.create({
      url: chrome.runtime.getURL("src/onboarding/onboarding.html")
    });
  }
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
});

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab?.id || !info.selectionText) return;
    const mode = info.menuItemId === "clearnote-grammar" ? "grammar" : "translate";
    chrome.tabs
      .sendMessage(tab.id, {
        type: "SHOW_INLINE_CARD",
        text: info.selectionText,
        mode
      })
      .catch(() => {
        // 如在特殊浏览器内置页无法展示悬浮卡片，静默忽略
      });
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "TRANSLATE_TEXT": {
        const res = await translateText(message.text, message.preferredTarget || "auto");
        if (res.ok && res.sourceText && message.saveHistory !== false) {
          await addHistoryItem({
            sourceText: res.sourceText,
            resultText: res.translatedText,
            direction: res.directionLabel
          });
        }
        sendResponse(res);
        break;
      }

      case "CHECK_GRAMMAR": {
        const res = await checkEnglishGrammar(message.text);
        sendResponse(res);
        break;
      }

      case "GET_SETTINGS": {
        const settings = await getSettings();
        sendResponse({ ok: true, settings });
        break;
      }

      case "UPDATE_SETTINGS": {
        const settings = await updateSettings(message.patch || {});
        sendResponse({ ok: true, settings });
        break;
      }

      case "GET_HISTORY": {
        const history = await getHistory();
        sendResponse({ ok: true, history });
        break;
      }

      case "CLEAR_HISTORY": {
        await clearHistory();
        sendResponse({ ok: true, history: [] });
        break;
      }

      case "OPEN_SIDE_PANEL": {
        try {
          const windowId =
            sender?.tab?.windowId ||
            message.windowId ||
            (await chrome.windows.getCurrent())?.id;
          if (chrome.sidePanel && windowId) {
            await chrome.sidePanel.open({ windowId });
            if (message.initialText) {
              await chrome.storage.local.set({
                pendingWorkspaceTask: {
                  text: message.initialText,
                  mode: message.mode || "translate",
                  preferredTarget: message.preferredTarget || "auto",
                  isEditable: !!message.isEditable,
                  source: message.source || "pending-task",
                  ts: Date.now()
                }
              });
            }
            sendResponse({ ok: true });
          } else {
            sendResponse({ ok: false, error: "当前浏览器版本不支持侧边栏" });
          }
        } catch (err) {
          sendResponse({ ok: false, error: err?.message || "无法打开侧边栏" });
        }
        break;
      }

      case "OPEN_ONBOARDING": {
        await chrome.tabs.create({
          url: chrome.runtime.getURL("src/onboarding/onboarding.html")
        });
        sendResponse({ ok: true });
        break;
      }

      case "SUBMIT_SURVEY": {
        const saved = await saveAiSurveyResponse(message.payload || {});
        sendResponse({ ok: true, saved });
        break;
      }

      default:
        sendResponse({ ok: false, error: "Unknown message type" });
    }
  })();

  return true; // 保持异步消息通道
});
