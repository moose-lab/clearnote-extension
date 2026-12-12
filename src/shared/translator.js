import { classifyTextLanguage } from "./intent.js";

export const EDGE_TRANSLATE_URL =
  "https://clearnote-service.moosemosse19.workers.dev/api/translate";

const MAX_CACHE_SIZE = 200;
const MAX_TRANSLATE_CHARS = 6000;
const SESSION_CACHE_KEY = "translationCacheEntries";

const TIMEOUT_GOOGLE_GTX_MS = 2200;
const TIMEOUT_GOOGLE_CLIENTS5_MS = 1800;
const TIMEOUT_EDGE_PROXY_MS = 4500;
const TIMEOUT_MYMEMORY_MS = 4800;

const COOLDOWN_TIMEOUT_MS = 8 * 60 * 1000; // 网络黑洞/超时熔断 8 分钟，避免每次白等
const COOLDOWN_RATE_LIMIT_MS = 4 * 60 * 1000; // 429 限流冷却 4 分钟
const COOLDOWN_SERVER_ERR_MS = 90 * 1000; // 5xx 临时故障冷却 90 秒

const translationCache = new Map();
const inflightRequests = new Map();
const providerCooldownUntil = new Map();

let sessionHydrated = false;
let sessionHydratePromise = null;
let sessionPersistTimer = null;

export function resetTranslatorStateForTests() {
  translationCache.clear();
  inflightRequests.clear();
  providerCooldownUntil.clear();
  sessionHydrated = true;
}

export function detectLanguageDirection(text, preferredTarget = "auto") {
  const sample = (text || "").trim();
  if (!sample) {
    return { sourceLang: "en", targetLang: "zh-CN", label: "英 → 中" };
  }

  const isChineseSource = classifyTextLanguage(sample) === "zh";

  if (preferredTarget === "zh-CN") {
    return {
      sourceLang: isChineseSource ? "zh-CN" : "en",
      targetLang: "zh-CN",
      label: "译为中文"
    };
  }
  if (preferredTarget === "en") {
    return {
      sourceLang: isChineseSource ? "zh-CN" : "en",
      targetLang: "en",
      label: "译为英文"
    };
  }

  if (isChineseSource) {
    return { sourceLang: "zh-CN", targetLang: "en", label: "中 → 英" };
  }
  return { sourceLang: "en", targetLang: "zh-CN", label: "英 → 中" };
}

async function ensureSessionCacheHydrated() {
  if (sessionHydrated) return;
  if (sessionHydratePromise) return sessionHydratePromise;

  sessionHydratePromise = (async () => {
    try {
      const sessionStore = globalThis.chrome?.storage?.session;
      if (sessionStore?.get) {
        const data = await sessionStore.get([SESSION_CACHE_KEY]);
        const entries = data?.[SESSION_CACHE_KEY];
        if (Array.isArray(entries)) {
          for (const item of entries) {
            if (Array.isArray(item) && item.length === 2 && item[1]?.ok) {
              translationCache.set(item[0], item[1]);
            }
          }
        }
      }
    } catch (_) {
      // 忽略无 session storage 权限或非扩展环境
    } finally {
      sessionHydrated = true;
      sessionHydratePromise = null;
    }
  })();

  return sessionHydratePromise;
}

function scheduleSessionCachePersist() {
  const sessionStore = globalThis.chrome?.storage?.session;
  if (!sessionStore?.set) return;
  if (sessionPersistTimer) clearTimeout(sessionPersistTimer);
  sessionPersistTimer = setTimeout(() => {
    sessionPersistTimer = null;
    try {
      const entries = Array.from(translationCache.entries()).slice(-MAX_CACHE_SIZE);
      sessionStore.set({ [SESSION_CACHE_KEY]: entries }).catch?.(() => {});
    } catch (_) {}
  }, 400);
}

function setCache(key, value) {
  if (!value?.ok) return;
  if (translationCache.has(key)) {
    translationCache.delete(key);
  } else if (translationCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = translationCache.keys().next().value;
    translationCache.delete(oldestKey);
  }
  translationCache.set(key, value);
  scheduleSessionCachePersist();
}

function isProviderHealthy(name) {
  const until = providerCooldownUntil.get(name) || 0;
  if (until <= Date.now()) {
    if (until) providerCooldownUntil.delete(name);
    return true;
  }
  return false;
}

function markProviderCooldown(name, durationMs) {
  const until = Date.now() + durationMs;
  const prev = providerCooldownUntil.get(name) || 0;
  if (until > prev) {
    providerCooldownUntil.set(name, until);
  }
}

function isTimeoutError(err) {
  if (!err) return false;
  if (err.name === "AbortError" || err.code === "ETIMEDOUT") return true;
  return /aborted|timeout|timed out/i.test(String(err.message || ""));
}

function isRateLimitError(err) {
  if (!err) return false;
  if (err.status === 429) return true;
  return /\b429\b|rate limit|too many requests|MYMEMORY WARNING/i.test(
    String(err.message || "")
  );
}

export function splitTextIntoChunks(text, maxChunkLen = 440) {
  if (text.length <= maxChunkLen) return [text];
  const chunks = [];
  const parts = text.split(/(\n+)/);
  let current = "";

  const pushLongSegment = (segment) => {
    const sentences = segment.match(/[^.!?。！？；;]+[.!?。！？；;\s]*/g) || [segment];
    for (const sentence of sentences) {
      if (!sentence) continue;
      if (sentence.length > maxChunkLen) {
        if (current) {
          chunks.push(current);
          current = "";
        }
        for (let i = 0; i < sentence.length; i += maxChunkLen) {
          chunks.push(sentence.slice(i, i + maxChunkLen));
        }
      } else if (current.length + sentence.length > maxChunkLen) {
        if (current) chunks.push(current);
        current = sentence;
      } else {
        current += sentence;
      }
    }
  };

  for (const part of parts) {
    if (!part) continue;
    if (part.length > maxChunkLen) {
      pushLongSegment(part);
    } else if (current.length + part.length > maxChunkLen) {
      if (current) chunks.push(current);
      current = part;
    } else {
      current += part;
    }
  }
  if (current) chunks.push(current);
  return chunks.filter((c) => c.length > 0);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 3500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function createHttpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function translateViaGoogleGtx(text, sourceLang, targetLang) {
  const sl = sourceLang || "auto";
  const isShortTerm = text.trim().split(/\s+/).length <= 2 && text.trim().length <= 28;
  const query = new URLSearchParams({
    client: "gtx",
    sl,
    tl: targetLang,
    dt: "t"
  });
  const baseUrl = `https://translate.googleapis.com/translate_a/single?${query.toString()}${
    isShortTerm ? "&dt=bd" : ""
  }`;

  // 使用 POST 请求体承载文本，彻底避免长邮件/多段中文 GET URL 超长触发 HTTP 400/414
  const chunks = splitTextIntoChunks(text, 3600);
  const translatedParts = [];
  const dictionary = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk.trim()) {
      translatedParts.push(chunk);
      continue;
    }
    const body = new URLSearchParams({ q: chunk }).toString();
    const res = await fetchWithTimeout(
      baseUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
        },
        body
      },
      TIMEOUT_GOOGLE_GTX_MS
    );
    if (!res.ok) throw createHttpError(`Google GTX HTTP ${res.status}`, res.status);
    const data = await res.json();

    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw new Error("Unexpected Google GTX payload");
    }

    const segText = data[0]
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
      .join("");
    translatedParts.push(segText);

    if (i === 0 && Array.isArray(data[1])) {
      for (const entry of data[1].slice(0, 3)) {
        const pos = entry[0];
        const terms = Array.isArray(entry[1]) ? entry[1].slice(0, 4) : [];
        if (pos && terms.length) {
          dictionary.push({ pos, terms });
        }
      }
    }
  }

  const translatedText = translatedParts.join("").trim();
  if (!translatedText) {
    throw new Error("Empty translation from Google GTX");
  }

  return {
    translatedText,
    dictionary,
    provider: "google-gtx"
  };
}

async function translateViaGoogleClients5(text, sourceLang, targetLang) {
  const query = new URLSearchParams({
    client: "dict-chrome-ex",
    sl: sourceLang || "auto",
    tl: targetLang
  });
  const baseUrl = `https://clients5.google.com/translate_a/t?${query.toString()}`;
  const chunks = splitTextIntoChunks(text, 3600);
  const translatedParts = [];

  for (const chunk of chunks) {
    if (!chunk.trim()) {
      translatedParts.push(chunk);
      continue;
    }
    const body = new URLSearchParams({ q: chunk }).toString();
    const res = await fetchWithTimeout(
      baseUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
        },
        body
      },
      TIMEOUT_GOOGLE_CLIENTS5_MS
    );
    if (!res.ok) throw createHttpError(`Google Clients5 HTTP ${res.status}`, res.status);
    const data = await res.json();

    let partText = "";
    if (Array.isArray(data)) {
      partText = data
        .map((item) => (typeof item === "string" ? item : Array.isArray(item) ? item[0] : ""))
        .join("");
    } else if (data && Array.isArray(data.sentences)) {
      partText = data.sentences.map((s) => s.trans || "").join("");
    }
    translatedParts.push(partText);
  }

  const translatedText = translatedParts.join("").trim();
  if (!translatedText) {
    throw new Error("Empty translation from Clients5");
  }
  return {
    translatedText,
    dictionary: [],
    provider: "google-chrome"
  };
}

async function translateViaClearNoteEdge(text, sourceLang, targetLang) {
  const res = await fetchWithTimeout(
    EDGE_TRANSLATE_URL,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-ClearNote-Client": "extension-v1.0.2"
      },
      body: JSON.stringify({
        text,
        sourceLang: sourceLang || "auto",
        targetLang
      })
    },
    TIMEOUT_EDGE_PROXY_MS
  );

  if (!res.ok) {
    throw createHttpError(`ClearNote Edge HTTP ${res.status}`, res.status);
  }
  const data = await res.json();
  const translatedText = String(data?.translatedText || "").trim();
  if (!data?.ok || !translatedText) {
    throw new Error(data?.error || "Empty translation from ClearNote Edge");
  }

  return {
    translatedText,
    dictionary: Array.isArray(data.dictionary) ? data.dictionary : [],
    provider: data.provider || "clearnote-edge"
  };
}

async function translateViaBrowserBuiltIn(text, sourceLang, targetLang) {
  const TranslatorApi = globalThis.Translator;
  if (!TranslatorApi || typeof TranslatorApi.availability !== "function") {
    throw new Error("Browser Translator API unavailable");
  }
  const sl = sourceLang === "zh-CN" ? "zh" : "en";
  const tl = targetLang === "zh-CN" ? "zh" : "en";
  if (sl === tl) {
    return { translatedText: text.trim(), dictionary: [], provider: "browser-ai" };
  }

  const status = await TranslatorApi.availability({
    sourceLanguage: sl,
    targetLanguage: tl
  });
  if (status !== "available" && status !== "readily") {
    throw new Error(`Browser Translator model not ready (${status})`);
  }

  const translator = await TranslatorApi.create({
    sourceLanguage: sl,
    targetLanguage: tl
  });
  try {
    const out = String((await translator.translate(text)) || "").trim();
    if (!out) throw new Error("Empty Browser Translator result");
    return {
      translatedText: out,
      dictionary: [],
      provider: "browser-ai"
    };
  } finally {
    translator.destroy?.();
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function translateViaMyMemory(text, sourceLang, targetLang) {
  const sl = sourceLang === "zh-CN" ? "zh-CN" : "en";
  const tl = targetLang === "zh-CN" ? "zh-CN" : "en";
  if (sl === tl) {
    return { translatedText: text.trim(), dictionary: [], provider: "mymemory" };
  }

  // 智能合并段落（每块 <= 440 字符），避免按单个换行拆成十几次请求触发 429，同时按句切分避免 480 字截断丢字
  const chunks = splitTextIntoChunks(text, 440);
  if (chunks.length > 8) {
    throw createHttpError("Text too long for MyMemory fallback", 413);
  }

  const translatedParts = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk.trim()) {
      translatedParts.push(chunk);
      continue;
    }
    if (i > 0) {
      await sleep(120);
    }
    const params = new URLSearchParams({
      q: chunk,
      langpair: `${sl}|${tl}`,
      de: "support@clearnote.app"
    });
    const res = await fetchWithTimeout(
      `https://api.mymemory.translated.net/get?${params.toString()}`,
      {},
      TIMEOUT_MYMEMORY_MS
    );
    if (!res.ok) throw createHttpError(`MyMemory HTTP ${res.status}`, res.status);
    const data = await res.json();
    const innerStatus = Number(data?.responseStatus || 200);
    const matchText = String(data?.responseData?.translatedText || "");

    if (innerStatus === 429 || /MYMEMORY WARNING/i.test(matchText)) {
      throw createHttpError("MyMemory HTTP 429", 429);
    }
    if (innerStatus >= 400) {
      throw createHttpError(`MyMemory HTTP ${innerStatus}`, innerStatus);
    }
    if (!matchText.trim()) throw new Error("Empty MyMemory result");
    translatedParts.push(matchText);
  }

  const joined = translatedParts.join("").trim();
  if (!joined) throw new Error("Empty MyMemory result");

  return {
    translatedText: joined,
    dictionary: [],
    provider: "mymemory"
  };
}

function buildFriendlyFailureMessage(errors) {
  const hasRateLimit = errors.some((e) => isRateLimitError(e.err));
  const allTimeouts = errors.length > 0 && errors.every((e) => isTimeoutError(e.err));

  if (hasRateLimit) {
    return {
      errorCode: "RATE_LIMITED",
      message: "当前免费翻译通道请求较为繁忙，请稍候几秒后点击重试。"
    };
  }
  if (allTimeouts) {
    return {
      errorCode: "NETWORK_TIMEOUT",
      message: "当前网络连接翻译服务超时，请检查网络是否畅通后点击重试。"
    };
  }
  return {
    errorCode: "TRANSLATE_UNAVAILABLE",
    message: "暂时无法连接翻译服务，请检查网络后点击重试。"
  };
}

async function executeTranslatePipeline(text, sourceLang, targetLang, label, cacheKey) {
  const providerChain = [
    {
      name: "google-gtx",
      run: () => translateViaGoogleGtx(text, sourceLang, targetLang),
      onError(err) {
        if (isTimeoutError(err)) {
          // 直连 Google 发生连接超时黑洞（如国内直连环境），同步熔断两个 Google 直连源，避免再白等第二个超时
          markProviderCooldown("google-gtx", COOLDOWN_TIMEOUT_MS);
          markProviderCooldown("google-chrome", COOLDOWN_TIMEOUT_MS);
        } else if (isRateLimitError(err)) {
          markProviderCooldown("google-gtx", COOLDOWN_RATE_LIMIT_MS);
        } else if (err?.status >= 500) {
          markProviderCooldown("google-gtx", COOLDOWN_SERVER_ERR_MS);
        }
      }
    },
    {
      name: "google-chrome",
      run: () => translateViaGoogleClients5(text, sourceLang, targetLang),
      onError(err) {
        if (isTimeoutError(err)) {
          markProviderCooldown("google-chrome", COOLDOWN_TIMEOUT_MS);
        } else if (isRateLimitError(err)) {
          markProviderCooldown("google-chrome", COOLDOWN_RATE_LIMIT_MS);
        } else if (err?.status >= 500) {
          markProviderCooldown("google-chrome", COOLDOWN_SERVER_ERR_MS);
        }
      }
    },
    {
      name: "clearnote-edge",
      run: () => translateViaClearNoteEdge(text, sourceLang, targetLang),
      onError(err) {
        if (isTimeoutError(err)) {
          markProviderCooldown("clearnote-edge", 2 * 60 * 1000);
        } else if (isRateLimitError(err)) {
          markProviderCooldown("clearnote-edge", 60 * 1000);
        } else if (err?.status >= 500) {
          markProviderCooldown("clearnote-edge", 45 * 1000);
        }
      }
    },
    {
      name: "browser-ai",
      run: () => translateViaBrowserBuiltIn(text, sourceLang, targetLang),
      onError() {}
    },
    {
      name: "mymemory",
      run: () => translateViaMyMemory(text, sourceLang, targetLang),
      onError(err) {
        if (isRateLimitError(err)) {
          markProviderCooldown("mymemory", COOLDOWN_RATE_LIMIT_MS);
        } else if (isTimeoutError(err)) {
          markProviderCooldown("mymemory", 2 * 60 * 1000);
        }
      }
    }
  ];

  const errors = [];
  let ranAny = false;

  for (const provider of providerChain) {
    if (!isProviderHealthy(provider.name)) continue;
    ranAny = true;
    try {
      const res = await provider.run();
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
      provider.onError(err);
      errors.push({ provider: provider.name, err });
    }
  }

  // 若所有通道均处于熔断冷却期（例如刚断网恢复），强制开放边缘网关与 Google GTX 做一次即时重探
  if (!ranAny) {
    providerCooldownUntil.delete("clearnote-edge");
    providerCooldownUntil.delete("google-gtx");
    for (const fallback of [providerChain[2], providerChain[0]]) {
      try {
        const res = await fallback.run();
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
        fallback.onError(err);
        errors.push({ provider: fallback.name, err });
      }
    }
  }

  const { errorCode, message } = buildFriendlyFailureMessage(errors);
  return {
    ok: false,
    sourceText: text,
    translatedText: "",
    directionLabel: label,
    sourceLang,
    targetLang,
    dictionary: [],
    errorCode,
    error: message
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

  if (text.length > MAX_TRANSLATE_CHARS) {
    return {
      ok: false,
      sourceText: text,
      translatedText: "",
      directionLabel: label,
      sourceLang,
      targetLang,
      dictionary: [],
      errorCode: "TEXT_TOO_LONG",
      error: `单次翻译文本过长（超过 ${MAX_TRANSLATE_CHARS} 字符），请分段选中或粘贴后重试。`
    };
  }

  await ensureSessionCacheHydrated();

  const cacheKey = `${sourceLang}->${targetLang}::${text}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey);
  }

  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const taskPromise = executeTranslatePipeline(
    text,
    sourceLang,
    targetLang,
    label,
    cacheKey
  ).finally(() => {
    inflightRequests.delete(cacheKey);
  });

  inflightRequests.set(cacheKey, taskPromise);
  return taskPromise;
}
