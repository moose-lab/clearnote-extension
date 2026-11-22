(() => {
  if (window.__CLEARNOTE_INJECTED__) return;
  window.__CLEARNOTE_INJECTED__ = true;

  let settings = {
    explainLang: "zh",
    doubleCopyTrigger: true,
    selectionDotTrigger: true,
    autoReadClipboard: true
  };

  let lastCopyTime = 0;
  let hostEl = null;
  let shadowRoot = null;
  let dotEl = null;
  let cardEl = null;

  let currentText = "";
  let currentMode = "translate"; // "translate" | "grammar"
  let currentEditableContext = null; // 记录是否来自可编辑输入框，支持一键替换
  let cachedGrammarResult = null;
  let cachedTranslateResult = null;

  function loadSettings() {
    try {
      chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, (res) => {
        if (chrome.runtime.lastError) return;
        if (res?.ok && res.settings) {
          settings = { ...settings, ...res.settings };
        }
      });
    } catch (_) {}
  }

  loadSettings();

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.settings?.newValue) {
        settings = { ...settings, ...changes.settings.newValue };
        if (!settings.selectionDotTrigger) hideDot();
      }
    });
  } catch (_) {}

  function ensureShadowUI() {
    if (hostEl && shadowRoot) return;
    hostEl = document.createElement("div");
    hostEl.id = "clearnote-root-host";
    hostEl.style.all = "initial";
    hostEl.style.position = "fixed";
    hostEl.style.zIndex = "2147483646";
    hostEl.style.top = "0";
    hostEl.style.left = "0";
    hostEl.style.width = "0";
    hostEl.style.height = "0";
    hostEl.style.pointerEvents = "none";

    shadowRoot = hostEl.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      * {
        box-sizing: border-box;
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif;
      }

      .cn-dot {
        position: fixed;
        width: 32px;
        height: 32px;
        border-radius: 10px;
        background: #177961;
        color: #ffffff;
        box-shadow: 0 4px 14px rgba(17, 24, 39, 0.18), 0 0 0 2px #ffffff;
        display: none;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        pointer-events: auto;
        user-select: none;
        transition: transform 0.14s ease, background 0.14s ease;
        font-size: 14px;
        font-weight: 700;
        letter-spacing: -0.3px;
      }
      .cn-dot:hover {
        transform: scale(1.08);
        background: #12614e;
      }
      .cn-dot-badge {
        position: absolute;
        right: -3px;
        bottom: -3px;
        width: 12px;
        height: 12px;
        border-radius: 999px;
        background: #f59e0b;
        border: 1.5px solid #ffffff;
      }

      .cn-card {
        position: fixed;
        width: 400px;
        max-width: calc(100vw - 24px);
        max-height: min(520px, calc(100vh - 32px));
        background: #ffffff;
        color: #1f2937;
        border-radius: 16px;
        border: 1px solid #e5e7eb;
        box-shadow: 0 18px 42px rgba(15, 23, 42, 0.16), 0 4px 12px rgba(15, 23, 42, 0.06);
        display: none;
        flex-direction: column;
        pointer-events: auto;
        overflow: hidden;
        animation: cnFadeIn 0.15s ease-out;
      }

      @keyframes cnFadeIn {
        from { opacity: 0; transform: translateY(4px); }
        to { opacity: 1; transform: translateY(0); }
      }

      .cn-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 14px;
        background: #fafaf8;
        border-bottom: 1px solid #eef0f2;
        gap: 8px;
      }

      .cn-tabs {
        display: flex;
        background: #eef1ef;
        padding: 3px;
        border-radius: 10px;
        gap: 2px;
      }

      .cn-tab {
        border: none;
        background: transparent;
        color: #4b5563;
        font-size: 13px;
        font-weight: 600;
        padding: 5px 11px;
        border-radius: 8px;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .cn-tab.active {
        background: #ffffff;
        color: #146c56;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.07);
      }

      .cn-header-actions {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .cn-icon-btn {
        border: none;
        background: transparent;
        color: #6b7280;
        font-size: 12px;
        padding: 4px 8px;
        border-radius: 7px;
        cursor: pointer;
        line-height: 1.2;
      }
      .cn-icon-btn:hover {
        background: #eef2f0;
        color: #111827;
      }

      .cn-body {
        padding: 14px 16px;
        overflow-y: auto;
        line-height: 1.7;
        font-size: 15px;
      }

      .cn-direction-tag {
        display: inline-block;
        font-size: 11.5px;
        font-weight: 600;
        color: #156d57;
        background: #e8f5f0;
        padding: 2px 8px;
        border-radius: 999px;
        margin-bottom: 8px;
      }

      .cn-result-box {
        font-size: 15.5px;
        line-height: 1.75;
        color: #111827;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .cn-dict {
        margin-top: 10px;
        padding-top: 10px;
        border-top: 1px dashed #e5e7eb;
        font-size: 13px;
        color: #4b5563;
      }
      .cn-dict-row {
        margin-bottom: 4px;
      }
      .cn-dict-pos {
        display: inline-block;
        font-weight: 600;
        color: #156d57;
        margin-right: 6px;
      }

      .cn-toolbar-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid #f1f3f5;
        gap: 8px;
        flex-wrap: wrap;
      }

      .cn-btn {
        border: 1px solid #d1d5db;
        background: #ffffff;
        color: #374151;
        font-size: 12.5px;
        font-weight: 600;
        padding: 5px 11px;
        border-radius: 8px;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .cn-btn:hover {
        border-color: #9ca3af;
        background: #f9fafb;
      }
      .cn-btn-primary {
        background: #177961;
        border-color: #177961;
        color: #ffffff;
      }
      .cn-btn-primary:hover {
        background: #12614e;
        border-color: #12614e;
      }

      .cn-lang-switch {
        display: inline-flex;
        align-items: center;
        background: #f3f4f6;
        border-radius: 999px;
        padding: 2px;
        font-size: 12px;
      }
      .cn-lang-opt {
        border: none;
        background: transparent;
        padding: 3px 9px;
        border-radius: 999px;
        cursor: pointer;
        color: #4b5563;
        font-weight: 600;
        font-size: 12px;
      }
      .cn-lang-opt.active {
        background: #ffffff;
        color: #146c56;
        box-shadow: 0 1px 2px rgba(0,0,0,0.08);
      }

      .cn-corrected-box {
        background: #f4fbf8;
        border: 1px solid #cdeadd;
        border-radius: 12px;
        padding: 11px 13px;
        font-size: 15px;
        line-height: 1.7;
        color: #0f172a;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .cn-diff-add {
        background: #d1fae5;
        color: #065f46;
        font-weight: 600;
        padding: 1px 4px;
        border-radius: 4px;
      }

      .cn-perfect {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #0f766e;
        background: #f0fdfa;
        border: 1px solid #ccfbf1;
        padding: 10px 12px;
        border-radius: 10px;
        font-size: 14px;
        font-weight: 500;
      }

      .cn-issue-list {
        margin-top: 12px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .cn-issue-card {
        background: #fafaf9;
        border: 1px solid #ececeb;
        border-radius: 11px;
        padding: 10px 12px;
      }

      .cn-issue-top {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 6px;
        font-size: 13.5px;
      }

      .cn-cat-badge {
        font-size: 11px;
        font-weight: 600;
        background: #fef3c7;
        color: #92400e;
        padding: 1px 7px;
        border-radius: 6px;
      }

      .cn-del {
        color: #b91c1c;
        background: #fee2e2;
        text-decoration: line-through;
        padding: 1px 5px;
        border-radius: 4px;
      }

      .cn-ins {
        color: #065f46;
        background: #d1fae5;
        font-weight: 600;
        padding: 1px 6px;
        border-radius: 4px;
      }

      .cn-why {
        font-size: 13.5px;
        line-height: 1.65;
        color: #374151;
      }

      .cn-loading {
        color: #6b7280;
        font-size: 14px;
        padding: 10px 0;
      }

      .cn-muted-link {
        border: none;
        background: none;
        color: #6b7280;
        font-size: 12px;
        cursor: pointer;
        padding: 0;
        text-decoration: underline;
      }
      .cn-muted-link:hover {
        color: #111827;
      }
    `;

    dotEl = document.createElement("div");
    dotEl.className = "cn-dot";
    dotEl.title = "点击查看翻译与英文语法检查";
    dotEl.innerHTML = `<span>A</span><span class="cn-dot-badge"></span>`;

    cardEl = document.createElement("div");
    cardEl.className = "cn-card";

    shadowRoot.appendChild(style);
    shadowRoot.appendChild(dotEl);
    shadowRoot.appendChild(cardEl);
    (document.documentElement || document.body).appendChild(hostEl);

    dotEl.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    dotEl.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = dotEl.getBoundingClientRect();
      hideDot();
      openCardAt(rect.left, rect.bottom + 6, currentText, "translate");
    });

    cardEl.addEventListener("mousedown", (e) => {
      e.stopPropagation();
    });
  }

  function hideDot() {
    if (dotEl) dotEl.style.display = "none";
  }

  function hideCard() {
    if (cardEl) cardEl.style.display = "none";
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function captureEditableSelection() {
    const active = document.activeElement;
    if (
      active &&
      (active.tagName === "TEXTAREA" ||
        (active.tagName === "INPUT" &&
          /^(text|search|email|url)$/i.test(active.type || "text")))
    ) {
      const start = active.selectionStart;
      const end = active.selectionEnd;
      if (typeof start === "number" && typeof end === "number" && end > start) {
        return {
          kind: "input",
          el: active,
          start,
          end,
          text: active.value.slice(start, end)
        };
      }
    }
    if (active && active.isContentEditable) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        return {
          kind: "contenteditable",
          el: active,
          range: sel.getRangeAt(0).cloneRange(),
          text: sel.toString()
        };
      }
    }
    return null;
  }

  function replaceEditableText(newText) {
    if (!currentEditableContext || !newText) return false;
    try {
      if (currentEditableContext.kind === "input") {
        const { el, start, end } = currentEditableContext;
        el.focus();
        el.setRangeText(newText, start, end, "end");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      if (currentEditableContext.kind === "contenteditable") {
        const { el, range } = currentEditableContext;
        el.focus();
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand("insertText", false, newText);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function clampCardPosition(x, y) {
    const cardW = Math.min(400, window.innerWidth - 24);
    const cardH = 320;
    const left = Math.max(12, Math.min(x, window.innerWidth - cardW - 12));
    const top = Math.max(12, Math.min(y, window.innerHeight - cardH - 12));
    return { left, top };
  }

  function openCardAt(x, y, text, initialMode = "translate") {
    const clean = (text || "").trim();
    if (!clean) return;
    ensureShadowUI();
    hideDot();

    if (clean !== currentText) {
      cachedTranslateResult = null;
      cachedGrammarResult = null;
    }
    currentText = clean;
    currentMode = initialMode;

    const pos = clampCardPosition(x, y);
    cardEl.style.left = `${pos.left}px`;
    cardEl.style.top = `${pos.top}px`;
    cardEl.style.display = "flex";

    renderCard();
    if (currentMode === "translate") {
      fetchTranslation();
    } else {
      fetchGrammar();
    }
  }

  function fetchTranslation() {
    if (cachedTranslateResult) {
      renderCard();
      return;
    }
    renderCard(true);
    chrome.runtime.sendMessage(
      { type: "TRANSLATE_TEXT", text: currentText },
      (res) => {
        if (chrome.runtime.lastError) return;
        cachedTranslateResult = res || { ok: false, error: "翻译请求未响应" };
        renderCard(false);
      }
    );
  }

  function fetchGrammar() {
    if (cachedGrammarResult) {
      renderCard();
      return;
    }
    renderCard(true);
    chrome.runtime.sendMessage(
      { type: "CHECK_GRAMMAR", text: currentText },
      (res) => {
        if (chrome.runtime.lastError) return;
        cachedGrammarResult = res || { ok: false, error: "语法检查未响应" };
        renderCard(false);
      }
    );
  }

  function renderCard(isLoading = false) {
    if (!cardEl) return;
    const isZhExplain = settings.explainLang !== "en";

    let bodyHtml = "";
    if (isLoading) {
      bodyHtml = `<div class="cn-loading">${
        currentMode === "translate" ? "正在为你实时翻译…" : "正在逐句检查语法与地道表达…"
      }</div>`;
    } else if (currentMode === "translate") {
      const res = cachedTranslateResult;
      if (!res || !res.ok) {
        bodyHtml = `<div class="cn-loading">${escapeHtml(
          res?.error || "暂时无法获取翻译，请稍后重试。"
        )}</div>`;
      } else {
        const dictHtml =
          Array.isArray(res.dictionary) && res.dictionary.length
            ? `<div class="cn-dict">${res.dictionary
                .map(
                  (d) =>
                    `<div class="cn-dict-row"><span class="cn-dict-pos">${escapeHtml(
                      d.pos
                    )}</span>${escapeHtml(d.terms.join("；"))}</div>`
                )
                .join("")}</div>`
            : "";

        bodyHtml = `
          <div class="cn-direction-tag">${escapeHtml(res.directionLabel || "中英互译")}</div>
          <div class="cn-result-box">${escapeHtml(res.translatedText)}</div>
          ${dictHtml}
          <div class="cn-toolbar-row">
            <div style="display:flex;gap:6px;align-items:center;">
              <button class="cn-btn cn-btn-primary" data-action="copy-trans">复制译文</button>
              <button class="cn-btn" data-action="switch-grammar">查语法与原因</button>
            </div>
            <button class="cn-muted-link" data-action="open-sidepanel">固定到侧边栏伴读 ↗</button>
          </div>
        `;
      }
    } else {
      const res = cachedGrammarResult;
      if (!res || !res.ok) {
        bodyHtml = `<div class="cn-loading">暂时无法完成语法检查，请稍后重试。</div>`;
      } else if (res.isChineseInput) {
        bodyHtml = `
          <div class="cn-direction-tag">检测到中文草稿 · 已自动译为英文</div>
          <div class="cn-corrected-box">${escapeHtml(res.correctedText)}</div>
          <div class="cn-toolbar-row">
            <button class="cn-btn cn-btn-primary" data-action="copy-corrected">复制英文草稿</button>
            ${
              currentEditableContext
                ? `<button class="cn-btn" data-action="replace-editable">替换到输入框</button>`
                : ""
            }
          </div>
        `;
      } else {
        const hasIssues = Array.isArray(res.issues) && res.issues.length > 0;
        const diffHtml = (res.segments || [])
          .map((seg) =>
            seg.type === "change"
              ? `<span class="cn-diff-add">${escapeHtml(seg.replacement)}</span>`
              : escapeHtml(seg.text)
          )
          .join("");

        const issuesHtml = hasIssues
          ? `<div class="cn-issue-list">${res.issues
              .map((item) => {
                const cat = isZhExplain ? item.categoryZh : item.categoryEn;
                const why = isZhExplain ? item.whyZh : item.whyEn;
                return `
                  <div class="cn-issue-card">
                    <div class="cn-issue-top">
                      <span class="cn-cat-badge">${escapeHtml(cat)}</span>
                      <span class="cn-del">${escapeHtml(item.original)}</span>
                      <span>→</span>
                      <span class="cn-ins">${escapeHtml(item.replacement)}</span>
                    </div>
                    <div class="cn-why">💡 ${escapeHtml(why)}</div>
                  </div>
                `;
              })
              .join("")}</div>`
          : `<div class="cn-perfect" style="margin-top:10px;">✅ ${
              isZhExplain
                ? "太棒了！这句话语法自然清晰，可以直接发送。"
                : "Looks great! Your English sounds clear and natural."
            }</div>`;

        bodyHtml = `
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
            <span style="font-size:12.5px;font-weight:600;color:#4b5563;">${
              hasIssues
                ? isZhExplain
                  ? `发现 ${res.issues.length} 处可优化表达`
                  : `${res.issues.length} suggestion${res.issues.length > 1 ? "s" : ""}`
                : isZhExplain
                  ? "检查结果"
                  : "Check Result"
            }</span>
            <div class="cn-lang-switch" title="切换语法讲解语言">
              <button class="cn-lang-opt ${isZhExplain ? "active" : ""}" data-action="lang-zh">中文讲解</button>
              <button class="cn-lang-opt ${!isZhExplain ? "active" : ""}" data-action="lang-en">English</button>
            </div>
          </div>
          <div class="cn-corrected-box">${diffHtml}</div>
          <div class="cn-toolbar-row" style="margin-top:8px;padding-top:0;border-top:none;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="cn-btn cn-btn-primary" data-action="copy-corrected">${
                isZhExplain ? "复制修改后英文" : "Copy Corrected"
              }</button>
              ${
                currentEditableContext && hasIssues
                  ? `<button class="cn-btn" data-action="replace-editable">${
                      isZhExplain ? "一键替换回输入框" : "Replace in Input"
                    }</button>`
                  : ""
              }
            </div>
          </div>
          ${issuesHtml}
        `;
      }
    }

    cardEl.innerHTML = `
      <div class="cn-header">
        <div class="cn-tabs">
          <button class="cn-tab ${
            currentMode === "translate" ? "active" : ""
          }" data-action="tab-translate">实时翻译</button>
          <button class="cn-tab ${
            currentMode === "grammar" ? "active" : ""
          }" data-action="tab-grammar">语法纠错与原因</button>
        </div>
        <div class="cn-header-actions">
          <button class="cn-icon-btn" data-action="open-sidepanel" title="在右侧边栏常驻打开">侧边栏</button>
          <button class="cn-icon-btn" data-action="close-card" title="关闭 (Esc)">✕</button>
        </div>
      </div>
      <div class="cn-body">${bodyHtml}</div>
    `;

    cardEl.querySelectorAll("[data-action]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const action = btn.getAttribute("data-action");
        handleCardAction(action, btn);
      });
    });
  }

  function flashCopied(btn, label = "已复制 ✓") {
    const prev = btn.textContent;
    btn.textContent = label;
    setTimeout(() => {
      if (btn.isConnected) btn.textContent = prev;
    }, 1300);
  }

  function handleCardAction(action, btn) {
    if (action === "close-card") {
      hideCard();
      return;
    }
    if (action === "tab-translate") {
      currentMode = "translate";
      fetchTranslation();
      return;
    }
    if (action === "tab-grammar" || action === "switch-grammar") {
      currentMode = "grammar";
      fetchGrammar();
      return;
    }
    if (action === "lang-zh" || action === "lang-en") {
      const nextLang = action === "lang-zh" ? "zh" : "en";
      settings.explainLang = nextLang;
      chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { explainLang: nextLang }
      });
      renderCard(false);
      return;
    }
    if (action === "copy-trans" && cachedTranslateResult?.translatedText) {
      navigator.clipboard.writeText(cachedTranslateResult.translatedText).catch(() => {});
      flashCopied(btn);
      return;
    }
    if (action === "copy-corrected" && cachedGrammarResult?.correctedText) {
      navigator.clipboard.writeText(cachedGrammarResult.correctedText).catch(() => {});
      flashCopied(btn, settings.explainLang === "en" ? "Copied ✓" : "已复制 ✓");
      return;
    }
    if (action === "replace-editable" && cachedGrammarResult?.correctedText) {
      const ok = replaceEditableText(cachedGrammarResult.correctedText);
      if (ok) {
        flashCopied(btn, settings.explainLang === "en" ? "Replaced ✓" : "已替换 ✓");
      }
      return;
    }
    if (action === "open-sidepanel") {
      chrome.runtime.sendMessage({
        type: "OPEN_SIDE_PANEL",
        initialText: currentText,
        mode: currentMode
      });
      hideCard();
    }
  }

  function getSelectedTextAndAnchor(mouseEvent) {
    const editable = captureEditableSelection();
    if (editable && editable.text.trim()) {
      currentEditableContext = editable;
      const rect = editable.el.getBoundingClientRect();
      return {
        text: editable.text.trim(),
        x: mouseEvent?.clientX || rect.left + 24,
        y: mouseEvent?.clientY ? mouseEvent.clientY + 10 : rect.bottom + 6
      };
    }

    currentEditableContext = null;
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : "";
    if (!text) return null;

    let x = mouseEvent?.clientX || window.innerWidth - 430;
    let y = mouseEvent?.clientY ? mouseEvent.clientY + 10 : 80;

    try {
      if (sel.rangeCount > 0) {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          x = rect.right - 8;
          y = rect.bottom + 8;
        }
      }
    } catch (_) {}

    return { text, x, y };
  }

  // 1. 鼠标划词结束：显示极轻量小图标，不强弹大卡片打扰阅读
  document.addEventListener("mouseup", (e) => {
    if (hostEl && (e.target === hostEl || hostEl.contains(e.target))) return;

    setTimeout(() => {
      if (!settings.selectionDotTrigger) return;
      if (cardEl && cardEl.style.display === "flex") return;

      const info = getSelectedTextAndAnchor(e);
      if (!info || info.text.length < 2 || info.text.length > 3000) {
        hideDot();
        return;
      }

      ensureShadowUI();
      currentText = info.text;
      const left = Math.max(8, Math.min(info.x, window.innerWidth - 44));
      const top = Math.max(8, Math.min(info.y, window.innerHeight - 44));
      dotEl.style.left = `${left}px`;
      dotEl.style.top = `${top}px`;
      dotEl.style.display = "flex";
    }, 30);
  });

  // 2. 中/日/韩高频肌肉记忆：连按两次复制 (Cmd+C + Cmd+C / Ctrl+C + Ctrl+C) 秒开翻译卡片
  document.addEventListener("copy", () => {
    if (!settings.doubleCopyTrigger) return;
    const now = Date.now();
    const delta = now - lastCopyTime;
    lastCopyTime = now;

    if (delta > 80 && delta <= 680) {
      const info = getSelectedTextAndAnchor(null);
      if (info && info.text) {
        openCardAt(info.x - 120, info.y + 6, info.text, "translate");
      } else if (navigator.clipboard?.readText) {
        navigator.clipboard
          .readText()
          .then((clip) => {
            if (clip && clip.trim()) {
              openCardAt(window.innerWidth - 430, 72, clip.trim(), "translate");
            }
          })
          .catch(() => {});
      }
    }
  });

  // 点击页面空白处或按 Esc 收起悬浮层
  document.addEventListener("mousedown", (e) => {
    if (hostEl && (e.target === hostEl || hostEl.contains(e.target))) return;
    hideDot();
    hideCard();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideDot();
      hideCard();
    }
  });

  // 响应右键菜单或新手引导页触发的卡片预览
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "SHOW_INLINE_CARD" && msg.text) {
      openCardAt(
        Math.max(24, window.innerWidth / 2 - 200),
        110,
        msg.text,
        msg.mode || "translate"
      );
    }
  });
})();
