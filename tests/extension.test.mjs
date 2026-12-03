import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  detectLanguageDirection,
  translateText,
  splitTextIntoChunks,
  resetTranslatorStateForTests
} from "../src/shared/translator.js";
import { checkEnglishGrammar, buildCorrectedResult } from "../src/shared/grammar.js";
import {
  classifyTextLanguage,
  resolveInputIntent,
  formatSourceLabel
} from "../src/shared/intent.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

test("manifest.json is valid MV3 and all referenced files exist", () => {
  const manifestPath = path.join(rootDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));

  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes("clipboardRead"));
  assert.ok(manifest.permissions.includes("sidePanel"));

  const requiredFiles = [
    manifest.action.default_popup,
    manifest.side_panel.default_path,
    manifest.background.service_worker,
    ...manifest.content_scripts[0].js,
    ...Object.values(manifest.icons),
    "src/onboarding/onboarding.html",
    "src/onboarding/onboarding.js",
    "src/onboarding/onboarding.css",
    "src/shared/intent.js",
    "src/workspace/workspace.js",
    "src/workspace/workspace.css"
  ];

  for (const rel of requiredFiles) {
    const abs = path.join(rootDir, rel);
    assert.ok(fs.existsSync(abs), `Expected file to exist: ${rel}`);
  }
});

test("detectLanguageDirection accurately routes EN->ZH and ZH->EN", () => {
  const enMsg = detectLanguageDirection(
    "Hey team, could we sync on the Q4 roadmap before Thursday?"
  );
  assert.equal(enMsg.sourceLang, "en");
  assert.equal(enMsg.targetLang, "zh-CN");

  const zhDraft = detectLanguageDirection("我们可以在周四下午对齐一下下季度的排期吗？");
  assert.equal(zhDraft.sourceLang, "zh-CN");
  assert.equal(zhDraft.targetLang, "en");

  const forcedEn = detectLanguageDirection("Hello world", "en");
  assert.equal(forcedEn.targetLang, "en");
});

test("checkEnglishGrammar catches classic workplace non-native errors with ZH & EN reasons", async () => {
  // Mock global fetch so test runs fast and deterministically in offline sandbox
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("languagetool")) {
      return {
        ok: true,
        async json() {
          return {
            matches: [
              {
                offset: 0,
                length: 2,
                message: "Did you mean 'Hi'?",
                replacements: [{ value: "Hi" }],
                rule: { id: "UPPERCASE_SENTENCE_START", category: { id: "CASING" } }
              }
            ]
          };
        }
      };
    }
    return {
      ok: true,
      async json() {
        return [[["你好", "Hi", null, null, 1]], null, "en"];
      }
    };
  };

  try {
    const draft =
      "hi Mark, we discussed about the schedule on yesterday. Please kindly revert back to me, and I look forward to hear your feedbacks!";
    const res = await checkEnglishGrammar(draft);

    assert.equal(res.ok, true);
    assert.equal(res.isChineseInput, false);
    assert.equal(
      res.correctedText,
      "Hi Mark, we discussed the schedule yesterday. Please get back to me, and I look forward to hearing your feedback!"
    );

    assert.ok(res.issues.length >= 5);
    for (const issue of res.issues) {
      assert.ok(issue.whyZh && issue.whyZh.length > 5, `Missing whyZh on ${issue.ruleId}`);
      assert.ok(issue.whyEn && issue.whyEn.length > 5, `Missing whyEn on ${issue.ruleId}`);
      assert.ok(issue.categoryZh && issue.categoryEn);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("translateText falls back cleanly across providers when primary fails", async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls += 1;
    if (String(url).includes("translate.googleapis.com")) {
      throw new Error("Simulated network block");
    }
    if (String(url).includes("clients5.google.com")) {
      return {
        ok: true,
        async json() {
          return ["请查收附件中的会议纪要。"];
        }
      };
    }
    throw new Error("Unexpected URL");
  };

  try {
    const res = await translateText("Please find the meeting notes attached.");
    assert.equal(res.ok, true);
    assert.equal(res.translatedText, "请查收附件中的会议纪要。");
    assert.ok(calls >= 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("buildCorrectedResult produces clean diff segments without overlap corruption", () => {
  const out = buildCorrectedResult("I very appreciate your feedbacks.", [
    { id: "1", offset: 2, length: 15, original: "very appreciate", replacement: "really appreciate" },
    { id: "2", offset: 23, length: 9, original: "feedbacks", replacement: "feedback" }
  ]);
  assert.equal(out.correctedText, "I really appreciate your feedback.");
  assert.equal(out.segments.filter((s) => s.type === "change").length, 2);
});

test("resolveInputIntent routes read-only vs editable and ZH vs EN accurately", () => {
  // 1. 只读英文 -> 实时翻译（英 -> 中）
  const readEn = resolveInputIntent({
    text: "Please share the updated deck before 3 PM.",
    isEditable: false,
    source: "page-selection"
  });
  assert.equal(readEn.mode, "translate");
  assert.equal(readEn.preferredTarget, "zh-CN");
  assert.equal(readEn.primaryLabel, "译成中文");

  // 2. 只读中文 -> 实时翻译（中 -> 英）
  const readZh = resolveInputIntent({
    text: "请帮我确认一下明天的会议议程",
    isEditable: false,
    source: "page-selection"
  });
  assert.equal(readZh.mode, "translate");
  assert.equal(readZh.preferredTarget, "en");
  assert.equal(readZh.primaryLabel, "译成英文");

  // 3. 可写英文 -> 英文语法检查
  const editEn = resolveInputIntent({
    text: "I look forward to hear your feedbacks.",
    isEditable: true,
    source: "page-selection"
  });
  assert.equal(editEn.mode, "grammar");
  assert.equal(editEn.primaryLabel, "查语法");
  assert.equal(editEn.secondaryMode, "translate");

  // 4. 可写中文 -> 中文翻译英文
  const editZh = resolveInputIntent({
    text: "我们明天下午三点对齐一下需求",
    isEditable: true,
    source: "page-selection"
  });
  assert.equal(editZh.mode, "translate");
  assert.equal(editZh.preferredTarget, "en");
  assert.equal(editZh.primaryLabel, "译成英文");

  // 单汉字识别
  assert.equal(classifyTextLanguage("好"), "zh");
  assert.equal(classifyTextLanguage("OK"), "en");

  // 来源文案
  assert.equal(formatSourceLabel("page-selection", false), "当前网页选中");
  assert.equal(formatSourceLabel("page-selection", true), "当前输入框选中");
  assert.equal(formatSourceLabel("clipboard", false), "剪贴板");
});

test("content.js separates pending selection from active card state and avoids caching failed results", () => {
  const contentSrc = fs.readFileSync(path.join(rootDir, "src/content/content.js"), "utf-8");
  assert.ok(contentSrc.includes("let pendingSelection = null;"));
  assert.ok(contentSrc.includes('let activeCardText = "";'));
  assert.ok(contentSrc.includes("GET_PAGE_CONTEXT"));
  assert.ok(contentSrc.includes("translateRequestSeq"));
  assert.ok(contentSrc.includes("replace-trans-editable"));
  assert.ok(contentSrc.includes("cachedTranslateResult?.ok"));
  assert.ok(contentSrc.includes("retry-translate"));
});

test("translator uses POST body for long texts, circuits Google timeouts to ClearNote Edge, and deduplicates in-flight calls", async () => {
  resetTranslatorStateForTests();
  const origFetch = globalThis.fetch;
  const seenCalls = [];

  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    seenCalls.push({ url: u, method: opts.method || "GET", body: opts.body || "" });

    if (u.includes("translate.googleapis.com")) {
      const abortErr = new Error("The operation was aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (u.includes("clients5.google.com")) {
      throw new Error("Should have been circuit-broken when Google GTX timed out!");
    }
    if (u.includes("clearnote-service.moosemosse19.workers.dev/api/translate")) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            translatedText: "这是一封通过边缘网关稳定翻译的长工作邮件。",
            dictionary: [],
            provider: "edge-google-gtx"
          };
        }
      };
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  try {
    const longEmail = Array.from(
      { length: 30 },
      (_, i) => `Paragraph ${i + 1}: Please review the updated Q4 launch checklist before Friday.`
    ).join("\n");

    // 并发触发两次相同请求，验证在途合并去重 + Google 超时直接跳到边缘代理（不白等第二个 Google）
    const [r1, r2] = await Promise.all([
      translateText(longEmail),
      translateText(longEmail)
    ]);

    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r1.provider, "edge-google-gtx");
    assert.equal(seenCalls.length, 2); // 1 次 Google GTX POST + 1 次 ClearNote Edge POST
    assert.equal(seenCalls[0].method, "POST");
    assert.ok(!seenCalls[0].url.includes("Paragraph%201"), "Long text must not be stuffed into GET query");

    // 紧接着翻译新句子：Google 处于熔断冷却期，应 0ms 直接命中 ClearNote Edge（仅新增 1 次请求）
    const r3 = await translateText("Could we sync tomorrow morning?");
    assert.equal(r3.ok, true);
    assert.equal(seenCalls.length, 3);
    assert.ok(seenCalls[2].url.includes("/api/translate"));
  } finally {
    globalThis.fetch = origFetch;
    resetTranslatorStateForTests();
  }
});

test("MyMemory fallback packs multi-line messages into a single chunk and classifies 429 cleanly", async () => {
  resetTranslatorStateForTests();
  const origFetch = globalThis.fetch;
  let myMemoryCalls = 0;

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("api.mymemory.translated.net")) {
      myMemoryCalls += 1;
      assert.ok(u.includes("de=support%40clearnote.app"));
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            responseStatus: 200,
            responseData: {
              translatedText: "第一行\n第二行\n第三行"
            }
          };
        }
      };
    }
    const err = new Error("Upstream HTTP 502");
    err.status = 502;
    throw err;
  };

  try {
    const multiLine = "Line one.\nLine two.\nLine three.\nLine four.";
    assert.equal(splitTextIntoChunks(multiLine, 440).length, 1);
    const res = await translateText(multiLine);
    assert.equal(res.ok, true);
    assert.equal(res.provider, "mymemory");
    assert.equal(myMemoryCalls, 1, "Multi-line short text must be packed into 1 MyMemory call");
  } finally {
    globalThis.fetch = origFetch;
    resetTranslatorStateForTests();
  }

  // 验证 MyMemory 软 429 (HTTP 200 + MYMEMORY WARNING) 被拦截并返回清晰的限流提示而非假译文或误导超时文案
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("api.mymemory.translated.net")) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            responseStatus: 429,
            responseData: {
              translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY"
            }
          };
        }
      };
    }
    throw new Error("Simulated block");
  };

  try {
    const failRes = await translateText("Another uncached workplace message");
    assert.equal(failRes.ok, false);
    assert.equal(failRes.errorCode, "RATE_LIMITED");
    assert.ok(!failRes.error.includes("网络连接翻译服务超时"));
  } finally {
    globalThis.fetch = origFetch;
    resetTranslatorStateForTests();
  }
});

test("checkEnglishGrammar batches multiple unknown LanguageTool explanations into a single translation request", async () => {
  resetTranslatorStateForTests();
  const origFetch = globalThis.fetch;
  let translateCalls = 0;

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("languagetool")) {
      return {
        ok: true,
        async json() {
          return {
            matches: [
              {
                offset: 0,
                length: 5,
                message: "Custom grammar tip one.",
                replacements: [{ value: "Alpha" }],
                rule: { id: "CUSTOM_RULE_1", category: { id: "GRAMMAR" } }
              },
              {
                offset: 7,
                length: 4,
                message: "Custom grammar tip two.",
                replacements: [{ value: "beta" }],
                rule: { id: "CUSTOM_RULE_2", category: { id: "STYLE" } }
              },
              {
                offset: 13,
                length: 5,
                message: "Custom grammar tip three.",
                replacements: [{ value: "gamma" }],
                rule: { id: "CUSTOM_RULE_3", category: { id: "MISC" } }
              }
            ]
          };
        }
      };
    }
    if (u.includes("translate.googleapis.com")) {
      translateCalls += 1;
      return {
        ok: true,
        status: 200,
        async json() {
          return [
            [
              ["[1] 自定义语法建议一。\n", "[1] Custom grammar tip one.\n"],
              ["[2] 自定义语法建议二。\n", "[2] Custom grammar tip two.\n"],
              ["[3] 自定义语法建议三。", "[3] Custom grammar tip three."]
            ]
          ];
        }
      };
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  try {
    const res = await checkEnglishGrammar("alpha, Beta, Gamma.");
    assert.equal(res.ok, true);
    assert.equal(res.issues.length, 3);
    assert.equal(translateCalls, 1, "3 dynamic grammar explanations must be batched into 1 translation request");
    assert.equal(res.issues[0].whyZh, "自定义语法建议一。");
    assert.equal(res.issues[1].whyZh, "自定义语法建议二。");
    assert.equal(res.issues[2].whyZh, "自定义语法建议三。");
  } finally {
    globalThis.fetch = origFetch;
    resetTranslatorStateForTests();
  }
});
