# 静音实况窗口

已有 Windows 桌宠依赖时，从仓库根目录打开 PowerShell。每次新建本机通道，记下第二行显示的临时编号。窗口在主屏右下角显示，鼠标穿透，不主动聚焦。用启动终端的 Ctrl+C 退出。

```powershell
$env:BLUEFISH_CHANNEL = [guid]::NewGuid().ToString('N')
$env:BLUEFISH_CHANNEL
npm.cmd --prefix windows run stream
```

另开一个终端，在根目录设置同一个编号。先试一句，再试带表情、重点、朝向和视线的台词。

```powershell
$env:BLUEFISH_CHANNEL = Read-Host '输入刚才的临时编号'
.\windows\BlueFish\Say.ps1 '小鱼出发了'
.\windows\BlueFish\Say.ps1 '快看，**星星**落进了海里' -Mood SURPRISED -State watch -Badge '看海' -GazeX -0.6 -Facing -1 -ScalePreset stream
```

`compact` 为 408 × 576，`stream` 为 512 × 728，两者均静音。每句最多 160 个码点，封装后最多 2048 个 UTF-8 字节。语气可选 HAPPY、CALM、CURIOUS、SLEEPY、SURPRISED 或 DISLIKE。`-Highlight` 接受最多六个词，`-DurationMs` 接受 1500 至 20000 毫秒。

设置编号后，[游戏桥](../../extensions/empress-bridge)的气泡出口会把单行台词送到该管道。传输失败时直接报错，不切换到其他输出。窗口本身不会启动游戏桥。仅在可信本机环境使用，编号只用来区分窗口。结束后在各终端执行 `Remove-Item Env:BLUEFISH_CHANNEL`。

运行 `node --test windows/tests/*.cjs` 检查台词、模拟绘制、双眼投影和本机通信。管道用例仅在 Windows 上执行。视觉效果需单独打开窗口确认。
