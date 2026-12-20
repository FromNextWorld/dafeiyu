# 一次互动会留下什么

[回到首页](../README.md) · [盛饭](#一碗饭怎样回到桌面) · [小本本](#希希怎样复盘) · [问答与取消](#固定问答与取消) · [目标私聊](#目标私聊) · [断网和退出](#断网或退出后还剩什么) · [改代码](#按功能找源码)

从桌宠进屋按一次 **5**，她能记住你打过饭，希希的「经历」里却不会多一行。浏览器里的同一个动作又只会增加喂饭计数。要看懂这些差别，可以从三个入口分别试。

| 入口 | 做一次什么 | 去哪里看结果 |
| --- | --- | --- |
| [桌宠](../README.md#从干净目录开始) | 从托盘进屋打饭，再关掉房间 | 「我的小本子」和本地对话 |
| [小屋](../README.md#海盐小屋) | 浏览器进屋，再打一次饭 | 小屋自己的喂饭计数 |
| [希希](../README.md#android-希希) | 亲手记一次选择，事后补上结果 | 「希希小本本」的经历、夜里回想和人物卡 |

两个手机开发样例都放在 `extensions/` 下。[DSH Go 示例](../extensions/dsh-go)研究一条消息怎样往返，[手机状态样例](../extensions/phone-mind)研究一轮操作怎样撤销或恢复。[希希的构建脚本](../android/build.py)不会把它们打进主应用。

## 一碗饭怎样回到桌面

**先看结果。** 右击托盘图标，在「串门 · 小屋 / 小本子」里选「打开本机小屋」。等小肥鱼和成年版大肥鱼同框，点击场景，按主键盘的 **5**。小屋提示「盛好一碗热米饭」。回到「我的小本子」，应当多一条来自「本机小屋」的经历。再选「跟大肥鱼唠两句」，问「上次小屋做过什么？」

这中间有三件事分别发生在页面、桌宠主进程和桌角窗口。

1. **开门。** [串门面板](../windows/src/renderer/life.js)调用 `openLocalRoom()`。[桌宠预加载脚本](../windows/src/preload.js)发出 `pet:life-room`，[主进程](../windows/src/main.js)交给 [`LocalRoom.open()`](../windows/src/local-room.js)。它开一个隔离窗口，从 `cottage/` 读取页面、模型和构建出来的依赖。这里用的是 Electron 自己的 `pet-room` 协议，电脑上无需运行小屋的 HTTP 服务。
2. **回传动作。** [场景键盘处理](../cottage/js/main.js)在访客视角把 `Digit5` 和原始按键事件交给 [`feedRice(event)`](../cottage/js/sticker_hub.js)。页面先让小肥鱼吃饭并显示提示。只有从桌宠打开、场景已就绪、操作来自用户且没有长按重复时，才会调用 `window.petRoom.record('rice')`。[小屋预加载脚本](../windows/src/local-room-preload.js)还要确认用户激活状态，只放行 `rice` 和 `dance`，给这次动作分配随机事件 ID，再发出 `pet:room-action`。
3. **落笔。** `LocalRoom.accepts()` 检查窗口、主页面、地址和动作，连续两次接收至少间隔 350 毫秒。主进程调用 [`CompanionLife.rememberRoom()`](../windows/src/companion-life.js)，按事件 ID 的摘要去重，把对应文案和时间写进 `companion-life/owner-memory.json`。写入成功才发 `pet:life-reaction`。[桌角窗口](../windows/src/renderer/rig.js)先刷新小本子，再决定要不要冒泡。

如果小屋有提示、桌角却没说话，先翻小本子。专注、静音、全穿透、全屏暂停或睡眠都会让气泡暂时消失。如果没有记录，检查是不是从浏览器进了屋、按了小键盘，或在只操作小肥鱼的视角。**P** 可以切换视角。托盘里的「投喂大肥鱼」另走 `triggerFeedFromMenu()`，也不会产生这条串门记录。

### 她为什么答得出来

[`main.js`](../windows/src/main.js) 处理聊天时，先让 `rememberChat()` 从称呼、偏好、近况或约定的句式中提取短事实，再让 `recall()` 查最近匹配的记录。「上次小屋做过什么？」命中的是最近一条小屋经历。没命中时才交给 [`generateChatReply()`](../windows/src/chat-service.js) 按本地规则作答。

**记得一次，和最近感兴趣，是两种判断。** `addMemory()` 最多保留 180 条。相同事件重送不会再记一遍，下一次真实按键会得到新 ID。`memorySummary()` 只取十天内最近八次小屋动作，按先后和时间降低旧动作的权重。同类至少两次、加权分达到 0.85，才可能改变「这阵子我在想」。过几天兴趣淡了，旧记录仍可能查得到。

在「我的小本子」展开一条记录，可以「改成这样」或「忘掉这条」。改写会去掉原来的动作标记，让它退出兴趣计算。忘掉会删除这一页并保留去重用的摘要。对应的[核心测试](../windows/tests/core.cjs)使用临时目录，检查重新读取偏好和盛饭后的回忆。

### 同一间屋子的两个入口

<p align="center">
  <img src="companions.svg" width="672" alt="桌宠通过本机窗口打开小屋并接收动作。浏览器从本机 Node.js 服务加载同一场景。桌宠和希希复用共享 2D 源文件，夜游、鱼缸和岛屿按需取用资源。">
</p>

- **桌宠内置窗口**只读取允许的静态资源。`feedRice()` 把动作交给桌宠后直接返回，不再去增加网页服务的饭碗数。`readRoomFeed()` 在公开版返回空列表，网页留言也不会导入桌宠。
- **独立浏览器入口**由 [`server.mjs`](../cottage/server.mjs) 提供页面和本机接口。正常连到服务时，`feedRice()` 向 `/api/room/stats/rice` 提交一次计数，服务更新 `cottage/.local/room_stats.json`。页面没有桌宠的预加载脚本，无法通过这条路径写进桌角的小本子。

共用一份场景，让两种入口能看到相同的模型和动作。把写入权限留给各自的宿主，浏览器演示就不需要访问桌宠的应用数据。

## 希希怎样复盘

可以用一个虚构例子观察她怎样改主意。假设青团建议选二号碗，你原本想选一号。

1. 点「希希小本本」→「认识一个人」，保存「青团」。在人物卡点「记一笔」，写下原先的判断和实际选择，勾选采纳建议，选「等结果」，点「本人确认记录」。在「经历」里能看到这一页，此时还不影响信任。
2. 揭晓后，从原来那一页点「补上结果」。假设二号碗里是鸡腿，就选「真帮了我」，填入实际结果和缘由，再确认。**补原来那一页**会沿用事件 ID。另点一次「记一笔」会新建事件，文字相同也会分开算。
3. 当天晚上十点以后或第二天，返回首页再进小本本。看「夜里回想」，再点青团的人物卡。若这是唯一一次已复盘的帮助，态度会从「初见」变成「愿意听」。再加一个人，就可以在「认识的人」里点「这次听谁」对比两张卡。

### 从表单到人物卡

[`home.js`](../android/app/assets/rice320/home.js) 的 `startBook()` 发起查看，`form()` 提交本人确认的记录。[`RiceHome`](../android/app/src/RiceHome.java) 只向这个本地页面提供 `HomeNative.diary()` 接口，转交 [`BookStore.home()`](../android/app/src/BookStore.java)。它加载应用私有的 `SharedPreferences`，按手机本地时间先复盘，再应用这次编辑，最后由 [`Notebook.view()`](../android/app/src/Notebook.java) 算出人物卡、经历和每晚的记录数。

- **谁和哪一件事。** `Notebook.edit()` 给新认识的人和新事件分别分配 ID。同名的人不会合并。更正一条亲记要匹配原来的人和事件。给待揭晓的经历补结果时，保留最初记录日，按补上结果的日期安排复盘。
- **什么时候算。** `review()` 跳过「等结果」和已经标记过的经历。以前日期的记录可以补看，当天的从 22:00 起可标记。打开本子会检查，停在同一页等到整点不会自动刷新。由于先复盘再编辑，深夜刚写完一笔时，重新进本子最容易看到变化。
- **怎样影响下一次。** `view()` 按日期从头计算，分数限制在 −4 到 4。帮助加 2，跟错建议减 1，有证据的熟人故意误导减 3。对方赢了只改变再战态度，自己选的不牵连别人。纠正、删除或忘记后，下一次查看会按剩余经历重算。
- **影响到哪里。** 页面上的 `choose()` 只比较这次勾选的人。最高分并列，或所有人都为负分时，希希自己选。这不会调整桌宠对话，也不会把人物卡送去训练模型。

### 哪些入口没有启用

**私聊与小本本分别存放。** [`DmActivity.send()`](../android/app/src/DmActivity.java) 把「保存」交给 [`DmCore.phone()`](../android/app/src/DmCore.java)。[`DmPhone.open()`](../android/app/src/DmPhone.java) 使用 Android Keystore，[`DmStore`](../android/app/src/DmStore.java) 在应用的免备份目录逐条加密保存。小本本走自己的私有偏好存储，和私聊笔记没有自动互写。

`DmActivity.update()` 在公开版关闭传输，配对、附件、单轮委托和连续聊天按钮都停用。源码中的 `DmCore.memory()` 能从有结果的经历提取一条类别与结果摘要，当前「保存」操作不会发送它。[`CoreTest`](../android/test/CoreTest.java) 和 [`ContinuousTest`](../android/test/ContinuousTest.java) 使用合成输入检查存储、授权和连续会话逻辑。

**三碗白饭有一条保留的记账路径。** [`PetActivity`](../android/app/src/PetActivity.java) 把首页的「三碗白饭」转到试拍。[`RiceStudio`](../android/app/src/RiceStudio.java) 用合成音演示，创建 [`RiceLayer`](../android/app/src/RiceLayer.java) 时传入空通道。看完试拍不会给任何人加分。

如果要阅读正式回执的处理，可以从 `RiceLayer.send()` 跟到 `BookStore.receipt()`，再到 `Notebook.accept()`。这条路径要求指定来源、第五步已提交、各项请求标识相符，以及经过确认且非模拟的结果。相同提交 ID 和摘要只记一次，同一 ID 换摘要会被拒绝，换 ID 重交相同摘要也不重复写。`reflect()` 还会核对两次选碗和揭晓结果，按平台与账号摘要区分人。同一人重复给出的同一条避让建议只记一次。

`RiceLayer.Gate.pick()` 也要求有效正式通道，才会用以往记录在候选建议中选一个序号。试拍的空通道不满足这个条件。[公开清单](../android/app/AndroidManifest.xml)没有注册 [`PetService`](../android/app/src/PetService.java)，因此也不能依赖后台调用 `BookStore.idle()` 来复盘。

## 固定问答与取消

[示例 App](../extensions/dsh-go/app) 与 [DSH Go 插件](../extensions/dsh-go/plugin)是一对独立的通信样例。这里提供的是源码和电脑端测试。要在手机上看到以下按钮，还需自行准备示例 App 的打包环境、兼容的手机宿主与插件运行环境。

**先在电脑上验证能跑的部分。** 在根目录运行 `python -B extensions/test.py`。[`LinkTest.java`](../extensions/dsh-go/test/LinkTest.java) 启动 `Fish`，提供模拟的伸手回执。[`testlink.mjs`](../extensions/dsh-go/testlink.mjs) 依次检查绑定、伸手、空闲轮询。看到 `loopback bind, tap and poll OK` 就完成了这一段。下面按源码追踪完整交互，测试命令没有启动宿主界面。

### 从问海水到收到答复

1. **连接。** [`Main.check()`](../extensions/dsh-go/app/Main.java) 确认 WebGL2 和 27 个部件就绪后，[`Fish`](../extensions/dsh-go/app/Fish.java) 在手机本机回环地址打开临时端口。示例 App 能显示临时配对信息。[`wire.js`](../extensions/dsh-go/plugin/lib/wire.js) 需要从隔离测试目录读取配对文件，界面显示信息本身并未完成配置。不要把配对内容放进仓库。
2. **取题。** 在[插件聊天面板](../extensions/dsh-go/plugin/package.json)点「连接」。[`bind()`](../extensions/dsh-go/plugin/lib/index.js) 建立专用测试会话，有效两分钟，`poll()` 每半秒向示例 App 问一次有没有任务。保持示例在前台，点「问海水」。`Fish.command()` 生成本轮请求 ID，同时只允许一个待处理问题。
3. **回答。** `poll()` 按请求 ID 去重，只接受「今天海水是什么颜色？」。`submit()` 调用 `agent.followup()`，固定应答器 `fixed-echo` 返回「海水是蓝色的。」。插件核对会话和用户消息，再从 `session/event` 收取对应的回答，等 `whenIdle()` 后把结果携原请求 ID 交还。
4. **显示。** `Fish.dispatch()` 检查绑定、待处理请求和固定答案，`Main.event()` 显示「收到离线回复，海水是蓝色的。」。同一面板上的「填草稿」只把问题填进输入框，「伸手」只触发角色动作。它们都不会发起这次问答。

`exchange()` 用 HMAC 核对请求和回执，`Fish.handle()` 还会检查时间和随机数是否重复。这些检查用于识别篡改或重放，**不会加密消息内容**。示例只用固定测试文字。

### 慢问时按取消

「慢问」让应答器等待约六秒，便于在答复前点「取消」。`Fish.command()` 把待办改为 `stop`，界面先显示「已请求取消」。

- **还没提交。** 下次轮询直接把该 ID 记为已处理，回送 `cancelled`。
- **已经提交。** 插件标记本轮取消并调用 `agent.cancel()`。即使回答稍后才到，已有停止标记的请求也按取消处理。示例收到回执后显示「已取消」。
- **切到后台或断开。** `Main.onStop()` 暂停动作，把未完成请求标记为停止。「结束」会让 `end()` 停止轮询、取消当前工作并释放测试会话。连接已断时可能收不到取消回执，重新连接会重置待处理项。

## Screen440

[游戏桥](../extensions/empress-bridge/README.md)用 [BrainClient](../extensions/empress-bridge/src/brain-client.js) 发出画面问题。[答复校验器](../extensions/empress-bridge/src/screen440-reply-verifier.js)对正式答复中已解码的 `text` 计量。`吐槽：`、`选择：`、`首评：` 和两个 LF 都算入 1 至 512 个 UTF-8 字节。JSON 转义在解码前可能更长。恰好 512 字节还要满足行格式、码点数和选项限制，513 字节会触发 `TEXT_UTF8_BYTE_LIMIT`，不会截短重试。

结构合格或演练答复都不能授权点击或正式记录。[桥接入口](../extensions/empress-bridge/src/bridge.js)还要检查认证回执、当前轮批准、时限、画面与选项是否仍匹配，并防止同一回执重复执行。选择「观望」不会点击。

在仓库根目录运行 `node extensions/empress-bridge/scripts/standalone-verifier-selftest.js` 检查校验器，再运行 `node extensions/empress-bridge/scripts/self-test.js` 检查含本机回环的桥接流程。两者都包含 512 和 513 字节的合成边界样本。跨实现对照需要另备样本。

## 目标私聊

<p align="center">
  <img src="architecture.svg" width="624" alt="虚线为尚未接通的私聊目标，手机希希授权同机 DSH Go 经本机引擎请求 DeepSeek 在线推理。实线为独立示例的临时配对和固定问答。">
</p>

目标是把会话和记忆放在手机上的希希手里。电脑只负责收发，按需加密转交消息。希希获得用户授权后，把当轮请求交给同机 [DSH Go](https://github.com/ccch1mneyyy/dsh-Go) 的插件。本机引擎在手机上组织请求，**模型推理发生在 DeepSeek 云端**。终答沿原路回到希希，再送回电脑。

这样把授权、保留哪些经历、向模型提供哪些内容的决定留在手机上。要启用这条路径，还要能逐轮确认答复来自获准的插件、同机引擎和模型渠道。独立样例只做固定问答，另一次针对[官方 2.0.0](https://github.com/ccch1mneyyy/dsh-Go/releases/tag/v2.0.0) 的隔离验证使用模拟回答。希希主应用与官方宿主的真机私聊还没有验证通过。

## 断网或退出后还剩什么

首次安装工具、npm 依赖和 Electron 需要网络。准备好这些之后，三套应用可以分别体验，公开入口之间没有账号或私人记忆同步。

| 使用方式 | 关掉窗口、服务或网络之后 |
| --- | --- |
| 桌宠进屋 | 关掉屋子仍可向桌宠提问。退出桌宠后，本机设置和已写入的经历仍在，重开可以再读。 |
| 浏览器进屋 | 断外网不影响本机服务。停止服务后无法再通过它加载页面或提交统计，磁盘上的 `.local/` 仍在。浏览器里的进度另存，隐私窗口关闭后可能清除。 |
| 希希主应用 | 退出后，已保存的私聊笔记和小本本留在应用私有目录。下次打开小本本可补复盘。清除应用数据或卸载会失去这些本地记录。 |
| DSH Go 示例 | 示例 App 的临时绑定和待处理请求在进程内。示例退出后需要重新配对。宿主如何保留自己的测试会话取决于宿主。 |
| 目标私聊 | DeepSeek 在线推理需要外网。桌宠规则回答和示例固定应答都不能证明云端调用成功。 |

## 蓝窗怎样保持同一条时间线

[演示服务](../server/xixi457/index.mjs)向加入的窗口发放临时访问凭据。[时间线](../server/xixi457/timeline.mjs)把来自不同窗口的请求串行处理。相同请求重试时复用同一次处理，重复编号换内容会被拒绝。一次回答结束或失败之后，下一条提问才进入共享记录。重新连接时用最后的连续序号补齐消息，不会再次调用回答器。

[浏览器](../web-xixi)、[桌面蓝窗](../windows/src/xixi-cloud-client.mjs)与[安卓壳](../android-cloud)都显示同一个页面。它们只连接显式配置的本机服务。手机差量比较只返回待核对的摘要，不写入时间线。此处的演示没有接入上文的手机私聊或原有桌宠记忆。

## 逐条评论审核

[审核状态机](../server/xixi457/comments.mjs)分别提供导入、审核和出站接口。网页只操作单条审核记录。批准绑定当前目标、原文、回复和版本。改稿需要重审，[守护进程](../comments/outbound.mjs)只能领取已经批准并明确点选发送的一条记录。回执必须对应本次领取。演练回执、已发送、明确失败和待人工核对分别显示。

[网页演示](../comments/demo.mjs)独立监听本机演练端口，使用内存里的虚构记录。它没有平台会话，也不能在网页上切换为真实发送。

## 按功能找源码

| 想改什么 | 先看哪里 | 怎么核对 |
| --- | --- | --- |
| 两端的眨眼、物理和绘制 | [共享内核](../shared/live2d/core)与[部件清单](../shared/live2d/assets/parts/rig_manifest.json) | [浏览器预览](../README.md#从干净目录开始)，再跑桌宠渲染自测。Android 需要重新构建。 |
| 桌宠托盘、动作与记忆 | [菜单和进程通信](../windows/src/main.js)、[记录和回忆](../windows/src/companion-life.js) | `npm.cmd --prefix windows test`，再从桌宠打开小屋。 |
| 小屋灯光、按键、模型 | [场景](../cottage/js/main.js)、[互动](../cottage/js/sticker_hub.js)、[依赖准备](../cottage/prepare.mjs) | [独立启动](../README.md#海盐小屋)看画面，回传需要走桌宠入口。 |
| 手机人物卡与复盘 | [页面](../android/app/assets/rice320/home.js)、[存取](../android/app/src/BookStore.java)、[计算](../android/app/src/Notebook.java) | 用待揭晓、补结果和更正依次核对人物卡。`python android/test.py` 覆盖核心逻辑的一部分，界面另测。 |
| 游戏画面与答复 | [游戏桥](../extensions/empress-bridge)与 [Screen440](#screen440) | 先做独立校验，再做回环自测。 |
| 示例联动与手机状态 | [插件](../extensions/dsh-go/plugin/lib/index.js)、[手机状态](../extensions/phone-mind/src/PhoneMind.java)、[测试入口](../extensions/test.py) | `python -B extensions/test.py`。手机状态用替代同步接口，[测试](../extensions/phone-mind/test/TestMind.java)检查撤销、轮次和昼夜判断。 |

`shared/live2d` 是项目自制的分层动画，无需 Cubism。[Windows 绘制入口](../windows/src/renderer/rig.js)运行时直接读共享文件。Android 构建时把它们复制进 APK，由 [`Live2DRenderer`](../android/app/src/Live2DRenderer.java) 在本机 WebView 加载[角色页面](../android/app/assets/master124/entry.html)。[夜游](../extensions/night/build.py)也把内核与部件打包进单页。小屋独立使用 Three.js 和 GLB，[鱼缸](../extensions/aquarium/server.mjs)与[岛屿](../extensions/island/server.mjs)通过[静态资源映射](../cottage/static.mjs)复用它的构建产物。

[返回快速开始](../README.md#从干净目录开始) · [许可与参与](../README.md#许可与参与) · [安全指引](../SECURITY.md)
