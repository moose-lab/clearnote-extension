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

  // 严格分离「划词暂存状态」与「卡片当前激活状态」，避免新选区提前覆盖导致缓存不失效
  let pendingSelection = null; // { text, x, y, editableContext, intent }
  let activeCardText = "";
  let currentMode = "translate"; // "translate" | "grammar"
  let activePreferredTarget = "auto";
  let currentEditableContext = null; // 记录是否来自可编辑输入框，支持一键替换
  let activeIntent = null;
  let cachedGrammarResult = null;
  let cachedTranslateResult = null;
  let translateRequestSeq = 0;
  let grammarRequestSeq = 0;

  function classifyTextLanguage(text) {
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

  function resolveInputIntent({ text = "", isEditable = false } = {}) {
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
          reason: "可编辑框中文 · 自动译为英文"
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
        reason: "可编辑框英文 · 自动检查语法"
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
        reason: "只读中文 · 实时译为英文"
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
      reason: "只读英文 · 实时译为中文"
    };
  }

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
        height: 32px;
        border-radius: 10px;
        background: #ffffff;
        color: #1f2937;
        border: 1px solid #d5e5de;
        box-shadow: 0 6px 18px rgba(15, 23, 42, 0.16), 0 1px 4px rgba(15, 23, 42, 0.08);
        display: none;
        align-items: center;
        padding: 3px;
        gap: 3px;
        pointer-events: auto;
        user-select: none;
        animation: cnFadeIn 0.12s ease-out;
      }
      .cn-pill-btn {
        border: none;
        height: 24px;
        padding: 0 9px;
        border-radius: 7px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        transition: background 0.14s ease, color 0.14s ease;
      }
      .cn-pill-primary {
        background: #177961;
        color: #ffffff;
      }
      .cn-pill-primary:hover {
        background: #12614e;
      }
      .cn-pill-secondary {
        background: transparent;
        color: #4b5563;
      }
      .cn-pill-secondary:hover {
        background: #eef3f0;
        color: #111827;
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
    dotEl.innerHTML = `
      <button type="button" class="cn-pill-btn cn-pill-primary" data-pill-action="primary">译</button>
      <button type="button" class="cn-pill-btn cn-pill-secondary" data-pill-action="secondary">查语法</button>
    `;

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
      const snap = pendingSelection;
      if (!snap || !snap.text) {
        hideDot();
        return;
      }
      const btn = e.target?.closest?.("[data-pill-action]");
      const action = btn?.getAttribute("data-pill-action") || "primary";
      const rect = dotEl.getBoundingClientRect();
      hideDot();

      const intent = snap.intent || resolveInputIntent({
        text: snap.text,
        isEditable: !!snap.editableContext
      });
      const chosenMode = action === "secondary" ? intent.secondaryMode : intent.mode;
      const chosenTarget = chosenMode === "translate" ? intent.preferredTarget : "auto";

      openCardAt(rect.left, rect.bottom + 6, snap.text, chosenMode, {
        preferredTarget: chosenTarget,
        editableContext: snap.editableContext || null,
        intent
      });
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

  function findEditableAncestor(node) {
    let cur = node;
    if (cur && cur.nodeType === Node.TEXT_NODE) {
      cur = cur.parentElement;
    }
    while (cur && cur.nodeType === Node.ELEMENT_NODE) {
      if (cur.isContentEditable) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function isEditableInputEl(el) {
    if (!el || el.readOnly || el.disabled) return false;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") {
      return /^(text|search|email|url|tel|)$/i.test(el.type || "text");
    }
    return false;
  }

  function captureEditableSelection() {
    const active = document.activeElement;
    if (isEditableInputEl(active)) {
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

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const editableRoot =
        (active && active.isContentEditable ? active : null) ||
        findEditableAncestor(sel.anchorNode) ||
        findEditableAncestor(sel.focusNode);
      if (editableRoot) {
        return {
          kind: "contenteditable",
          el: editableRoot,
          range: sel.getRangeAt(0).cloneRange(),
          text: sel.toString()
        };
      }
    }
    return null;
  }

  function captureFocusedEditableValue() {
    const active = document.activeElement;
    if (isEditableInputEl(active)) {
      const val = (active.value || "").trim();
      if (val && val.length <= 5000) {
        return {
          text: val,
          isEditable: true,
          source: "page-editable-value"
        };
      }
    }
    if (active && active.isContentEditable) {
      const val = (active.innerText || active.textContent || "").trim();
      if (val && val.length <= 5000) {
        return {
          text: val,
          isEditable: true,
          source: "page-editable-value"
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

  function openCardAt(x, y, text, initialMode, options = {}) {
    const clean = (text || "").trim();
    if (!clean) return;
    ensureShadowUI();
    hideDot();

    const nextEditable =
      options.editableContext !== undefined ? options.editableContext : currentEditableContext;
    const isEditable =
      options.isEditable !== undefined ? !!options.isEditable : !!nextEditable;
    const intent = options.intent || resolveInputIntent({ text: clean, isEditable });
    const nextMode = initialMode || intent.mode;
    const nextTarget =
      options.preferredTarget || (nextMode === "translate" ? intent.preferredTarget : "auto");

    if (clean !== activeCardText) {
      cachedTranslateResult = null;
      cachedGrammarResult = null;
      translateRequestSeq += 1;
      grammarRequestSeq += 1;
    } else if (nextTarget !== activePreferredTarget) {
      cachedTranslateResult = null;
      translateRequestSeq += 1;
    }

    activeCardText = clean;
    currentMode = nextMode;
    activePreferredTarget = nextTarget;
    currentEditableContext = nextEditable;
    activeIntent = intent;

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

  function fetchTranslation(forceRetry = false) {
    if (
      !forceRetry &&
      cachedTranslateResult?.ok &&
      cachedTranslateResult._reqText === activeCardText &&
      cachedTranslateResult._reqTarget === activePreferredTarget
    ) {
      renderCard();
      return;
    }
    const reqId = ++translateRequestSeq;
    const reqText = activeCardText;
    const reqTarget = activePreferredTarget;
    renderCard(true);
    chrome.runtime.sendMessage(
      { type: "TRANSLATE_TEXT", text: reqText, preferredTarget: reqTarget },
      (res) => {
        if (reqId !== translateRequestSeq || reqText !== activeCardText) return;
        if (chrome.runtime.lastError) {
          cachedTranslateResult = {
            ok: false,
            error: "扩展后台唤醒中或页面需刷新，请点击重试。",
            _reqText: reqText,
            _reqTarget: reqTarget
          };
          renderCard(false);
          return;
        }
        cachedTranslateResult = {
          ...(res || { ok: false, error: "翻译请求未响应，请点击重试。" }),
          _reqText: reqText,
          _reqTarget: reqTarget
        };
        renderCard(false);
      }
    );
  }

  function fetchGrammar(forceRetry = false) {
    if (
      !forceRetry &&
      cachedGrammarResult?.ok &&
      cachedGrammarResult._reqText === activeCardText
    ) {
      renderCard();
      return;
    }
    const reqId = ++grammarRequestSeq;
    const reqText = activeCardText;
    renderCard(true);
    chrome.runtime.sendMessage(
      { type: "CHECK_GRAMMAR", text: reqText },
      (res) => {
        if (reqId !== grammarRequestSeq || reqText !== activeCardText) return;
        if (chrome.runtime.lastError) {
          cachedGrammarResult = {
            ok: false,
            error: "扩展后台唤醒中或页面需刷新，请点击重试。",
            _reqText: reqText
          };
          renderCard(false);
          return;
        }
        cachedGrammarResult = {
          ...(res || { ok: false, error: "语法检查未响应，请点击重试。" }),
          _reqText: reqText
        };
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
        bodyHtml = `
          <div class="cn-loading">${escapeHtml(
            res?.error || "暂时无法获取翻译，请稍后重试。"
          )}</div>
          <div class="cn-toolbar-row">
            <button class="cn-btn cn-btn-primary" data-action="retry-translate">点击重试 ↻</button>
            <button class="cn-muted-link" data-action="open-sidepanel">固定到侧边栏伴读 ↗</button>
          </div>
        `;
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

        const tagText =
          activeIntent?.reason || res.directionLabel || "中英互译";

        bodyHtml = `
          <div class="cn-direction-tag">${escapeHtml(tagText)}</div>
          <div class="cn-result-box">${escapeHtml(res.translatedText)}</div>
          ${dictHtml}
          <div class="cn-toolbar-row">
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <button class="cn-btn cn-btn-primary" data-action="copy-trans">复制译文</button>
              ${
                currentEditableContext
                  ? `<button class="cn-btn" data-action="replace-trans-editable">替换回输入框</button>`
                  : ""
              }
              <button class="cn-btn" data-action="switch-grammar">查语法与原因</button>
            </div>
            <button class="cn-muted-link" data-action="open-sidepanel">固定到侧边栏伴读 ↗</button>
          </div>
        `;
      }
    } else {
      const res = cachedGrammarResult;
      if (!res || !res.ok) {
        bodyHtml = `
          <div class="cn-loading">${escapeHtml(
            res?.error || "暂时无法完成语法检查，请稍后重试。"
          )}</div>
          <div class="cn-toolbar-row">
            <button class="cn-btn cn-btn-primary" data-action="retry-grammar">点击重试 ↻</button>
          </div>
        `;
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
    if (action === "retry-translate") {
      currentMode = "translate";
      fetchTranslation(true);
      return;
    }
    if (action === "tab-grammar" || action === "switch-grammar") {
      currentMode = "grammar";
      fetchGrammar();
      return;
    }
    if (action === "retry-grammar") {
      currentMode = "grammar";
      fetchGrammar(true);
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
    if (action === "replace-trans-editable" && cachedTranslateResult?.translatedText) {
      const ok = replaceEditableText(cachedTranslateResult.translatedText);
      if (ok) {
        flashCopied(btn, "已替换 ✓");
      }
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
        initialText: activeCardText,
        mode: currentMode,
        preferredTarget: activePreferredTarget,
        isEditable: !!currentEditableContext,
        source: "pending-task"
      });
      hideCard();
    }
  }

  function getSelectedTextAndAnchor(mouseEvent) {
    const editable = captureEditableSelection();
    if (editable && editable.text.trim()) {
      const rect = editable.el.getBoundingClientRect();
      return {
        text: editable.text.trim(),
        editableContext: editable,
        isEditable: true,
        x: mouseEvent?.clientX || rect.left + 24,
        y: mouseEvent?.clientY ? mouseEvent.clientY + 10 : rect.bottom + 6
      };
    }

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

    return { text, editableContext: null, isEditable: false, x, y };
  }

  function updatePillForIntent(intent) {
    if (!dotEl || !intent) return;
    const primaryBtn = dotEl.querySelector('[data-pill-action="primary"]');
    const secondaryBtn = dotEl.querySelector('[data-pill-action="secondary"]');
    if (primaryBtn) primaryBtn.textContent = intent.primaryLabel;
    if (secondaryBtn) secondaryBtn.textContent = intent.secondaryLabel;
    dotEl.title = intent.reason;
  }

  // 1. 鼠标划词结束：根据「只读 vs 可编辑」与「中文 vs 英文」显示精准语义小胶囊
  document.addEventListener("mouseup", (e) => {
    if (hostEl && (e.target === hostEl || hostEl.contains(e.target))) return;

    setTimeout(() => {
      if (!settings.selectionDotTrigger) return;
      if (cardEl && cardEl.style.display === "flex") return;

      const info = getSelectedTextAndAnchor(e);
      if (!info || info.text.length < 1 || info.text.length > 3000) {
        pendingSelection = null;
        hideDot();
        return;
      }

      // 纯单字符英文标点/单字母不误弹，单汉字允许触发
      if (info.text.length === 1 && !/[\u4e00-\u9fff]/.test(info.text)) {
        pendingSelection = null;
        hideDot();
        return;
      }

      ensureShadowUI();
      const intent = resolveInputIntent({
        text: info.text,
        isEditable: info.isEditable
      });
      pendingSelection = {
        text: info.text,
        x: info.x,
        y: info.y,
        editableContext: info.editableContext,
        intent
      };
      updatePillForIntent(intent);

      const pillEstW = 140;
      const left = Math.max(8, Math.min(info.x, window.innerWidth - pillEstW - 8));
      const top = Math.max(8, Math.min(info.y, window.innerHeight - 44));
      dotEl.style.left = `${left}px`;
      dotEl.style.top = `${top}px`;
      dotEl.style.display = "flex";
    }, 30);
  });

  // 2. 中/日/韩高频肌肉记忆：连按两次复制 (Cmd+C + Cmd+C / Ctrl+C + Ctrl+C) 按上下文精准唤起
  document.addEventListener("copy", () => {
    if (!settings.doubleCopyTrigger) return;
    const now = Date.now();
    const delta = now - lastCopyTime;
    lastCopyTime = now;

    if (delta > 80 && delta <= 680) {
      const info = getSelectedTextAndAnchor(null);
      if (info && info.text) {
        const intent = resolveInputIntent({
          text: info.text,
          isEditable: info.isEditable
        });
        openCardAt(info.x - 120, info.y + 6, info.text, intent.mode, {
          preferredTarget: intent.preferredTarget,
          editableContext: info.editableContext,
          intent
        });
      } else if (navigator.clipboard?.readText) {
        navigator.clipboard
          .readText()
          .then((clip) => {
            const cleanClip = (clip || "").trim();
            if (cleanClip) {
              const intent = resolveInputIntent({ text: cleanClip, isEditable: false });
              openCardAt(window.innerWidth - 430, 72, cleanClip, intent.mode, {
                preferredTarget: intent.preferredTarget,
                editableContext: null,
                intent
              });
            }
          })
          .catch(() => {});
      }
    }
  });

  // 点击页面空白处或按 Esc 收起悬浮层
  document.addEventListener("mousedown", (e) => {
    if (hostEl && (e.target === hostEl || hostEl.contains(e.target))) return;
    pendingSelection = null;
    hideDot();
    hideCard();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      pendingSelection = null;
      hideDot();
      hideCard();
    }
  });

  // 响应右键菜单、新手引导页卡片预览，以及 Popup/侧边栏实时获取当前页面上下文
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "GET_PAGE_CONTEXT") {
      const info = getSelectedTextAndAnchor(null);
      if (info && info.text) {
        sendResponse({
          ok: true,
          text: info.text,
          isEditable: info.isEditable,
          source: "page-selection"
        });
        return;
      }
      const focusedEditable = captureFocusedEditableValue();
      if (focusedEditable) {
        sendResponse({
          ok: true,
          text: focusedEditable.text,
          isEditable: true,
          source: focusedEditable.source
        });
        return;
      }
      sendResponse({ ok: true, text: "", isEditable: false, source: "none" });
      return;
    }

    if (msg?.type === "SHOW_INLINE_CARD" && msg.text) {
      const editable = captureEditableSelection();
      const isEditable = !!editable;
      const intent = resolveInputIntent({ text: msg.text, isEditable });
      const chosenMode = msg.mode || intent.mode;
      openCardAt(
        Math.max(24, window.innerWidth / 2 - 200),
        110,
        msg.text,
        chosenMode,
        {
          preferredTarget: chosenMode === "translate" ? intent.preferredTarget : "auto",
          editableContext: editable,
          intent
        }
      );
    }
  });
})();
