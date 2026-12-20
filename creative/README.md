# 四类创作练习

按[蓝窗说明](../server/xixi457/README.md)启动本机演示。在页面加入后点开「创作练习」。按钮只提交固定示例。演示不会把对话当作创作指令，不需要云端账号。

| 类型 | 本机生成的结果 | 查看方式 |
| --- | --- | --- |
| image | 白底蓝色圆形 PNG | 页面预览 |
| meme | 同一张底图上方加 Hello | 页面预览 |
| video | 24 帧、每秒 12 帧的无声弹跳球 | 保存 Y4M 短片，用兼容播放器查看 |
| game | 本地画布游戏「捡星星」 | 点星星，或聚焦画布按空格，集齐五颗后重玩 |

## 领取和结算

页面向 `/api/xixi/v1/creative/jobs` 提交 `tool`、`requestId`、`brief`，表情另加 `caption`。服务返回 202 和任务编号。只有发起窗口能查询该任务与结果。离开时清理该窗口的任务。静态游戏模板本身公开，不含任务内容。

[队列](../server/xixi457/creative.mjs)最多容纳 32 项。`pullOnce` 从队列独占领取一个任务，拿到当次票据才能结算。重复请求沿用原编号，内容冲突会被拒绝。运行超时、额度不足、无效结果都进入失败状态，不会自动重发或用示例图冒充成功。演示使用单进程内存队列，重启不恢复。

## 扩展和验证

- 本机配字使用 Python 3 与 Pillow 10.1 以上。可通过 `CAPTION_PYTHON` 指定解释器。非 ASCII 标题需要另行设置有相应字形且许可合适的 `CAPTION_FONT`。底图与结果经标准流传递。
- 演示固定使用 `createProvider()`。要测试图片接口，在独立代码中调用 `createProvider(env, transport)`，传入自己的环境和传输实现。`IMAGE_PROVIDER` 可选 `fake`、`openai`、`vertex`。后两者要求 `IMAGE_MODEL`、`IMAGE_ORIGIN` 和 `IMAGE_CREDENTIAL_FILE`，Vertex 还要求 `VERTEX_PROJECT`、`VERTEX_LOCATION`。实际读取凭据和发送请求由外部传输层负责。仓内只含请求和响应适配、注入式测试，没有随包账号、画作、字体或联网传输实现。
- 游戏只允许与[本地模板](templates/offline-canvas-game-template.html)完全一致的内容。框架仅启用脚本，响应策略对脚本和样式做摘要校验，禁止联网、表单和外部嵌入。请勿把用户输入拼入模板。
- 从根目录运行 `node --test creative/test.mjs` 和 `python -B creative/test_caption.py`。测试会生成临时内存样本，模拟画布操作，检查本机 HTTP 响应头和任务状态。
