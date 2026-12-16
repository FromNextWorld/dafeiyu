# 大肥鱼 · 桌宠、希希与海盐小屋

大肥鱼是一只住在屏幕里的小鲸鱼。她可以趴在桌边陪你、在手机里翻小本本，也可以带你逛逛她的海盐小屋。

<p align="center">
  <img src="docs/architecture.svg" width="672" alt="大肥鱼架构图。Windows 桌宠直接读取共享的 2D 内核和部件，Android 希希将它们打包进 APK。桌宠能直接打开本地 3D 小屋并接收互动事件，浏览器通过本机 Node.js 服务访问小屋。">
</p>

桌宠和希希共用角色代码与美术，无需登录，各自保存聊天和记忆。桌宠可以直接打开小屋的本地页面，接收盛饭和跳舞事件。

[快速开始](#从干净目录开始) · [Windows 桌宠](#windows-桌宠) · [Android 希希](#android-希希) · [3D 小屋](#海盐小屋) · [扩展](#其他玩法和开发样例)

<table>
<tr>
<td width="29%" align="center"><img src="docs/desktop.png" alt="Windows 透明窗口里的手绘桌宠"></td>
<td width="71%"><img src="docs/cottage.png" alt="海盐小屋实景，成年和 Q 版大肥鱼同框"></td>
</tr>
<tr><td align="center">Windows 桌宠</td><td align="center">海盐小屋 · 轻量画质</td></tr>
</table>

两张图分别取自 Electron 离线自测和浏览器 WebGL2 实际画面。[原画](art/original.png)与[四视图](art/reference.png)也在仓库中。

| 想做什么 | 从这里开始 |
| --- | --- |
| 先看看 2D 角色 | [共享渲染器](shared/live2d)，一条命令即可在浏览器里预览 |
| 让她住在桌面上 | [Windows](windows)，透明窗口、托盘、陪伴、作息和本地对话 |
| 看手机上的希希 | [Android](android)，首页、小本本、私聊、动作预览和合成音试拍 |
| 逛房间或改模型 | [海盐小屋](cottage)，前端、Node 服务、房间和两个角色的两档 GLB |
| 体验其他玩法 | [扩展](extensions)，鱼缸、岛屿、夜游、同席及联动试验 |

演示无需账号、密钥、聊天记录或模型服务。安装工具、下载 npm 依赖和 Electron 需要网络，安装完成后可以离线体验。网页演示仅监听本机。请使用新的浏览器配置或隐私窗口，不要导入个人资料。

## 从干净目录开始

准备 Git、Python 3.11 或更新版本。桌宠和小屋还需要 Node.js 22.12 以上的受支持版本与 npm。图形界面需要 WebGL2。以下命令在 PowerShell 中运行，每一节都从仓库根目录开始。

```powershell
git clone https://github.com/FromNextWorld/dafeiyu.git
cd dafeiyu
```

模型与贴图直接随 Git 下载，无需 Git LFS。只想看看手绘角色，可以先运行下面的命令，再打开 [2D 预览](http://127.0.0.1:42604/)。按 Ctrl+C 结束预览。

```powershell
python -m http.server 42604 --bind 127.0.0.1 --directory shared/live2d
```

这里的 Live2D 指项目自制的分层动画。27 张透明部件、绑定清单、物理与 WebGL2 绘制代码由两端共享，无需安装 Cubism。

## 海盐小屋

```powershell
cd cottage
npm ci
npm run build
npm start
```

打开[小屋](http://127.0.0.1:42601/)拖动视角。默认使用轻量模型，桌面显卡可试[高清版](http://127.0.0.1:42601/?hd=1)。[纯画面模式](http://127.0.0.1:42601/?clean=1&notags=1)适合看角色和光照。用 Ctrl+C 关掉服务，构建出的 `cottage/vendor/` 可以继续供桌宠与扩展使用。

- [场景入口](cottage/js/main.js)负责绘制，[后端](cottage/server.mjs)处理本地留言、贴纸与统计。保存目录是各演示自己的 `.local/`。浏览器也会保留本地进度。
- [高清角色](cottage/assets/char)和[轻量模型](cottage/assets/mobile)均可直接编辑。轻量版使用 Meshopt 压缩。画面空白时请确认执行过构建，浏览器启用了硬件加速，并通过 HTTP 打开。
- [示例配置](.env.example)列出可选端口。服务只读取进程环境变量，默认值可直接使用。请勿将演示服务暴露在公网。

## Windows 桌宠

```powershell
cd windows
npm ci
npm test
npm run check:renderer
npm start
```

首次运行时 Electron 可能需要下载运行时。自测会创建独立临时配置，检查 27 个部件、WebGL2 和本地对话后退出。正式打开后，从托盘菜单进入聊天和陪伴功能，退出也在托盘中。若要打开屋子，先完成上一节的 `npm run build`，无需保持小屋服务运行。

对话使用[内置规则](windows/src/chat-service.js)。设置与陪伴记录保存在当前用户应用数据区的 `DafeiyuOpenOffline` 下。跟随窗口和全屏自动隐藏默认关闭。[可选适配器](windows/extensions)未接入启动流程。

## Android 希希

安装 JDK 17 和 Android SDK，使用 SDK Manager 安装 Android 14 平台（API 34）以及 Build-Tools 34.0.0。将 `JAVA_HOME` 和 `ANDROID_HOME` 指向对应安装目录。非标准安装可另外设置 `ANDROID_PLATFORM_JAR` 及 `ANDROID_BUILD_TOOLS`。构建直接调用 aapt2、javac、D8 与 zipalign。

```powershell
python android/test.py
python android/build.py
```

输出为 `android/build/dafeiyu-unsigned.apk`。包名是 `org.fromnextworld.dafeiyu.offline`，最低 Android 8。若要自行试用，请按 [Android 官方签名指南](https://developer.android.com/studio/publish/app-signing)用自己的本地测试证书签名，再手动安装到干净的测试环境，启动「希希」。构建脚本不接触设备，不生成或保存签名密钥。

- 从首页进入私聊、小本本、预览动作，或在设置中看本地作息和合成音试拍。新安装没有历史数据。私聊仅供本机查看和记录，未接通外部助手。试拍用合成音，不含真人声音。
- [应用源码](android/app/src)保留了版本 189 的笔记、复盘、作息、试拍、私聊与通信逻辑。[公开版清单](android/app/AndroidManifest.xml)只注册三个界面，无网络权限、后台服务或内容提供器。需要系统服务、外部平台或配对的路径在此版本不可用。
- `test.py` 在临时目录运行合成输入的 JVM 用例。构建和这些用例均不代表真机验收。

## 其他玩法和开发样例

先构建小屋，再按需单独运行下列服务。它们共用三维渲染依赖。服务运行期间请保持终端打开。

| 体验 | 在仓库根目录运行 | 打开 |
| --- | --- | --- |
| 人机共处鱼缸 | `node extensions/aquarium/server.mjs` | [鱼缸](http://127.0.0.1:42602/) · [同席舞台](http://127.0.0.1:42602/rice-stage) · [投票](http://127.0.0.1:42602/rice-vote) |
| 大肥鱼岛 | `node extensions/island/server.mjs` | [岛屿](http://127.0.0.1:42603/) |
| 夜游山城 | `python extensions/night/build.py` | 双击生成的 `extensions/night/night.html` |
| 三碗白饭 | `python -B extensions/dinner/demo.py` | 在终端看两次选择、揭晓和收尾的模拟结果 |

运行 `python -B extensions/test.py` 可在临时目录验证 DSH Go 联动协议、手机状态与同席流程，需 JDK 17 和 Node.js。[DSH Go](extensions/dsh-go) 提供插件和 Android 接入样例，测试只用临时配对和固定回声。[手机状态模块](extensions/phone-mind)独立演示周期、取消与恢复，测试使用替代的同步接口。这些样例不会安装插件、连接手机或访问真实模型。

## 许可与参与

[自有代码采用 MIT](LICENSE)。[原创素材采用 CC BY 4.0](ASSETS.md)，署名 FromNextWorld，角色模型另保留 Meshy 署名。使用前请查看[依赖与上游条款](THIRD_PARTY.md)。贡献代码或报告问题前，请阅读[贡献指南](CONTRIBUTING.md)和[安全指引](SECURITY.md)。
