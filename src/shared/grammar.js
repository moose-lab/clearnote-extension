import { translateText } from "./translator.js";

function matchCase(replacement, original) {
  if (!original || !replacement) return replacement;
  if (original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

const GERUND_MAP = {
  hear: "hearing",
  see: "seeing",
  meet: "meeting",
  work: "working",
  discuss: "discussing",
  receive: "receiving",
  speak: "speaking",
  talk: "talking",
  collaborate: "collaborating",
  have: "having",
  get: "getting",
  join: "joining",
  read: "reading",
  connect: "connecting",
  chat: "chatting",
  learn: "learning",
  share: "sharing"
};

function toGerund(verb) {
  const lower = verb.toLowerCase();
  if (GERUND_MAP[lower]) return GERUND_MAP[lower];
  if (lower.endsWith("ie")) return lower.slice(0, -2) + "ying";
  if (lower.endsWith("e") && !lower.endsWith("ee")) return lower.slice(0, -1) + "ing";
  return lower + "ing";
}

// 专为中/日/韩英文办公学习者整理的职场高频易错与母语迁移规则库
const WORKPLACE_RULES = [
  {
    id: "WORK_LOOK_FORWARD_TO",
    regex: /\b(look(?:s|ed|ing)?\s+forward\s+to)\s+(hear|see|meet|work|discuss|receive|speak|talk|collaborate|have|get|join|read|connect|chat|learn|share)\b/gi,
    categoryZh: "动词搭配",
    categoryEn: "Verb Pattern",
    buildFix(match) {
      const prefix = match[1];
      const verb = match[2];
      return `${prefix} ${toGerund(verb)}`;
    },
    whyZh:
      "在“look forward to（期待）”这个固定短语里，to 是介词而不是不定式符号，因此后面接动词时必须用 -ing 动名词形式，不能直接用动词原形。",
    whyEn:
      'In the phrase "look forward to", "to" functions as a preposition rather than an infinitive marker, so the verb after it must take the -ing form.'
  },
  {
    id: "WORK_DISCUSS_ABOUT",
    regex: /\b(discuss(?:es|ed|ing)?)\s+about\b/gi,
    categoryZh: "介词冗余",
    categoryEn: "Redundant Preposition",
    buildFix(match) {
      return match[1];
    },
    whyZh:
      "受中文“讨论关于……”影响很容易多加 about，但英语里 discuss 本身就是及物动词（已包含“就……进行讨论”之意），后面直接跟讨论内容即可。",
    whyEn:
      '"Discuss" is a transitive verb that already means "talk about". Adding "about" is redundant—place the topic right after "discuss".'
  },
  {
    id: "WORK_MENTION_CONFIRM_ABOUT",
    regex: /\b(mention(?:s|ed|ing)?|confirm(?:s|ed|ing)?)\s+about\b/gi,
    categoryZh: "介词冗余",
    categoryEn: "Redundant Preposition",
    buildFix(match) {
      return match[1];
    },
    whyZh:
      "mention（提到）和 confirm（确认）在英语中都是及物动词，后面直接接宾语或从句即可，不需要加介词 about。",
    whyEn:
      'Both "mention" and "confirm" are transitive verbs in English. Connect them directly to their object without adding "about".'
  },
  {
    id: "WORK_EMPHASIZE_ON",
    regex: /\b(emphasize(?:s|d)?|emphasising|emphasizing)\s+on\b/gi,
    categoryZh: "介词冗余",
    categoryEn: "Redundant Preposition",
    buildFix(match) {
      return match[1];
    },
    whyZh:
      "名词形式 put emphasis on 需要 on，但动词 emphasize 本身直接接宾语（emphasize something），加 on 属于混用了名词和动词搭配。",
    whyEn:
      'While the noun phrase uses "emphasis on", the verb "emphasize" takes a direct object without "on".'
  },
  {
    id: "WORK_REVERT_BACK",
    regex: /\brevert(?:\s+back)?\s+to\s+(me|us|you)\b/gi,
    categoryZh: "地道职场表达",
    categoryEn: "Workplace Phrasing",
    buildFix(match) {
      return matchCase(`get back to ${match[1]}`, match[0]);
    },
    whyZh:
      "revert 本意是“恢复到之前的状态”（例如代码回滚）。在欧美职场邮件里表达“回复我/我们”，用 get back to me 或 reply 会自然、地道得多。",
    whyEn:
      '"Revert" literally means "return to a former state". To ask for or promise a response in modern business English, "get back to me/us" or "reply" sounds much more natural.'
  },
  {
    id: "WORK_PLEASE_REVERT",
    regex: /\bplease\s+revert(?:\s+back)?\b/gi,
    categoryZh: "地道职场表达",
    categoryEn: "Workplace Phrasing",
    buildFix(match) {
      return matchCase("please reply", match[0]);
    },
    whyZh:
      "please revert（或 revert back）是典型的非母语办公套话，不仅 revert back 语义重复，母语同事也更习惯直接简明的 please reply 或 please let me know。",
    whyEn:
      '"Please revert (back)" feels dated and redundant to native speakers. "Please reply" or "please let me know" is clearer and more natural.'
  },
  {
    id: "WORK_APPRECIATE_IT_IF",
    regex: /\b(would\s+appreciate|really\s+appreciate|appreciate)\s+if\s+(you|we|they)\b/gi,
    categoryZh: "句型结构",
    categoryEn: "Sentence Structure",
    buildFix(match) {
      const head = match[1];
      const pron = match[2];
      if (/^appreciate$/i.test(head)) {
        return `${matchCase("I would appreciate it", head)} if ${pron}`;
      }
      return `${head} it if ${pron}`;
    },
    whyZh:
      "在商务邮件高频礼貌句型里，appreciate 后面不能直接跟 if 从句，习惯上要先放一个形式宾语 it（I would appreciate it if you could...）。",
    whyEn:
      '"Appreciate" needs an object and shouldn\'t be followed straight by "if". Native English uses "it" as a placeholder object: "I would appreciate it if..."'
  },
  {
    id: "WORK_VERY_VERB",
    regex: /\bvery\s+(appreciate|like|enjoy|agree|thank|need|want|recommend)\b/gi,
    categoryZh: "副词修饰",
    categoryEn: "Adverb Usage",
    buildFix(match) {
      const verb = match[1].toLowerCase();
      if (verb === "thank") {
        return matchCase("thank you very much", match[0]);
      }
      return matchCase(`really ${match[1]}`, match[0]);
    },
    whyZh:
      "中文常说“非常感谢 / 非常赞同”，但在英语里 very 只能修饰形容词或副词，不能直接修饰动词。修饰动词要用 really（如 really appreciate）。",
    whyEn:
      '"Very" modifies adjectives and adverbs, never verbs directly. Use "really" before a verb (e.g., "really appreciate") instead.'
  },
  {
    id: "WORK_SUGGEST_YOU_TO",
    regex: /\b(suggest|recommend)\s+(me|you|him|her|us|them)\s+to\s+([a-zA-Z]+)\b/gi,
    categoryZh: "动词句型",
    categoryEn: "Verb Pattern",
    buildFix(match) {
      const verb = match[1];
      const objMap = {
        me: "I",
        you: "you",
        him: "he",
        her: "she",
        us: "we",
        them: "they"
      };
      const subj = objMap[match[2].toLowerCase()] || match[2];
      return `${verb} that ${subj} ${match[3]}`;
    },
    whyZh:
      "中文说“建议你做某事”，但英语中 suggest 和 recommend 不能接 somebody to do 结构！正确说法是 suggest that you do... 或 suggest doing...",
    whyEn:
      'Unlike "advise", "suggest" and "recommend" never take "person + to + verb". Use "suggest that you..." or "suggest + -ing" instead.'
  },
  {
    id: "WORK_UNCOUNTABLE_PLURAL",
    regex: /\b(informations|feedbacks|advices|equipments|softwares|researches|knowledges|furnitures|homeworks)\b/gi,
    categoryZh: "不可数名词",
    categoryEn: "Uncountable Noun",
    buildFix(match) {
      const singular = match[1].replace(/s$/i, "");
      return matchCase(singular, match[0]);
    },
    whyZh:
      "这个词在英语里属于不可数名词，永远不能加复数 -s（比如不能写 feedbacks 或 informations）。即使指“多条反馈/很多信息”，也直接保持原形。",
    whyEn:
      'This word is an uncountable noun in English and never takes a plural "-s", even when referring to several items. Always keep the singular form.'
  },
  {
    id: "WORK_PREP_BEFORE_NEXT_LAST",
    regex: /\b(on|in|at)\s+(this|next|last)\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|week|month|year|morning|afternoon|evening)\b/gi,
    categoryZh: "时间介词",
    categoryEn: "Time Preposition",
    buildFix(match) {
      return matchCase(`${match[2]} ${match[3]}`, match[0]);
    },
    whyZh:
      "当星期、周、月前面已经有 this / next / last 限定时，前面不需要再加介词 on / in / at（直接说 next Monday、this week 最地道）。",
    whyEn:
      'When a time expression starts with "this", "next", or "last", drop the preposition ("on", "in", "at"). Simply say "next Monday" or "this week".'
  },
  {
    id: "WORK_PREP_TOMORROW_YESTERDAY",
    regex: /\b(on|in|at)\s+(tomorrow|yesterday|today)\b/gi,
    categoryZh: "时间介词",
    categoryEn: "Time Preposition",
    buildFix(match) {
      return matchCase(match[2], match[0]);
    },
    whyZh:
      "today / tomorrow / yesterday 本身就可以直接作时间副词，前面不能加 on 或 in。",
    whyEn:
      '"Today", "tomorrow", and "yesterday" act as adverbs of time on their own—do not put "on" or "in" before them.'
  },
  {
    id: "WORK_PLEASE_KINDLY",
    regex: /\bplease\s+kindly\b/gi,
    categoryZh: "简洁礼貌表达",
    categoryEn: "Concise Politeness",
    buildFix(match) {
      return matchCase("please", match[0]);
    },
    whyZh:
      "please 和 kindly 都表达“劳烦、请”，叠在一起写 please kindly 在现代英文办公中略显冗余生硬，只用一个 please 就非常礼貌得体。",
    whyEn:
      'Combining "please" and "kindly" is redundant and can feel stiff in modern workplace emails. A simple "please" is polite and clean.'
  },
  {
    id: "WORK_AS_PER_DISCUSSED",
    regex: /\bas\s+per\s+discussed\b/gi,
    categoryZh: "职场固定搭配",
    categoryEn: "Idiom & Collocation",
    buildFix(match) {
      return matchCase("as discussed", match[0]);
    },
    whyZh:
      "as per 后面只能跟名词（例如 as per our discussion），不能直接跟过去分词 discussed。想写“如前所议”，直接用 as discussed 既简练又标准。",
    whyEn:
      '"As per" must be followed by a noun (e.g., "as per our discussion"), not a participle. Simply write "as discussed".'
  },
  {
    id: "WORK_HOW_DO_YOU_THINK",
    regex: /\bhow\s+do\s+you\s+think(?:\s+about\s+([a-zA-Z0-9\s]+?))?(?=[?.!,]|$)/gi,
    categoryZh: "常见母语干扰",
    categoryEn: "Natural Question",
    buildFix(match) {
      const tail = match[1] ? ` about ${match[1]}` : "";
      return matchCase(`what do you think${tail}`, match[0]);
    },
    whyZh:
      "询问别人看法时，中文习惯问“你怎么看”，但英语里 think 需要内容宾语（想的是“什么”），因此地道问法是 What do you think... 而不是 How do you think...",
    whyEn:
      'To ask for someone\'s opinion in English, use "What do you think..." rather than "How do you think...", since "what" serves as the object of "think".'
  },
  {
    id: "WORK_ARE_YOU_CONVENIENT",
    regex: /\b(?:if\s+)?you\s+are\s+convenient\b/gi,
    categoryZh: "常见母语干扰",
    categoryEn: "Word Choice",
    buildFix(match) {
      const hasIf = /^if\b/i.test(match[0]);
      const phrase = hasIf ? "if it works for you" : "it works for you";
      return matchCase(phrase, match[0]);
    },
    whyZh:
      "英语里 convenient 用来形容“时间、安排或方案方便”，不能用“人（you）”作主语。办公约时间说 if it works for you 或 if it is convenient for you 最自然。",
    whyEn:
      'In English, schedules or plans are "convenient", not people. Use "if it works for you" or "if it is convenient for you" when scheduling.'
  },
  {
    id: "WORK_ACCORDING_TO_ME",
    regex: /\baccording\s+to\s+(me|my\s+opinion)\b/gi,
    categoryZh: "地道表达",
    categoryEn: "Natural Phrasing",
    buildFix(match) {
      return matchCase("in my view", match[0]);
    },
    whyZh:
      "according to 只能用来引用“他人、报告或数据”，不能引用自己（according to me）。表达个人观点建议用 in my view 或 in my opinion。",
    whyEn:
      '"According to" is used for external sources, reports, or other people—never yourself. Use "in my view" or "in my opinion" instead.'
  }
];

const LT_CATEGORY_MAP = {
  TYPOS: { zh: "拼写检查", en: "Spelling" },
  GRAMMAR: { zh: "语法规则", en: "Grammar" },
  CONFUSED_WORDS: { zh: "易混词辨析", en: "Confused Words" },
  PUNCTUATION: { zh: "标点规范", en: "Punctuation" },
  CASING: { zh: "大小写规范", en: "Capitalization" },
  REDUNDANCY: { zh: "精简表达", en: "Conciseness" },
  STYLE: { zh: "文风优化", en: "Style" },
  COLLOCATIONS: { zh: "地道搭配", en: "Collocation" },
  MISC: { zh: "表达优化", en: "Usage" }
};

function getStaticRuleExplanationZh(ruleId, original, replacement) {
  const id = (ruleId || "").toUpperCase();
  if (id.includes("EN_A_VS_AN")) {
    return `冠词 a / an 取决于后面单词开头的“发音”而不是拼写字母。“${replacement}”的读音与冠词更匹配（例如 user 以 /j/ 辅音开头用 a，hour 中 h 不发音以元音开头用 an）。`;
  }
  if (id === "I_LOWERCASE") {
    return "英语中第一人称单数代词“I（我）”无论在句首还是句中，永远必须大写。";
  }
  if (
    id.includes("AGREEMENT") ||
    id.includes("HE_VERB_AGR") ||
    id.includes("PERS_PRONOUN_AGREEMENT") ||
    id.includes("NON3PRS_VERB")
  ) {
    return `主谓一致问题：句子的主语单复数或人称与动词形式需要保持一致，建议改为“${replacement}”。`;
  }
  if (id.includes("UPPERCASE_SENTENCE_START")) {
    return "英文完整句子的第一个单词首字母需要大写，使邮件和消息更专业易读。";
  }
  if (id.includes("MORFOLOGIK_RULE") || id.includes("HUNSPELL") || id.includes("SPELLING")) {
    return `单词“${original}”可能存在拼写笔误，常见正确拼写为“${replacement}”。`;
  }
  if (id.includes("DOUBLESPACE") || id.includes("WHITESPACE")) {
    return "此处存在多余或缺失的空格，调整后能让英文排版更整洁规范。";
  }
  if (id.includes("WORD_REPEAT")) {
    return `此处出现了连续重复的词“${original}”，保留单个“${replacement}”即可。`;
  }
  return "";
}

function buildFallbackExplanationZh(original, replacement, translatedMsg = "") {
  return (
    translatedMsg ||
    `此处使用“${replacement}”比“${original}”更符合标准英语语法与书写习惯。`
  );
}

async function batchTranslateGrammarMessages(messages) {
  const unique = Array.from(new Set(messages.filter(Boolean)));
  const resultMap = new Map();
  if (!unique.length) return resultMap;

  if (unique.length === 1) {
    const tr = await translateText(unique[0], "zh-CN");
    if (tr.ok && tr.translatedText) {
      resultMap.set(unique[0], tr.translatedText.trim());
    }
    return resultMap;
  }

  // 将多条语法英文提示合并为单次请求发送，彻底消除 Promise.all 8 路并发触发的 429 风暴
  const batchedInput = unique.map((msg, idx) => `[${idx + 1}] ${msg}`).join("\n");
  const tr = await translateText(batchedInput, "zh-CN");
  if (!tr.ok || !tr.translatedText) return resultMap;

  const markerRegex = /(?:\[(\d+)\]|【(\d+)】)\s*([\s\S]*?)(?=(?:\[\d+\]|【\d+】)|$)/g;
  let match;
  while ((match = markerRegex.exec(tr.translatedText)) !== null) {
    const index = Number(match[1] || match[2]) - 1;
    const content = (match[3] || "").trim();
    if (index >= 0 && index < unique.length && content) {
      resultMap.set(unique[index], content);
    }
  }

  if (resultMap.size === 0) {
    const lines = tr.translatedText
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === unique.length) {
      unique.forEach((orig, idx) => resultMap.set(orig, lines[idx]));
    }
  }

  return resultMap;
}

function runLocalWorkplaceChecks(text) {
  const issues = [];
  for (const rule of WORKPLACE_RULES) {
    rule.regex.lastIndex = 0;
    let match;
    while ((match = rule.regex.exec(text)) !== null) {
      const original = match[0];
      const replacement = rule.buildFix(match);
      if (!replacement || replacement === original) continue;
      issues.push({
        id: `${rule.id}_${match.index}`,
        ruleId: rule.id,
        offset: match.index,
        length: original.length,
        original,
        replacement,
        categoryZh: rule.categoryZh,
        categoryEn: rule.categoryEn,
        whyZh: rule.whyZh,
        whyEn: rule.whyEn,
        source: "workplace"
      });
    }
  }
  return issues;
}

async function runLanguageToolChecks(text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const body = new URLSearchParams({
      text,
      language: "en-US"
    });
    const res = await fetch("https://api.languagetool.org/v2/check", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json"
      },
      body: body.toString(),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`LanguageTool HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.matches)) return [];

    const rawIssues = [];
    for (const m of data.matches) {
      const offset = m.offset;
      const length = m.length;
      if (typeof offset !== "number" || typeof length !== "number" || length <= 0) continue;

      const original = text.slice(offset, offset + length);
      const topReplacement =
        Array.isArray(m.replacements) && m.replacements.length > 0
          ? m.replacements[0].value
          : null;
      if (topReplacement === null || topReplacement === original) continue;

      const catKey = m.rule?.category?.id || "MISC";
      const cat = LT_CATEGORY_MAP[catKey] || LT_CATEGORY_MAP.MISC;
      const ruleId = m.rule?.id || "GRAMMAR_RULE";
      const englishMessage = (m.message || "Consider using the suggested form here.").trim();

      rawIssues.push({
        id: `${ruleId}_${offset}`,
        ruleId,
        offset,
        length,
        original,
        replacement: topReplacement,
        alternatives: (m.replacements || []).slice(0, 3).map((r) => r.value),
        categoryZh: cat.zh,
        categoryEn: cat.en,
        rawMessageEn: englishMessage,
        whyEn: englishMessage,
        whyZh: "", // 稍后批量填充清晰中文解析
        source: "languagetool"
      });
    }
    return rawIssues;
  } catch (_) {
    // 离线或接口受限时仍可平滑使用本地职场语法引擎，不报错阻断
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function spansOverlap(a, b) {
  const aEnd = a.offset + a.length;
  const bEnd = b.offset + b.length;
  return a.offset < bEnd && b.offset < aEnd;
}

export function buildCorrectedResult(sourceText, issues) {
  const sorted = [...issues].sort((a, b) => a.offset - b.offset);
  const segments = [];
  let cursor = 0;
  let corrected = "";

  for (const issue of sorted) {
    if (issue.offset < cursor) continue;
    if (issue.offset > cursor) {
      const unchanged = sourceText.slice(cursor, issue.offset);
      segments.push({ type: "equal", text: unchanged });
      corrected += unchanged;
    }
    segments.push({
      type: "change",
      original: issue.original,
      replacement: issue.replacement,
      issueId: issue.id
    });
    corrected += issue.replacement;
    cursor = issue.offset + issue.length;
  }

  if (cursor < sourceText.length) {
    const tail = sourceText.slice(cursor);
    segments.push({ type: "equal", text: tail });
    corrected += tail;
  }

  return {
    correctedText: corrected,
    segments
  };
}

export async function checkEnglishGrammar(rawText) {
  const text = (rawText || "").trim();
  if (!text) {
    return {
      ok: true,
      sourceText: "",
      correctedText: "",
      isChineseInput: false,
      issues: [],
      segments: []
    };
  }

  // 如果用户不小心把纯中文粘进了英文纠错框，友好提示并给出英文翻译草稿
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinCount = (text.match(/[a-zA-Z]/g) || []).length;
  if (cjkCount >= 2 && cjkCount > latinCount) {
    const trans = await translateText(text, "en");
    return {
      ok: true,
      sourceText: text,
      correctedText: trans.ok ? trans.translatedText : text,
      isChineseInput: true,
      chineseDraftSuggestion: trans.ok ? trans.translatedText : "",
      issues: [],
      segments: [{ type: "equal", text: trans.ok ? trans.translatedText : text }]
    };
  }

  const [localIssues, ltIssues] = await Promise.all([
    Promise.resolve(runLocalWorkplaceChecks(text)),
    runLanguageToolChecks(text)
  ]);

  // 本地高精职场规则优先，过滤重叠的通用规则
  const accepted = [...localIssues];
  for (const cand of ltIssues) {
    const hasConflict = accepted.some((existing) => spansOverlap(existing, cand));
    if (!hasConflict) {
      accepted.push(cand);
    }
  }

  accepted.sort((a, b) => a.offset - b.offset);

  // 1. 优先匹配本地高频语法解释（0 网络请求）
  const dynamicCandidates = [];
  for (const issue of accepted) {
    if (issue.whyZh) continue;
    const staticZh = getStaticRuleExplanationZh(
      issue.ruleId,
      issue.original,
      issue.replacement
    );
    if (staticZh) {
      issue.whyZh = staticZh;
    } else if (issue.rawMessageEn && dynamicCandidates.length < 8) {
      dynamicCandidates.push(issue);
    }
  }

  // 2. 对剩余长尾规则将英文提示合并为至多 1 次批量翻译请求，杜绝多路并发限流
  const translatedMap = await batchTranslateGrammarMessages(
    dynamicCandidates.map((item) => item.rawMessageEn)
  );

  for (const issue of accepted) {
    if (!issue.whyZh) {
      const translatedMsg = issue.rawMessageEn
        ? translatedMap.get(issue.rawMessageEn) || ""
        : "";
      issue.whyZh = buildFallbackExplanationZh(
        issue.original,
        issue.replacement,
        translatedMsg
      );
    }
  }

  const { correctedText, segments } = buildCorrectedResult(text, accepted);

  return {
    ok: true,
    sourceText: text,
    correctedText,
    isChineseInput: false,
    issues: accepted,
    segments
  };
}
