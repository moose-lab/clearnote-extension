# 轻译 ClearNote · Chrome 英文办公翻译与语法伴侣

> **轻译 ClearNote** is a free, open-source Chrome extension by [Li Minghao](https://www.minghao.si/) that translates between Chinese and English and checks workplace English grammar, explaining each fix in both languages. It is zero-config, available now, and is **not** the ClearNote notes app (`clearnote.app`).

[![Official Site](https://img.shields.io/badge/landing%20page-desk.minghao.si-177961)](https://desk.minghao.si)
[![Version](https://img.shields.io/badge/version-v1.0.2-177961)](https://github.com/moose-lab/clearnote-extension/releases/tag/v1.0.2)
[![Manifest](https://img.shields.io/badge/Chrome-Manifest%20V3-blue)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

**官方落地页与在线体验**：<https://desk.minghao.si> · **设计规范**：[DESIGN.md](./DESIGN.md)

**轻译 ClearNote** 专为日常英文办公的非母语职场人士打造：无需注册账号、无需配置 API Key，安装后开箱即用。

---

## 核心功能

### 1. 读英文消息流：极速实时中英互译
- **侧边栏伴读模式（Chrome Side Panel）**：固定在浏览器右侧，浏览 Slack、Teams、飞书、Gmail、GitHub 或海外文档时，复制英文即可自动呈现高可读性中文译文，绝不遮挡原屏幕。
- **连按两次复制唤起（`Cmd+C × 2` / `Ctrl+C × 2`）**：贴合办公肌肉记忆——正常复制一次完全不打扰，快速连按两次复制原地弹出清爽翻译卡片。
- **克制划词语义胶囊**：鼠标选中文字后只在角落浮现小巧的上下文胶囊，自动识别「只读 vs 可编辑框」与「中文 vs 英文」意图，点击才展开卡片。
- **多级弹性翻译通道（v1.0.2 全面升级）**：
  - `POST` 协议承载长文本 + 自动分块，彻底消除长邮件 `URL Too Long` 报错；
  - 内置超时熔断器（Circuit Breaker）、在途请求合并去重与 `chrome.storage.session` 会话级缓存；
  - 支持 Google 直连、ClearNote 无日志边缘网关、Chrome 138+ 端侧内置 `Translator` API 与 MyMemory 合并分块兜底。

### 2. 写英文回复：语法纠错 + 「为什么这样改」双语解析
- **一键切换「中文讲解 / English」**：不只给修改结果，更用大白话逐条讲清为什么原表达生硬、母语同事为什么这样写。
- **内置非母语职场高频易错规则引擎**：本地 0 延迟精准识别 `discuss about`、`look forward to hear`、`feedbacks / informations`、`revert back`、`appreciate if`、`on next Monday`、`please kindly`、`according to me` 等高频中式英语，并结合 LanguageTool 实时语法检查。
- **一键替换回网页输入框**：在邮件/聊天输入框中选中草稿纠错或中译英后，支持直接替换回原输入框。

### 3. 30 秒零门槛新手引导 & 隐私本地优先
- 首次安装自动打开交互式上手页，30 秒体验全部核心能力。
- 无需登录账号，不收集、不存储任何网页浏览历史；仅在用户主动触发翻译或纠错时通过 HTTPS 实时传输当前选中/输入文本。详见[隐私权政策](https://desk.minghao.si/privacy)。

---

## 安装方式

### 方式一：下载 Release 压缩包安装（推荐）
1. 前往 [GitHub Releases](https://github.com/moose-lab/clearnote-extension/releases) 下载最新版 `clearnote-extension-v1.0.2.zip` 并解压。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启右上角 **「开发者模式（Developer mode）」**。
3. 点击左上角 **「加载已解压的扩展程序（Load unpacked）」**，选择解压后的目录即可。

### 方式二：克隆源码本地运行
```bash
git clone https://github.com/moose-lab/clearnote-extension.git
```
在 `chrome://extensions/` 中开启开发者模式，点击 **「加载已解压的扩展程序」** 选择克隆后的 `clearnote-extension` 目录即可使用。

> 建议点击浏览器右上角拼图图标，将「轻译 ClearNote」固定到工具栏方便随时打开。

---

## 项目结构

```text
clearnote-extension/
├── manifest.json                 # Chrome Extension Manifest V3 配置
├── icons/                        # 扩展图标 (16/32/48/128px)
├── src/
│   ├── background.js             # MV3 Service Worker（消息路由、右键菜单、侧边栏）
│   ├── content/
│   │   └── content.js            # 网页 Shadow DOM 悬浮胶囊与卡片（划词 / 双击复制 / 一键替换）
│   ├── workspace/
│   │   ├── popup.html            # 工具栏弹窗视图
│   │   ├── sidepanel.html        # 右侧边栏常驻伴读视图
│   │   ├── workspace.js          # 实时互译、剪贴板伴读、语法检查与交互逻辑
│   │   └── workspace.css         # 护眼排版样式
│   ├── onboarding/               # 30 秒首次安装交互式引导页
│   └── shared/
│       ├── translator.js         # 多级弹性翻译引擎（POST / 熔断 / 去重 / 分块 / Session 缓存）
│       ├── grammar.js            # 职场高频规则引擎 + LanguageTool + 批量中文解析
│       ├── intent.js             # 中英文识别与读写上下文意图路由
│       └── storage.js            # 本地偏好设置与最近查询历史存储
├── scripts/
│   └── build-zip.mjs             # 一键打包 Chrome Web Store 发布包
└── tests/
    └── extension.test.mjs        # Node 原生自动化回归测试
```

---

## 开发、测试与打包

环境要求：Node.js 18+（零第三方 npm 依赖，纯原生 ESM + Chrome MV3）。

```bash
# 运行全部自动化单元测试
node --test tests/extension.test.mjs

# 打包 Chrome Web Store 发布 ZIP（输出至 release/clearnote-extension-v<version>.zip）
node scripts/build-zip.mjs
```

---

## 版本记录（Changelog）

### v1.0.2 (2026-12-12)
- **彻底解决线上 `MyMemory HTTP 429` 限流风暴与 9 秒超时卡顿**：
  - Google 直连升级为 `POST` 请求体 + 长文本分块，修复海外/代理用户长邮件触发 `HTTP 400/414` 跌落问题；
  - 接入 ClearNote 无日志边缘翻译网关与 Chrome 138+ 端侧 `Translator` API 兜底；
  - 新增通道超时/429 熔断器、在途请求合并去重与 `chrome.storage.session` 会话级缓存；
  - MyMemory 兜底改为按 `<= 440` 字符智能合并分块并识别软限流警告，区分限流与网络超时提示文案；
  - 语法检查中文解析由最高 8 路并发合并为 0~1 次请求；
  - 修复网页悬浮卡缓存失败状态导致无法重试的问题，并在悬浮卡与工作台新增「点击重试」按钮。

### v1.0.1 (2026-12-03)
- 引入读写上下文智能路由（[intent.js](./src/shared/intent.js)）：只读英文自动译中文、可编辑框英文自动查语法、中文自动译英文；
- 网页划词浮窗升级为双操作语义胶囊，支持输入框一键替换译文与语法修改结果；
- 分离划词暂存状态与卡片激活状态，修复切换选区时的旧缓存串台问题。

### v1.0.0 (2026-11-23)
- 首个正式版本发布：剪贴板 & 侧边栏实时中英互译、双击复制唤起、职场高频英文语法纠错与中/英双语原理解析、30 秒交互式新手引导。

---

## License

[MIT](./LICENSE) © [moose-lab](https://github.com/moose-lab)
