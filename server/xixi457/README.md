# 用两扇窗口验证一条时间线

需要 Node.js 22.12 或更高版本。下面的 PowerShell 命令在仓库根目录运行。仅在可信的单用户电脑上使用虚构短句。任何能访问此回环端口的本机程序都可申请演示凭据。这里没有远程登录或邮件投递。

```powershell
$env:EXAMPLE_ORIGIN = 'http://127.0.0.1:4141'
$env:SITE_ORIGIN = $env:EXAMPLE_ORIGIN
$env:XIXI_CLOUD_ORIGIN = $env:EXAMPLE_ORIGIN
node server/xixi457/index.mjs --demo
```

1. 在两个窗口打开终端显示的 `/xixi/` 地址，分别点「加入」。无需安装客户端。
2. 交替发送两句虚构台词。每条提问后都有模拟回复或失败提示。对比两个窗口的序号。断线后页面会按最后一个序号补齐。
3. 在一边点「离开」撤销该窗口的凭据。另一边仍可使用。按 Ctrl+C 关闭服务并清空全部记录。

## 默认配置与限制

`EXAMPLE_ORIGIN` 的默认值为 `https://example.invalid`。`SITE_ORIGIN` 和 `XIXI_CLOUD_ORIGIN` 默认继承它。仅在显式传入 `--demo` 且二者为同一回环源时启动。`OWNER_EMAIL` 示例值为 `owner@example.com`，不参与鉴权。仅使用进程内的合成回答器。注入的模型实现必须明确声明模型名、结束原因和模拟标志。备用模型需要单独传入，答复会标注是否使用备用。

页面仅缓存白名单中的静态文件。消息和凭据只在内存存放。每次启动最多 500 个请求、64 个活动窗口，刷新前可先点「离开」。每个请求最长 500 个 UTF-16 代码单元。`phone_delta_reconcile_457.mjs` 只比较传入的合成数组，按角色与文本摘要去重。缺少手机输入时返回未知状态，相同文本多次出现需要人工区分。

## 其他入口

- 已安装 Windows 桌宠依赖时，在另一终端设好相同的三个变量，运行 `npm.cmd --prefix windows run blue`。蓝窗采用系统标题栏，可移动、最小化和关闭。屏幕布局变化后，窗口会移回可见区域。
- [安卓壳](../../android-cloud)使用系统 WebView。预先备好兼容的 Gradle、Android Gradle 插件 8.7.3 和 SDK 35 后，可在该目录运行 `gradle --offline :app:compileDebugJavaWithJavac` 检查编译。构建时未提供 `XIXI_CLOUD_ORIGIN` 会显示离线说明。回环地址指向设备本身，需单独准备同设备测试服务或经授权的端口转发。
- `node --test server/xixi457/test.mjs` 使用临时回环端口与合成消息。服务端测试不会启动桌面应用或访问设备。
