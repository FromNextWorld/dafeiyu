# v0.2.0

本次版本号标记仓库整体发布。Windows 桌宠、小屋及各独立扩展保留自己的包版本。原有离线桌宠和小屋的启动命令不变。

## 本次新增

1. [游戏桥索引](docs/architecture.md#screen440)解释三行答复的长度限制和离线自测。
2. [静音实况](windows/BlueFish/README.md)提供独立显示窗口、漫画气泡、双眼平衡与本机传话。
3. [希希蓝窗](server/xixi457/README.md)让多个页面共用一条本机时间线，支持按序补齐、撤销和临时差量核对。
4. [创作练习](creative/README.md)提供四类异步任务、受限游戏模板和可注入的图片接口。
5. [逐条审核](comments/README.md)展示人工批准、点选模拟发送与防重复。

## 升级

- 从原版升级时，先退出正在使用的应用。将新版放入独立目录，保留原目录与用户设置。无需迁移聊天记录，也无需导入设备文件。
- 按[入门说明](README.md#从干净目录开始)为新目录准备原有依赖。静音实况和独立蓝窗复用 Windows 的 Electron 依赖。新增服务端使用 Node.js 内置模块，配字另需 Python 3 和 Pillow 10.1 以上。
- 默认不开启服务。使用蓝窗与审核演练时分别在独立终端指定不同的回环端口。仅使用虚构输入。蓝窗缓存静态页面，更新后可关闭该源的所有旧窗口，再重新打开。回退时停止演示服务并使用原目录。
- 不要把本机演示暴露到公网。桌面显示、浏览器策略和安卓构建需要各自的运行环境。合成用例不能证明设备部署或线上服务可用。

## 离线验证

在根目录运行下列命令。Windows 管道用例需要本机 PowerShell。除临时回环端口外，测试不需要网络。

```powershell
node extensions/empress-bridge/scripts/standalone-verifier-selftest.js
node extensions/empress-bridge/scripts/self-test.js
node --test windows/tests/*.cjs server/xixi457/test.mjs creative/test.mjs comments/test.mjs
python -B creative/test_caption.py
```
