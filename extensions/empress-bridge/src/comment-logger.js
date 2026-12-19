'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_LOG_PATH = path.join(__dirname, '..', 'logs', 'session-comments.md');

function formatLocalTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Append a pure-text Markdown commentary record to logs/session-comments.md.
 * Zero images or binary blobs are ever written to disk.
 */
function appendSessionComment({
  logPath = DEFAULT_LOG_PATH,
  timestamp = new Date(),
  windowTitle = '',
  fingerprint = '',
  subtitleText = '',
  choices = [],
  brainResult,
  clickResult,
  jpegSummary,
}) {
  const dir = path.dirname(logPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (!fs.existsSync(logPath)) {
    const header = [
      '# 《盛世天下 女帝篇》希希看屏吐槽与首评备选记录',
      '',
      '> 本日志严格仅记录纯文字（时间戳、剧情字幕、识别选项、希希实时吐槽、选择结果、置顶首评金句），0 图片落盘。',
      '',
    ].join('\n');
    fs.writeFileSync(logPath, header, 'utf8');
  }

  const ts = formatLocalTimestamp(timestamp instanceof Date ? timestamp : new Date(timestamp));
  const choiceLines =
    choices && choices.length > 0
      ? choices
          .map(
            (c) =>
              `  - ${c.choiceIndex}. ${c.text}（坐标 \`(${c.clickPoint.x}, ${c.clickPoint.y})\`, 框 \`${c.bbox.x},${c.bbox.y},${c.bbox.width}x${c.bbox.height}\`）`
          )
          .join('\n')
      : '  - （当前画面未检测到选项按钮）';

  const pickedChoice =
    brainResult && brainResult.choiceIndex != null
      ? choices.find((c) => c.choiceIndex === brainResult.choiceIndex)
      : null;

  const clickActionDesc = clickResult
    ? clickResult.mode === 'dry-run'
      ? clickResult.target
        ? `dry-run 模拟命中 (${clickResult.target.x}, ${clickResult.target.y})，未移动鼠标`
        : 'dry-run（无点击目标）'
      : clickResult.clicked
      ? `live-click 已点击 (${clickResult.target.x}, ${clickResult.target.y})`
      : `live-click 未执行（${clickResult.reason || '无目标'}）`
    : '未触发点击';

  const metaBits = [
    `模式: \`${brainResult ? brainResult.mode : 'unknown'}\``,
    `指纹: \`${fingerprint || '-'}\``,
  ];
  if (jpegSummary) {
    metaBits.push(
      `内存压图: \`${jpegSummary.width}x${jpegSummary.height}\` / \`${jpegSummary.byteLength}B\` / \`${jpegSummary.sofMarker}\``
    );
  }

  const entry = [
    `## [${ts}] ${windowTitle || '盛世天下'}`,
    `- **元信息**：${metaBits.join(' | ')}`,
    `- **剧情字幕**：${subtitleText || '（无字幕）'}`,
    '- **识别选项**：',
    choiceLines,
    `- **希希实时吐槽**：${brainResult ? brainResult.liveComment : '（无）'}`,
    `- **选择结果**：${brainResult ? brainResult.choiceTag : '【观望】'}${
      pickedChoice ? ` ${pickedChoice.text}` : ''
    } — ${clickActionDesc}`,
    `- **置顶首评金句**：${brainResult ? brainResult.firstCommentDraft : '（无）'}`,
    '',
  ].join('\n');

  fs.appendFileSync(logPath, entry, 'utf8');
  return { logPath, entry };
}

module.exports = {
  DEFAULT_LOG_PATH,
  appendSessionComment,
};
