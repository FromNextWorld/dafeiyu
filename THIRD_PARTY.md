# 第三方来源与使用条件

[MIT](LICENSE) 覆盖 FromNextWorld 的源码和文字文档。[美术许可](ASSETS.md)列出素材边界。依赖、工具和上游素材沿用各自的许可。

## 运行时和工具

| 内容 | 获取与使用 |
| --- | --- |
| [Electron](https://github.com/electron/electron/blob/main/LICENSE) | 桌面开发依赖，MIT。由 npm 获取运行时。打包应用时保留发行版的 LICENSE、LICENSES.chromium.html 及相关第三方声明。 |
| [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) | MIT。构建时从锁定的 npm 包打包到本机，复制该版本的 LICENSE。 |
| [Meshoptimizer 1.1](https://github.com/zeux/meshoptimizer/tree/v1.1) | MIT。使用 Three.js 附带的 Meshopt 解码模块及其内嵌 WebAssembly。构建保留模块头和[上游许可](licenses/meshoptimizer.txt)。 |
| [esbuild](https://github.com/evanw/esbuild) | MIT。只在构建阶段打包浏览器代码。下表列出锁文件所有平台的可选包。 |
| [Node.js](https://github.com/nodejs/node/blob/main/LICENSE)、[Python](https://docs.python.org/3/license.html) | 本地安装。各自附带的组件以对应版本的许可文件为准。 |
| [OpenJDK 17](https://openjdk.org/legal/gplv2+ce.html)、[Android SDK](https://developer.android.com/studio/terms) | 本地安装工具链。OpenJDK 采用 GPLv2 + Classpath Exception，Android 平台与 Build-Tools 由 SDK Manager 按上游协议获取。仓库不分发这些二进制工具、系统 WebView 或系统字体。 |
| [DSH Go](https://github.com/ccch1mneyyy/dsh-Go) | 可选外部宿主，按上游条款获取。此处仅提供自编插件、协议示例和独立测试，不附带宿主或服务账号。 |

## 角色、声音与界面

- 角色以项目原画与四视图为参考。三维角色基础网格使用 Meshy，之后由本项目加工和绑定。按照 [Meshy 的免费方案许可说明](https://help.meshy.ai/en/articles/15696428-what-is-included-on-the-free-plan)，免费方案输出为 CC BY 4.0，需署名 Meshy。这里保留该署名和许可，不主张独占基础网格。项目制作的纹理、表情和动作见[素材说明](ASSETS.md)。骨骼名称用于兼容动画映射，未附带动作商店的原始动作包。
- Live2D 是对分层角色效果的描述。这里使用自研渲染器，没有 Cubism SDK、编辑器或官方示例模型。字体和表情符号由运行环境提供。
- 试拍使用本机生成的测试音，环境音和节奏由代码合成。不包含第三方歌曲、克隆音色、语音服务 SDK 或模型权重。出现的平台名称仅用于标明已有接口的适配对象。

## 可选的本机配字

[配字脚本](creative/stamp_caption.py)需要使用者自行安装 Pillow 10.1 或更新版本，依赖沿用其上游许可。示例只画几何图形。使用自选字体前请确认使用范围。

## npm 依赖清单

版本来自 [Windows 锁文件](windows/package-lock.json)及[小屋锁文件](cottage/package-lock.json)。包名链接到对应版本。分发构建物时也请保留实际打入的第三方版权声明和许可文件。

| 使用位置 | 上游包 | 版本 | 上游声明 |
| --- | --- | --- | --- |
| windows | [@electron-internal/extract-zip](https://www.npmjs.com/package/@electron-internal/extract-zip/v/1.0.11) | 1.0.11 | MIT |
| windows | [@electron/get](https://www.npmjs.com/package/@electron/get/v/5.1.0) | 5.1.0 | MIT |
| windows | [@types/node](https://www.npmjs.com/package/@types/node/v/24.19.5) | 24.19.5 | MIT |
| windows | [debug](https://www.npmjs.com/package/debug/v/4.4.3) | 4.4.3 | MIT |
| windows | [electron](https://www.npmjs.com/package/electron/v/43.4.1) | 43.4.1 | MIT |
| windows | [env-paths](https://www.npmjs.com/package/env-paths/v/3.0.0) | 3.0.0 | MIT |
| windows | [graceful-fs](https://www.npmjs.com/package/graceful-fs/v/4.2.12) | 4.2.12 | BlueOak-1.0.0 |
| windows | [ms](https://www.npmjs.com/package/ms/v/2.1.3) | 2.1.3 | MIT |
| windows | [progress](https://www.npmjs.com/package/progress/v/2.0.3) | 2.0.3 | MIT |
| windows | [semver](https://www.npmjs.com/package/semver/v/7.8.6) | 7.8.6 | ISC |
| windows | [sumchecker](https://www.npmjs.com/package/sumchecker/v/3.0.1) | 3.0.1 | Apache-2.0 |
| windows | [undici](https://www.npmjs.com/package/undici/v/7.30.5) | 7.30.5 | MIT |
| windows | [undici-types](https://www.npmjs.com/package/undici-types/v/7.24.6) | 7.24.6 | MIT |
| cottage | [@esbuild/aix-ppc64](https://www.npmjs.com/package/@esbuild/aix-ppc64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/android-arm](https://www.npmjs.com/package/@esbuild/android-arm/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/android-arm64](https://www.npmjs.com/package/@esbuild/android-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/android-x64](https://www.npmjs.com/package/@esbuild/android-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/darwin-arm64](https://www.npmjs.com/package/@esbuild/darwin-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/darwin-x64](https://www.npmjs.com/package/@esbuild/darwin-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/freebsd-arm64](https://www.npmjs.com/package/@esbuild/freebsd-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/freebsd-x64](https://www.npmjs.com/package/@esbuild/freebsd-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-arm](https://www.npmjs.com/package/@esbuild/linux-arm/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-arm64](https://www.npmjs.com/package/@esbuild/linux-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-ia32](https://www.npmjs.com/package/@esbuild/linux-ia32/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-loong64](https://www.npmjs.com/package/@esbuild/linux-loong64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-mips64el](https://www.npmjs.com/package/@esbuild/linux-mips64el/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-ppc64](https://www.npmjs.com/package/@esbuild/linux-ppc64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-riscv64](https://www.npmjs.com/package/@esbuild/linux-riscv64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-s390x](https://www.npmjs.com/package/@esbuild/linux-s390x/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/linux-x64](https://www.npmjs.com/package/@esbuild/linux-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/netbsd-arm64](https://www.npmjs.com/package/@esbuild/netbsd-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/netbsd-x64](https://www.npmjs.com/package/@esbuild/netbsd-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/openbsd-arm64](https://www.npmjs.com/package/@esbuild/openbsd-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/openbsd-x64](https://www.npmjs.com/package/@esbuild/openbsd-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/openharmony-arm64](https://www.npmjs.com/package/@esbuild/openharmony-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/sunos-x64](https://www.npmjs.com/package/@esbuild/sunos-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/win32-arm64](https://www.npmjs.com/package/@esbuild/win32-arm64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/win32-ia32](https://www.npmjs.com/package/@esbuild/win32-ia32/v/0.28.2) | 0.28.2 | MIT |
| cottage | [@esbuild/win32-x64](https://www.npmjs.com/package/@esbuild/win32-x64/v/0.28.2) | 0.28.2 | MIT |
| cottage | [esbuild](https://www.npmjs.com/package/esbuild/v/0.28.2) | 0.28.2 | MIT |
| cottage | [three](https://www.npmjs.com/package/three/v/0.187.0) | 0.187.0 | MIT |
