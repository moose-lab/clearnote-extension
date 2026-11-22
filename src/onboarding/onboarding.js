const demoMessageText = document.getElementById("demoMessageText");
const tryTranslateDemoBtn = document.getElementById("tryTranslateDemoBtn");
const translateDemoResult = document.getElementById("translateDemoResult");

const demoGrammarText = document.getElementById("demoGrammarText");
const tryGrammarDemoBtn = document.getElementById("tryGrammarDemoBtn");
const grammarDemoResult = document.getElementById("grammarDemoResult");
const demoLangZh = document.getElementById("demoLangZh");
const demoLangEn = document.getElementById("demoLangEn");

const trySidePanelBtn = document.getElementById("trySidePanelBtn");
const onboardDoubleCopy = document.getElementById("onboardDoubleCopy");
const onboardSelectDot = document.getElementById("onboardSelectDot");
const finishOnboardingBtn = document.getElementById("finishOnboardingBtn");

let explainLang = "zh";
let cachedDemoGrammar = null;

function sendMsg(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false });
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

trySidePanelBtn.addEventListener("click", async () => {
  const sample = demoMessageText.textContent.trim();
  const res = await sendMsg({
    type: "OPEN_SIDE_PANEL",
    initialText: sample,
    mode: "translate"
  });
  if (res?.ok) {
    trySidePanelBtn.textContent = "已在右侧打开伴读栏 ✓";
  }
});

tryTranslateDemoBtn.addEventListener("click", async () => {
  const sample = demoMessageText.textContent.trim();
  navigator.clipboard?.writeText(sample).catch(() => {});
  translateDemoResult.classList.add("visible");
  translateDemoResult.textContent = "正在为你实时翻译…";

  const res = await sendMsg({ type: "TRANSLATE_TEXT", text: sample });
  if (res?.ok && res.translatedText) {
    translateDemoResult.innerHTML = `
      <div style="font-size:12.5px;font-weight:700;color:#177961;margin-bottom:4px;">中文译文（已同步写入剪贴板历史）：</div>
      <div>${escapeHtml(res.translatedText)}</div>
    `;
  } else {
    translateDemoResult.innerHTML = `
      <div style="font-size:12.5px;font-weight:700;color:#177961;margin-bottom:4px;">中文译文示例：</div>
      <div>大家好，简单同步一下——客户把我们的评审会推迟到了周四下午，所以我们有更充裕的时间来打磨演示文稿。</div>
    `;
  }
});

function renderGrammarDemo() {
  if (!cachedDemoGrammar) return;
  const isZh = explainLang !== "en";
  const issues = cachedDemoGrammar.issues || [];

  grammarDemoResult.classList.add("visible");
  grammarDemoResult.innerHTML = `
    <div style="font-size:13px;font-weight:700;color:#177961;margin-bottom:6px;">
      ${isZh ? "✅ 修改后可直接发送的地道英文：" : "✅ Polished English Ready to Send:"}
    </div>
    <div style="font-weight:600;color:#0f172a;margin-bottom:10px;">
      ${escapeHtml(cachedDemoGrammar.correctedText)}
    </div>
    ${issues
      .map((it) => {
        const cat = isZh ? it.categoryZh : it.categoryEn;
        const why = isZh ? it.whyZh : it.whyEn;
        return `
          <div class="issue-mini">
            <div style="margin-bottom:5px;">
              <strong style="color:#92400e;font-size:12px;margin-right:6px;">[${escapeHtml(cat)}]</strong>
              <span class="wrong-tag">${escapeHtml(it.original)}</span>
              <span> → </span>
              <span class="right-tag">${escapeHtml(it.replacement)}</span>
            </div>
            <div style="color:#374151;font-size:14px;">💡 ${escapeHtml(why)}</div>
          </div>
        `;
      })
      .join("")}
  `;
}

tryGrammarDemoBtn.addEventListener("click", async () => {
  const sample = demoGrammarText.textContent.trim();
  grammarDemoResult.classList.add("visible");
  grammarDemoResult.textContent =
    explainLang === "en" ? "Checking grammar & phrasing…" : "正在检查语法与职场表达…";

  const res = await sendMsg({ type: "CHECK_GRAMMAR", text: sample });
  if (res?.ok) {
    cachedDemoGrammar = res;
    renderGrammarDemo();
  }
});

demoLangZh.addEventListener("click", () => {
  explainLang = "zh";
  demoLangZh.classList.add("active");
  demoLangEn.classList.remove("active");
  sendMsg({ type: "UPDATE_SETTINGS", patch: { explainLang: "zh" } });
  renderGrammarDemo();
});

demoLangEn.addEventListener("click", () => {
  explainLang = "en";
  demoLangEn.classList.add("active");
  demoLangZh.classList.remove("active");
  sendMsg({ type: "UPDATE_SETTINGS", patch: { explainLang: "en" } });
  renderGrammarDemo();
});

onboardDoubleCopy.addEventListener("change", () => {
  sendMsg({
    type: "UPDATE_SETTINGS",
    patch: { doubleCopyTrigger: onboardDoubleCopy.checked }
  });
});

onboardSelectDot.addEventListener("change", () => {
  sendMsg({
    type: "UPDATE_SETTINGS",
    patch: { selectionDotTrigger: onboardSelectDot.checked }
  });
});

finishOnboardingBtn.addEventListener("click", async () => {
  await sendMsg({
    type: "UPDATE_SETTINGS",
    patch: { onboardingCompleted: true }
  });
  finishOnboardingBtn.textContent = "🎉 设置已保存！现在去任意网页或点右上角图标试试吧";
});

(async () => {
  const res = await sendMsg({ type: "GET_SETTINGS" });
  if (res?.ok && res.settings) {
    explainLang = res.settings.explainLang || "zh";
    onboardDoubleCopy.checked = !!res.settings.doubleCopyTrigger;
    onboardSelectDot.checked = !!res.settings.selectionDotTrigger;
    demoLangZh.classList.toggle("active", explainLang !== "en");
    demoLangEn.classList.toggle("active", explainLang === "en");
  }
})();
