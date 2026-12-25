---
description: "Web 客户端中的 Harness 产品名称、首页快捷入口与 Sarvam 工作室页面。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

[English](README.md) | 中文

## 概述

本包显示带有 Sarvam AI 归属说明的 Harness 产品名称，添加四个调用 Sarvam 的工作室页面（文字转语音、语音转文字、翻译、文档）、一个本地声音库，以及一个展示各项能力的探索页面，并在空白首页的输入框下方放置快速开始按钮。本包不附带徽标图形。工作室页面不向会话添加内容，也不为智能体增加模型请求。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

随产品提供的 Web 与 Desktop 组合已挂载本插件。请在 **设置 → 模型 → Sarvam AI** 中添加 `SARVAM_API_KEY` 凭据；没有凭据存储的组合可在环境变量中设置。

### 选择 profile

`DSH_CLIENT_BUILD_PROFILE` 决定侧栏是否显示 Harness 名称：`official` 构建注册该名称，其他取值保留外壳的本地构建标签。首页快捷入口与工作室页面在所有 profile 中注册。`DSH_CLIENT_TITLE` 设置浏览器标题。

### 工作室页面

从侧栏的工作室分区打开页面。语音转文字接受 30 秒以内的录音或音频文件。文档页面读取最多 20 页的 PDF 或图片。两者都会在上传前拒绝超过 14 MB 的文件。

每个页面把表单与两个标签页并排放置。代码标签页以 JavaScript 显示表单将发送的请求，密钥从 `SARVAM_API_KEY` 读取；输出标签页显示结果，并在运行请求时自动切换过去。标题栏中的链接打开对应的 Sarvam API 参考文档。窄窗口中标签页排在表单下方。

### 声音库

添加自己的音频文件，然后命名、按用途和性别归类，并在页面底部的播放栏中播放。收藏的声音显示为精选卡片。页面不附带任何声音。文件保存在此浏览器的 IndexedDB 中，不会上传。

### 探索页面

从侧栏的探索分区打开。选择一张卡片会开启一个会话，并把该卡片的示例请求放入输入框。筛选项按代码、研究、规划或语言类工作缩小卡片范围。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

浏览器半部（[`src/client/index.ts`](src/client/index.ts)）注册词典、`main` 面板及其 `sidebar.panellist` 行、`conversation.hero.footer` 快速开始按钮、探索面板、一个空的首屏标志，并在 `official` 构建中注册侧栏标志与名称。侧栏标志是仅用于收起栏的面板图标，使收起后的侧栏保留可见的展开控件。node 半部（[`src/index.ts`](src/index.ts)）注册一个需要认证且仅限所有者的前缀路由 `/studio/sarvam`，其处理函数（[`src/studio-host.ts`](src/studio-host.ts)）校验 JSON 请求体、添加 API key 并调用 Sarvam。API key 不会到达浏览器。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [ui-sidebar](../ui-sidebar/README.zh.md)——声明品牌插槽与面板列表。
- [ui-conversation](../ui-conversation/README.zh.md)——声明首屏标志与页脚插槽。
- [Sarvam 参考记录](../../../SARVAM_REFERENCE.md)——记录所用的 API 路由与限制。

-----

<a id="model-experience"></a>
## 模型体验

无，因为本包只贡献浏览器页面及其 Host 代理；这里没有任何内容进入智能体的模型请求。

#### KV Cache 影响

无；本包既不组装也不发送智能体的提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **固定的 Sarvam 模型**——各工作室页面使用的模型与 API 地址是常量，而不是 `Config` 字段。
- **仅支持短音频**——语音转文字使用 REST 路由，更长的音频需要 Sarvam 的批处理 API。
- **十二种声音**——文字转语音列出固定的一组 Bulbul v3 说话人。
- **固定的能力列表**——探索页面的卡片写在本包内，不随当前预设挂载的工具变化。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
