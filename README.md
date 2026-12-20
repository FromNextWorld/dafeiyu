# 大肥鱼 · 桌宠、希希与海盐小屋

从桌角打开海盐小屋，给小肥鱼盛一碗饭。关掉屋子，再问桌宠「上次小屋做过什么？」她会翻出刚才那一页，回答「我记得，你在海盐小屋给我打了一碗热饭。」

<table>
<tr>
<td width="29%" align="center"><img src="docs/desktop.png" alt="Windows 透明桌面窗口里的蓝发小鲸鱼大肥鱼"></td>
<td width="71%" align="center"><img src="docs/cottage.png" alt="海盐小屋的落地窗前，成年版大肥鱼和小肥鱼站在一起，窗外能看到灯塔"></td>
</tr>
<tr><td align="center">Windows 桌宠</td><td align="center">海盐小屋 · 轻量画质</td></tr>
</table>

两张实拍分别来自 Electron 桌宠和浏览器里的 3D 小屋。**要让桌宠记住这碗饭，请从桌宠进屋。** 浏览器单独打开的小屋只更新自己的统计。

仓库带了三套应用源码、[原画](art/original.png)、[四视图](art/reference.png)、2D 部件、3D 模型和贴图。上面的对话用本机规则就能完成，无需账号或模型密钥。手机上的[希希](#android-希希)有自己的小本本，要另外构建和签名。

日常运行中，希希住在独立安卓手机上（悬浮桌宠无障碍点按与刷视频、小本本夜间复盘、USB 连接电脑导演玩《三碗白饭》、运营自媒体并尝试自制小游戏），访客可在 3D 海盐小屋留言互动和下五子棋。为保证克隆即用的安全性，本仓库默认清单只开启离线界面与本机回环服务；安卓无障碍、USB 有线会话、电脑导演与小屋互动源码均保留在仓库中供查阅。

[开始体验](#从干净目录开始) · [看总图](#全局架构) · [跟读代码](docs/architecture.md) · [Windows](#windows-桌宠) · [3D 小屋](#海盐小屋) · [Android](#android-希希) · [DSH Go](#dsh-go) · [扩展](#其他玩法和开发样例) · [许可](#许可与参与)

[v0.2.0 升级与离线测试](CHANGELOG.md) · [游戏桥](extensions/empress-bridge) · [静音实况](windows/BlueFish) · [蓝窗](server/xixi457) · [创作](creative) · [评论审核](comments)

## 从干净目录开始

准备 Git。要体验开头那碗饭，在 Windows 上安装带 npm 的 Node.js 22.12 或更高的受支持版本，确认显卡支持 WebGL2。打开 PowerShell，复制下面这一段。

```powershell
git clone https://github.com/FromNextWorld/dafeiyu.git
cd dafeiyu
npm.cmd --prefix cottage ci
npm.cmd --prefix cottage run build
npm.cmd --prefix windows ci
npm.cmd --prefix windows start
```

首次下载依赖和 Electron 需要联网，模型随 Git 下载，无需 Git LFS。小屋构建完成时会打印 `Three.js and Meshopt are ready for local use.`。最后一行启动桌宠，等桌角出现上图的手绘角色和托盘图标。

### 桌宠与小屋

1. 右击托盘里的大肥鱼，选「串门 · 小屋 / 小本子」→「打开本机小屋」。不用另开服务器。
2. 等窗边的两个角色都出现，点一下房间让它获得焦点，按主键盘的 **5**。看到「盛好一碗热米饭」后关掉小屋。
3. 从托盘选「跟大肥鱼唠两句」，输入 **上次小屋做过什么？** 也可以回「串门」的「我的小本子」查看、改写或忘掉这条记录。

**只想先看她动起来？** 有 Git 和 Python 3.11 或更高版本就能试。执行上面前两行克隆并进入仓库，跳过 npm，直接运行下面的命令。打开 [2D 预览](http://127.0.0.1:42604/)，支持 WebGL2 的浏览器会显示手绘角色。按 Ctrl+C 停止预览。

```powershell
python -m http.server 42604 --bind 127.0.0.1 --directory shared/live2d
```

## 全局架构

### 希希运行与协作架构（日常部署 vs 开源默认边界）

<p align="center">
  <img src="docs/xixi-runtime.svg" width="880" alt="希希的手机、电脑协作与海盐小屋运行架构。实线为已验证链路，虚线为待验证链路。">
</p>

| 模块 | 已验证能力 | 开源仓库边界与安全开关 | 核心源码 |
| --- | --- | --- | --- |
| **Android 希希 · 悬浮桌宠与小本本** | 独立手机内以悬浮桌宠结合无障碍感知找图标/刷视频、本地作息触发、“希希小本本”夜间复盘，独立于 DSH Go 运行 | 默认[公开清单](android/app/AndroidManifest.xml)仅启用三个离线页面，无障碍与后台服务源码保留于仓库，不自动申请敏感权限 | [无障碍配置](android/app/res/xml/pet_accessibility.xml) · [PetService](android/app/src/PetService.java) · [LauncherTargets](android/app/src/LauncherTargets.java) · [BiliPlayer](android/app/src/BiliPlayer.java) · [Notebook](android/app/src/Notebook.java) |
| **《三碗白饭》· USB 有线协作与电脑导演** | 实测通过 USB 将手机局面传给电脑导演，由电脑 DSH 调用 DeepSeek 选碗、写台词并用 CosyVoice 合成语音传回手机 | 仅通过本机受限有线通道通信，需本机自行启动导演与语音依赖；不向仓库提交密钥或真机会话 | [OneCable](android/app/src/OneCable.java) · [UsbSession](android/app/src/UsbSession.java) · [RiceLayer](android/app/src/RiceLayer.java) · [电脑导演目录](extensions/dinner) |
| **3D 海盐小屋 · 留言墙与电视街机** | Three.js / WebGL 2 渲染小屋，支持访客留言墙、鱼邮筒投信、状态窗及电视机双人五子棋/空气曲棍球 | 开源版默认仅监听 `127.0.0.1`，留言与计数写入 `cottage/.local/`；站方公开留言回复不自动同步自媒体后台 | [小屋主逻辑](cottage/js/main.js) · [明信片与墙面](cottage/js/postcard_wall.js) · [电视街机](cottage/js/tv_arcade.js) |
| **DSH Go 手机推理与小屋收发信（待联调）** | 独立示例 App 与本机 DSH Go 插件的回环固定问答已通，手机状态样例单独测试轮次/撤销 | 手机主应用直调云端推理、以及手机与海盐小屋双向收发信（含站端邮箱校验逻辑）仍在联调中 | [手机状态样例](extensions/phone-mind) · [DSH Go 样例](extensions/dsh-go) · [邮筒逻辑](extensions/dinner/mailbox13.py) |
| **自制 2D 渲染内核与 Windows 桌宠** | 自制 27 部件动画与口型/眼动内核（无需 Cubism）；Windows 桌宠内置小屋窗体并双向同步盛饭/跳舞回忆 | 默认用本地规则作答，不依赖账号或模型密钥；共享 2D 部件由桌宠与安卓端共用 | [shared/live2d](shared/live2d) · [Windows 桌宠](windows) |

> 希希日常运行的自媒体公开账号以及她独立生成的网页小游戏不随本离线代码仓打包发布。

### 本仓库本地应用与目标私聊拆解

<p align="center">
  <img src="docs/overview.svg" width="624" alt="大肥鱼全局架构。Windows 桌宠读取共享 2D 文件，打开 3D 海盐小屋并接收动作。Android 希希把 2D 文件打进 APK，在手机分别保存小本本和私聊笔记。两个独立样例分别演示 DSH Go 插件固定问答和手机状态变化。尚未接通的私聊目标中，电脑只收发，手机希希持有会话和记忆，授权后经同机 DSH Go 插件和引擎请求 DeepSeek 在线推理，终答回到希希。">
</p>

桌宠和希希共用 [`shared/live2d`](shared/live2d) 里的手绘部件与自制动画内核，无需 Cubism。两边各自保存经历。小屋用 Three.js 单独绘制。

[DSH Go 插件样例](extensions/dsh-go)有自己的示例 App，专门演示一问一答。[手机状态样例](extensions/phone-mind)用来研究一轮操作怎样撤销或恢复。二者都不随希希安装。

**想追一次操作？** [一碗饭怎样回到桌面](docs/architecture.md#一碗饭怎样回到桌面) · [希希怎样复盘](docs/architecture.md#希希怎样复盘) · [固定问答与取消](docs/architecture.md#固定问答与取消) · [断网或退出后还剩什么](docs/architecture.md#断网或退出后还剩什么) · [按功能找源码](docs/architecture.md#按功能找源码)

下列命令都从仓库根目录运行。网页服务只监听本机，另开终端就能同时跑不同演示。建议使用新的浏览器配置或隐私窗口，体验时填虚构内容。

## Windows 桌宠

[静音实况窗口](windows/BlueFish/README.md)复用共享角色，支持六种漫画气泡、重点标色和转头时的双眼平衡。它从专用命令启动，和普通桌宠分开。可以先用虚构台词测试。

只养桌宠可以跳过小屋构建。已经跑过快速开始的读者，下次只需最后一行。

```powershell
npm.cmd --prefix windows ci
npm.cmd --prefix windows test
npm.cmd --prefix windows run check:renderer
npm.cmd --prefix windows start
```

- `test` 检查[本地对话和记忆](windows/tests/core.cjs)。`check:renderer` 用独立配置检查 WebGL2、27 张部件和本地回答，成功时会打印 `"ok":true` 并自动退出。
- 正常启动后，可以试着说「我喜欢蓝色小鲸鱼」，再问「我喜欢什么？」[桌宠](windows)会按句式记下偏好。跟随窗口和全屏自动隐藏默认关闭，从托盘菜单退出应用。
- 设置和小本子放在当前用户应用数据区的 `DafeiyuOpenOffline` 下。[可选适配器](windows/extensions)没有接入启动流程。

## 海盐小屋

只想逛一逛，可以单独启动[浏览器版](cottage)。如果已经为桌宠构建过小屋，只需最后一行。macOS 和 Linux 终端把 `npm.cmd` 换成 `npm`。

```powershell
npm.cmd --prefix cottage ci
npm.cmd --prefix cottage run build
npm.cmd --prefix cottage start
```

打开[小屋](http://127.0.0.1:42601/)，拖动视角，用 WASD 走动、**5** 盛饭、**7** 看跳舞。按 Ctrl+C 关闭服务，生成的 `cottage/vendor/` 仍可供桌宠和扩展使用。

- 默认加载 [Meshopt 压缩的轻量模型](cottage/assets/mobile)。[纯画面模式](http://127.0.0.1:42601/?clean=1&notags=1)适合看灯光和角色。[高清模型](cottage/assets/char)也在仓库里，[高清模式](http://127.0.0.1:42601/?hd=1)曾出现 WebGL 上下文丢失，建议先用默认画质。画面空白时，检查构建输出、浏览器硬件加速和访问地址，避免直接双击 HTML。
- [本地服务](cottage/server.mjs)把留言、贴纸与统计写到 `cottage/.local/`，部分进度保存在浏览器中。[端口示例](.env.example)供需要换端口时参考，服务读取进程环境变量。请勿把演示服务暴露到公网。

## Android 希希

[希希主应用](android)打开后可以点「希希小本本」→「认识一个人」，用虚构称呼记一件小事。还不知道结果就选「等结果」，之后到「经历」补上。当天晚上十点后或次日重新打开小本本，到「夜里回想」看她怎么想。详见[影响下一次选择的规则](docs/architecture.md#希希怎样复盘)。

首页「私聊」里的「保存」只会在这部手机留下笔记。首页还能预览动作，从设置查看本地作息或做合成音试拍。试拍用合成音，不含真人录音。

准备 Python 3.11 以上版本、JDK 17 和 Android SDK。用 SDK Manager 安装 Android 14 平台（API 34）和 Build-Tools 34.0.0，设置 `JAVA_HOME`、`ANDROID_HOME`。目录布局不同时可另设 `ANDROID_PLATFORM_JAR` 和 `ANDROID_BUILD_TOOLS`。

```powershell
python android/test.py
python android/build.py
```

第一行只需 Python 和 JDK，会打印 `CoreTest` 和 `ContinuousTest` 的通过数。第二行调用 aapt2、javac、D8 和 zipalign，输出 `android/build/dafeiyu-unsigned.apk`。包名为 `org.fromnextworld.dafeiyu.offline`，最低 Android 8。按 [Android 签名指南](https://developer.android.com/studio/publish/app-signing)用自己的本地测试证书签名，再手动安装到干净的测试环境。构建脚本不生成证书，不操作设备。

[公开清单](android/app/AndroidManifest.xml)只注册三个界面，没有网络权限、后台服务或内容提供器。[源码里保留的通信和后台逻辑](docs/architecture.md#哪些入口没有启用)需要另外接入。

## DSH Go

[DSH Go](https://github.com/ccch1mneyyy/dsh-Go) 是另一款手机应用，可以承载插件和本机引擎。[仓库里的联动样例](extensions/dsh-go)用一条固定问题展示插件怎样接单、回传和取消。

### 仓库里的样例做了什么

[示例 App](extensions/dsh-go/app)点「问海水」，[插件](extensions/dsh-go/plugin)轮询取到「今天海水是什么颜色？」，由固定应答器返回「海水是蓝色的。」点「慢问」再点「取消」，可以沿代码看它如何拦住迟到的回答。[跟读一次问答](docs/architecture.md#固定问答与取消)

只有电脑也能检查通信的第一段。准备 Python、JDK 17（设置 `JAVA_HOME`）和 Node.js，运行下面的命令。

```powershell
python -B extensions/test.py
```

看到 `loopback bind, tap and poll OK`，表示临时绑定、模拟伸手和空闲轮询通过。这条命令不会安装 App 或插件，也没有跑完整问答。

### 真机进展

[目标私聊](docs/architecture.md#目标私聊)让电脑只收发消息，按需加密转交，手机希希保管会话和记忆。用户授权后，同机 DSH Go 的插件通过本机引擎请求 **DeepSeek 在线推理**，终答先回希希，再送回电脑。

[官方 DSH Go 2.0.0](https://github.com/ccch1mneyyy/dsh-Go/releases/tag/v2.0.0) 另一次隔离测试只拿到了模拟回答。希希主应用与官方宿主的真机对话尚未接通。

## 其他玩法和开发样例

### 希希蓝窗与单时间线

[本机演示](server/xixi457/README.md)让两个浏览器窗口、独立桌面蓝窗和安卓壳共用按序号排列的虚构对话。默认无监听、无模型调用。`node --test server/xixi457/test.mjs` 可在断外网时验证串行处理、重连补齐与撤销。

### 创作练习

加入蓝窗后，展开「创作练习」，选择图片、表情、短片或游戏。[创作桥](creative/README.md)按需拉取任务，默认在本机生成简单几何示例。配字需准备 Python 与 Pillow。游戏放在受限制的独立框架中。

### 逐条审核评论

[评论练习](comments/README.md)提供四个虚构样本。可编辑、拒绝、逐条批准并点选模拟发送。网页入口只能演练，回执不会来自真实平台。运行 `node --test comments/test.mjs` 检查审批与防重复。

### 玩法入口

鱼缸和岛屿需要先构建小屋，启动各自的服务后保持终端打开。夜游和三碗白饭可单独运行。

| 体验 | 在仓库根目录运行 | 打开 |
| --- | --- | --- |
| 人机共处鱼缸 | `node extensions/aquarium/server.mjs` | [鱼缸](http://127.0.0.1:42602/) · [同席舞台](http://127.0.0.1:42602/rice-stage) · [投票](http://127.0.0.1:42602/rice-vote) |
| 大肥鱼岛 | `node extensions/island/server.mjs` | [岛屿](http://127.0.0.1:42603/) |
| 夜游山城 | `python extensions/night/build.py` | 双击生成的 `extensions/night/night.html` |
| 三碗白饭 | `python -B extensions/dinner/demo.py` | 在终端看两次选择、揭晓和收尾的模拟结果 |

上面的扩展测试也会运行[手机状态样例](extensions/phone-mind)和[三碗白饭](extensions/dinner)。手机状态样例独立于希希主应用和 DSH Go 示例 App，保留了恢复逻辑。测试用替代的同步接口检查轮次、撤销和昼夜判断。

### Windows 游戏桥与 Screen440

[Empress Bridge](extensions/empress-bridge) 把游戏画面识别、答复校验和桌宠气泡串在一起。正式答复的 `text` 解码后最多 **512 个 UTF-8 字节**，包含三行前缀与两个换行。超限整条拒绝。[架构说明](docs/architecture.md#screen440)列出了执行前的检查。

从仓库根目录运行下面两项自测。它们只用 Node.js 内置模块、合成样本和本机回环，不读取游戏窗口，也不会点击。`once` 和 `watch` 即使带 `--dry-run` 仍可能采集窗口。

```powershell
node extensions/empress-bridge/scripts/standalone-verifier-selftest.js
node extensions/empress-bridge/scripts/self-test.js
```

## 许可与参与

[自有代码采用 MIT](LICENSE)。[原创素材采用 CC BY 4.0](ASSETS.md)，署名 FromNextWorld，角色模型另保留 Meshy 署名。使用前请查看[依赖与上游条款](THIRD_PARTY.md)。贡献代码或报告问题前，请阅读[贡献指南](CONTRIBUTING.md)和[安全指引](SECURITY.md)。
