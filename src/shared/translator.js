const translationCache = new Map();
const MAX_CACHE_SIZE = 150;

export function detectLanguageDirection(text, preferredTarget = "auto") {
  const sample = (text || "").trim();
  if (!sample) {
    return { sourceLang: "en", targetLang: "zh-CN", label: "英 → 中" };
  }

  const cjkMatches = sample.match(/[\u4e00-\u9fff]/g) || [];
  const latinMatches = sample.match(/[a-zA-Z]/g) || [];

  const cjkRatio = cjkMatches.length / Math.max(sample.length, 1);
  const isChineseSource =
    cjkMatches.length >= 2 && (cjkRatio > 0.12 || cjkMatches.length * 2 >= latinMatches.length);

  if (preferredTarget === "zh-CN") {
    return { sourceLang: isChineseSource ? "zh-CN" : "en", targetLang: "zh-CN", label: "译为中文" };
  }
  if (preferredTarget === "en") {
    return { sourceLang: isChineseSource ? "zh-CN" : "en", targetLang: "en", label: "译为英文" };
  }

  if (isChineseSource) {
    return { sourceLang: "zh-CN", targetLang: "en", label: "中 → 英" };
  }
  return { sourceLang: "en", targetLang: "zh-CN", label: "英 → 中" };
}

function setCache(key, value) {
  if (translationCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = translationCache.keys().next().value;
    translationCache.delete(oldestKey);
  }
  translationCache.set(key, value);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function translateViaGoogleGtx(text, sourceLang, targetLang) {
  const sl = sourceLang || "auto";
  const params = new URLSearchParams({
    client: "gtx",
    sl,
    tl: targetLang,
    dt: "t",
    q: text
  });
  // 单一词汇或短词组时附带词典释义（方便办公场景秒查多义词，如 bandwidth / align）
  const isShortTerm = text.trim().split(/\s+/).length <= 2 && text.trim().length <= 28;
  const url = `https://translate.googleapis.com/translate_a/single?${params.toString()}${
    isShortTerm ? "&dt=bd" : ""
  }`;

  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Google GTX HTTP ${res.status}`);
  const data = await res.json();

  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("Unexpected Google GTX payload");
  }

  const translatedText = data[0]
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
    .join("");

  const dictionary = [];
  if (Array.isArray(data[1])) {
    for (const entry of data[1].slice(0, 3)) {
      const pos = entry[0];
      const terms = Array.isArray(entry[1]) ? entry[1].slice(0, 4) : [];
      if (pos && terms.length) {
        dictionary.push({ pos, terms });
      }
    }
  }

  if (!translatedText.trim()) {
    throw new Error("Empty translation from Google GTX");
  }

  return {
    translatedText: translatedText.trim(),
    dictionary,
    provider: "google-gtx"
  };
}

async function translateViaGoogleClients5(text, sourceLang, targetLang) {
  const params = new URLSearchParams({
    client: "dict-chrome-ex",
    sl: sourceLang || "auto",
    tl: targetLang,
    q: text
  });
  const url = `https://clients5.google.com/translate_a/t?${params.toString()}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Google Clients5 HTTP ${res.status}`);
  const data = await res.json();

  let translatedText = "";
  if (Array.isArray(data)) {
    translatedText = data
      .map((item) => (typeof item === "string" ? item : Array.isArray(item) ? item[0] : ""))
      .join("");
  } else if (data && Array.isArray(data.sentences)) {
    translatedText = data.sentences.map((s) => s.trans || "").join("");
  }

  if (!translatedText.trim()) {
    throw new Error("Empty translation from Clients5");
  }
  return {
    translatedText: translatedText.trim(),
    dictionary: [],
    provider: "google-chrome"
  };
}

async function translateViaMyMemory(text, sourceLang, targetLang) {
  // MyMemory 对单次长度敏感，按段落拆分兜底
  const sl = sourceLang === "zh-CN" ? "zh-CN" : "en";
  const tl = targetLang === "zh-CN" ? "zh-CN" : "en";
  const paragraphs = text.split(/\n+/);
  const translatedParts = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      translatedParts.push("");
      continue;
    }
    const params = new URLSearchParams({
      q: para.slice(0, 480),
      langpair: `${sl}|${tl}`
    });
    const res = await fetchWithTimeout(
      `https://api.mymemory.translated.net/get?${params.toString()}`,
      {},
      5500
    );
    if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
    const data = await res.json();
    const matchText = data?.responseData?.translatedText;
    if (!matchText) throw new Error("Empty MyMemory result");
    translatedParts.push(matchText.trim());
  }

  return {
    translatedText: translatedParts.join("\n"),
    dictionary: [],
    provider: "mymemory"
  };
}

export async function translateText(rawText, preferredTarget = "auto") {
  const text = (rawText || "").trim();
  if (!text) {
    return {
      ok: true,
      sourceText: "",
      translatedText: "",
      directionLabel: "英 → 中",
      sourceLang: "en",
      targetLang: "zh-CN",
      dictionary: []
    };
  }

  const { sourceLang, targetLang, label } = detectLanguageDirection(text, preferredTarget);
  const cacheKey = `${sourceLang}->${targetLang}::${text}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey);
  }

  const providers = [
    () => translateViaGoogleGtx(text, sourceLang, targetLang),
    () => translateViaGoogleClients5(text, sourceLang, targetLang),
    () => translateViaMyMemory(text, sourceLang, targetLang)
  ];

  let lastError = null;
  for (const runProvider of providers) {
    try {
      const res = await runProvider();
      const payload = {
        ok: true,
        sourceText: text,
        translatedText: res.translatedText,
        directionLabel: label,
        sourceLang,
        targetLang,
        dictionary: res.dictionary || [],
        provider: res.provider
      };
      setCache(cacheKey, payload);
      return payload;
    } catch (err) {
      lastError = err;
    }
  }

  return {
    ok: false,
    sourceText: text,
    translatedText: "",
    directionLabel: label,
    sourceLang,
    targetLang,
    dictionary: [],
    error:
      "当前网络连接翻译服务超时，请检查网络是否畅通后重试。" +
      (lastError?.message ? ` (${lastError.message})` : "")
  };
}
