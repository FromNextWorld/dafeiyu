# Empress Bridge Candidate (MIT)

《女王的游戏：盛世天下 女帝篇》（Steam AppID `4148240`）独立候选桥接器：纯内存 `512×288` 基线 JPEG 压图 + Windows 原生 WinRT 中文 OCR + Screen440 AES-128-GCM 双分支（正式结构 / 演练回执）严格双层校验与防误点门卫。

本目录为 FromNextWorld 独立开发的 Windows 扩展，按仓库根目录的 [MIT 许可证](../../LICENSE) 提供。代码只使用协议进行互通，本目录不含 Android 应用、引擎或外部测试样本。

**离线验证**可运行下文的 `standalone-verifier-selftest.js` 和 `self-test.js`。跨实现比较需要另备合成样本。`once`、`watch` 等入口可能读取窗口，`--dry-run` 只限制实际点击。请在获得授权后再使用窗口采集和外部联动。

## 核心特性
- **0 图片落盘**：窗口抓帧、WinRT `zh-Hans-CN` 全分辨率 OCR、画面指纹哈希、`512×288` 基线 JPEG 压缩与 Base64 编码均在内存中完成；默认无真实点击与无正式日志写入。
- **独立零第三方依赖校验器（`src/screen440-reply-verifier.js`，仅用 Node 内置 `crypto`）**：
  - 严格 `TextDecoder('utf-8', { fatal: true })` 字节解码（拒绝 `0xff` 等非法 UTF-8）+ 零依赖 JSON 词法解析器（拒绝任意层级重复键与 `__proto__`/`constructor`/`prototype` 原型污染键）。
  - **不可伪造加密解封绑定**：仅 `verifyScreen440AuthenticatedEnvelope`（AES-128-GCM + 响应 AAD `xixi-screen/1|reply|<requestNonce>|<statusCode>` + `env.nonce !== requestNonce` + 12B IV + 16B tag）在模块私有未导出 `WeakMap` 登记一次性解封票据；纯形状校验接口（`verifyScreen440ReplyBytes` / `verifyScreen440ReplyObject`）永远不会写入该 `WeakMap`，也不可能授出 `allowAction=true` 或 `logAsReal=true`。
  - **严格小于（`<`）双时钟分离**（解封层、消费层与 `bridge.js` 最终动作前统一执行，每次重读新鲜单调时钟，绝不复用冻结的 `context.monoNowMs`）：
    - **收题签发墙钟差**：保持 `Math.abs(issuedAtDeltaMs) <= 30,000 ms`（`±30,000` 放行，`±30,001` 拒绝 `STALE_ISSUED_AT_SKEW`），绝不对答复到达时间重套 30 秒。
    - **单调处理时限与许可到期取更早者**：基于 `process.hrtime.bigint()` 单调时钟（免疫系统墙钟跳变）强制 `nowMono < Math.min(questionStartMonoMs + 45000, permitExpiresMonoMs)`（`>= 45,000 ms` 拒 `QUESTION_PROCESSING_TIMEOUT`；`>= permitExpiresMonoMs` 拒 `PERMIT_EXPIRED`；`ageMs` 严格 `0 <= ageMs < Math.min(45000, remainingAtAcceptMs)` 且 `0 < remainingAtAcceptMs <= 600000`）。
  - **精确 8 键双分支**：
    - **正式结构分支**（`source === 'screen:session' && simulated === false`）：解码后完整 `text`（含三前缀与两 LF，非外层 JSON）UTF-8 字节 `1..512`（超限硬拒 `TEXT_UTF8_BYTE_LIMIT`，绝不截断），严格 LF `\n` 分隔 3 行，拦截前导 BOM、浮点整数词法（如 `1.0`）、JSON 未配对代理项、全部 66 个 Unicode 非字符、控制/零宽/非 ASCII 空白字符及首尾空格；`吐槽：`（1..40 码点）、`选择：`（仅 `【观望】` 或 `【选1】..【选99】`）、`首评：`（1..80 码点）；零默认值伪造、零静默截断，默认返回 `verdict: 'valid-structure-only', allowAction: false, logAsReal: false`。
    - **演练分支**（`source === 'screen:fixture' && simulated === true`）：精确匹配 `'隔离图样 ' + expectedImageHashPrefix12`，返回 `verdict: 'fixture-only', allowAction: false, logAsReal: false`。
- **实况消费门卫、严格选项校验与原子防重**：
  - 实况执行要求显式 `synthetic === false && execution === true && liveMode === true && roundApproved === true`、不可伪造加密票据、全部非空许可/上下文/新鲜快照字段与原子 `replayGuard` 消耗；默认 `synthetic: true`、`autoClick: false`。
  - `validateAndNormalizeChoices` 禁止混用编号、重复编号（`CHOICES_DUPLICATE_INDEX`）、编号空洞（`CHOICES_NON_CONTIGUOUS_INDEX`）及数组下标回退；越界硬拒绝 `CHOICE_OUT_OF_RANGE`；`【观望】` 永不点击。
  - `BrainClient.analyzeScreen` 在首个 `await` 前同步抢占 `inFlight` 与指纹，杜绝并发双发；`bridge.js` 在 `showBubbleFn` / `safeClickFn` / `appendLogFn` 之前均执行 `verifyBeforeFinalAction` 复核。
- **可移植路径配置**：
  - `src/pet-ipc.js` 默认按相对路径解析 `../BlueFish/FishCtl.exe`，并支持通过 `XIXI_FISH_CTL_PATH` 或 `--fish-ctl-path` 覆盖。

## 目录结构
- `src/screen440-reply-verifier.js`：零第三方依赖纯自研 Screen440 加密解封、双分支验形、双时钟校验与消费门卫（可直接跨机离线互验）
- `src/aes-gcm-envelope.js`：Screen440 AES-128-GCM 请求/回执封包解封（收口至 `verifyScreen440AuthenticatedEnvelope`）
- `src/jpeg-contract.js`：Screen440 `v1` 6 键内层 JSON、`SOF0`（禁 `SOF2`）与 Node 18/24 兼容 UTF-8 校验
- `src/brain-client.js`：Screen440 客户端、同步原子并发去重与严格解析
- `src/bridge.js`：主入口、Layer 2 消费门卫与最终动作前 `verifyBeforeFinalAction` 复核
- `src/pet-ipc.js` / `src/bubble-overlay.ps1`：相对路径 BlueFish 桌宠气泡联动与备用 WPF 气泡
- `src/safe-clicker.js` / `src/safe-clicker.ps1`：安全鼠标点击器（默认关闭实点，带 `(0,0)` 急停）
- `src/winrt-ocr-lib.psm1` / `src/screen-capture-ocr.ps1` / `src/screen-capture.js` / `src/ocr-classifier.js`：纯内存抓屏与 WinRT 中文 OCR
- `src/comment-logger.js`：纯文字正式记录器（仅允许在经验证的实况模式写入）
- `scripts/standalone-verifier-selftest.js`：与 `src/screen440-reply-verifier.js` 配套的零图/零密钥/无副作用独立全面自测
- `scripts/self-test.js`：100% 无副作用离线协议、双时钟矩阵与防火墙自测
- `scripts/cross-verify-vectors.js`：安卓首批 26 样例双实现（原桥 vs 候选桥）离线逐项交叉核验脚本

## 离线验证命令（兼容 Node 18 与 Node 24）
```bash
node scripts/standalone-verifier-selftest.js
node scripts/self-test.js
node scripts/cross-verify-vectors.js --vectors <path-to-vectors.json> --legacy <path-to-legacy-empress-bridge>
```
