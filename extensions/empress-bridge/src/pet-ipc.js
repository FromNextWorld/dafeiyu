'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

const BUBBLE_PS1 = path.join(__dirname, 'bubble-overlay.ps1');
const DEFAULT_FISH_CTL_PATH = path.resolve(__dirname, '..', '..', 'BlueFish', 'FishCtl.exe');
const BLUEFISH_MAX_CHARS = 72;
const BLUEFISH_MAX_UTF8_BYTES = 512;

/**
 * Clean newlines/control characters and guarantee a single-line 1..72 char utterance
 * compliant with BlueFish FishCtl.exe stdin UTF-8 protocol.
 */
function formatBlueFishLine(
  text,
  { choiceTag = '', fallbackText = '', maxChars = BLUEFISH_MAX_CHARS } = {}
) {
  const normalize = (value) =>
    String(value || '')
      .replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ')
      .replace(/:/g, '：')
      .replace(/;/g, '；')
      .replace(/\[/g, '【')
      .replace(/\]/g, '】')
      .replace(/\s+/g, ' ')
      .trim();

  const cleanedTag = normalize(choiceTag);
  const cleanedText = normalize(text);

  let combined = cleanedText;
  if (cleanedTag) {
    if (!cleanedText) {
      combined = cleanedTag;
    } else if (!cleanedText.startsWith(cleanedTag)) {
      combined = `${cleanedTag}${cleanedText}`;
    }
  }
  if (!combined) {
    combined = normalize(fallbackText) || '…';
  }

  const limit = Math.max(1, Math.min(BLUEFISH_MAX_CHARS, Number(maxChars) || BLUEFISH_MAX_CHARS));
  let chars = Array.from(combined);
  if (chars.length > limit) {
    combined = limit === 1 ? chars[0] : chars.slice(0, limit - 1).join('') + '…';
  }

  while (Buffer.byteLength(combined, 'utf8') > BLUEFISH_MAX_UTF8_BYTES) {
    chars = Array.from(combined);
    if (chars.length <= 1) break;
    combined = chars.slice(0, chars.length - 2).join('') + '…';
  }

  return combined || '…';
}

function resolveFishCtlPath(fishCtlPath) {
  if (typeof fishCtlPath === 'string' && fishCtlPath.trim()) {
    return fishCtlPath.trim();
  }
  if (process.env.XIXI_FISH_CTL_PATH && process.env.XIXI_FISH_CTL_PATH.trim()) {
    return process.env.XIXI_FISH_CTL_PATH.trim();
  }
  return DEFAULT_FISH_CTL_PATH;
}

/**
 * Probe `FishCtl.exe status` and verify exitCode === 0 with stdout starting with `ok`.
 */
function checkBlueFishStatus(fishCtlPath, timeoutMs = 3000) {
  const ctlPath = resolveFishCtlPath(fishCtlPath);
  if (!ctlPath || !fs.existsSync(ctlPath)) {
    return Promise.resolve({
      running: false,
      ok: false,
      exitCode: null,
      stdout: '',
      stderr: '',
      info: null,
      reason: 'FISH_CTL_NOT_FOUND',
      fishCtlPath: ctlPath,
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    let child;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    try {
      child = spawn(ctlPath, ['status'], {
        cwd: path.dirname(ctlPath),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      return finish({
        running: false,
        ok: false,
        exitCode: null,
        stdout: '',
        stderr: err.message,
        info: null,
        reason: 'FISH_CTL_SPAWN_ERROR',
        fishCtlPath: ctlPath,
      });
    }

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch (_) {}
      finish({
        running: false,
        ok: false,
        exitCode: 4,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        info: null,
        reason: 'FISH_CTL_STATUS_TIMEOUT',
        fishCtlPath: ctlPath,
      });
    }, timeoutMs);

    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.on('error', (err) => {
      finish({
        running: false,
        ok: false,
        exitCode: null,
        stdout: stdout.trim(),
        stderr: err.message,
        info: null,
        reason: 'FISH_CTL_SPAWN_ERROR',
        fishCtlPath: ctlPath,
      });
    });
    child.on('close', (code) => {
      const outTrim = stdout.trim();
      const errTrim = stderr.trim();
      const isOk = code === 0 && /^ok(?:\s|$)/i.test(outTrim);
      let info = null;
      if (isOk) {
        const jsonPart = outTrim.replace(/^ok\s*/i, '').trim();
        if (jsonPart.startsWith('{')) {
          try {
            info = JSON.parse(jsonPart);
          } catch (_) {}
        }
      }
      finish({
        running: isOk,
        ok: isOk,
        exitCode: code,
        stdout: outTrim,
        stderr: errTrim,
        info,
        reason: isOk
          ? 'OK'
          : code === 3
            ? 'BLUEFISH_NOT_RUNNING'
            : 'FISH_CTL_STATUS_NOT_OK',
        fishCtlPath: ctlPath,
      });
    });
  });
}

/**
 * Send a single UTF-8 line (1..72 chars) to BlueFish via `FishCtl.exe stdin`
 * after confirming `FishCtl.exe status` returns `ok`.
 */
async function sendToBlueFishStdin(
  text,
  {
    fishCtlPath,
    choiceTag = '',
    fallbackText = '',
    timeoutMs = 5000,
    skipStatusCheck = false,
  } = {}
) {
  const ctlPath = resolveFishCtlPath(fishCtlPath);
  const status = skipStatusCheck
    ? { running: true, ok: true, exitCode: 0, reason: 'SKIPPED', fishCtlPath: ctlPath }
    : await checkBlueFishStatus(ctlPath);

  if (!status.running) {
    return {
      sent: false,
      running: false,
      ok: false,
      exitCode: status.exitCode,
      stdout: status.stdout,
      stderr: status.stderr,
      reason: status.reason,
      status,
      fishCtlPath: ctlPath,
    };
  }

  const line = formatBlueFishLine(text, { choiceTag, fallbackText });
  const utf8Bytes = Buffer.from(line, 'utf8');

  return new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    let child;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    try {
      child = spawn(ctlPath, ['stdin'], {
        cwd: path.dirname(ctlPath),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      return finish({
        sent: false,
        running: false,
        ok: false,
        exitCode: null,
        text: line,
        charCount: Array.from(line).length,
        utf8Bytes: utf8Bytes.length,
        stdout: '',
        stderr: err.message,
        reason: 'FISH_CTL_SPAWN_ERROR',
        status,
        fishCtlPath: ctlPath,
      });
    }

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch (_) {}
      finish({
        sent: false,
        running: true,
        ok: false,
        exitCode: 4,
        text: line,
        charCount: Array.from(line).length,
        utf8Bytes: utf8Bytes.length,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        reason: 'FISH_CTL_STDIN_TIMEOUT',
        status,
        fishCtlPath: ctlPath,
      });
    }, timeoutMs);

    child.stdin.on('error', () => {});
    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.on('error', (err) => {
      finish({
        sent: false,
        running: false,
        ok: false,
        exitCode: null,
        text: line,
        charCount: Array.from(line).length,
        utf8Bytes: utf8Bytes.length,
        stdout: stdout.trim(),
        stderr: err.message,
        reason: 'FISH_CTL_SPAWN_ERROR',
        status,
        fishCtlPath: ctlPath,
      });
    });
    child.on('close', (code) => {
      const outTrim = stdout.trim();
      const errTrim = stderr.trim();
      if (code === 0) {
        return finish({
          sent: true,
          running: true,
          ok: true,
          exitCode: 0,
          text: line,
          charCount: Array.from(line).length,
          utf8Bytes: utf8Bytes.length,
          stdout: outTrim,
          stderr: errTrim,
          reason: 'OK',
          status,
          fishCtlPath: ctlPath,
        });
      }
      finish({
        sent: false,
        running: code !== 3,
        ok: false,
        exitCode: code,
        text: line,
        charCount: Array.from(line).length,
        utf8Bytes: utf8Bytes.length,
        stdout: outTrim,
        stderr: errTrim,
        reason:
          code === 3
            ? 'BLUEFISH_NOT_RUNNING'
            : code === 2
              ? 'BLUEFISH_INPUT_REJECTED'
              : 'FISH_CTL_STDIN_FAILED',
        status,
        fishCtlPath: ctlPath,
      });
    });

    child.stdin.end(utf8Bytes);
  });
}

/**
 * Forward commentary event to an external Live2D desktop pet HTTP IPC endpoint if configured
 * via XIXI_PET_IPC_URL (fallback only when BlueFish is not running).
 */
function forwardToDesktopPet(event, petUrl, timeoutMs = 2000) {
  return new Promise((resolve) => {
    if (!petUrl) {
      return resolve({ forwarded: false, reason: 'XIXI_PET_IPC_URL_NOT_SET' });
    }
    try {
      const u = new URL(petUrl);
      const transport = u.protocol === 'https:' ? https : http;
      const body = JSON.stringify(event);
      const req = transport.request(
        {
          protocol: u.protocol,
          hostname: u.hostname,
          port: u.port || (u.protocol === 'https:' ? 443 : 80),
          path: `${u.pathname}${u.search}`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': Buffer.byteLength(body, 'utf8'),
          },
        },
        (res) => {
          res.resume();
          resolve({ forwarded: res.statusCode >= 200 && res.statusCode < 300, statusCode: res.statusCode });
        }
      );
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve({ forwarded: false, reason: 'PET_IPC_TIMEOUT' });
      });
      req.on('error', (err) => {
        resolve({ forwarded: false, reason: err.message });
      });
      req.write(body);
      req.end();
    } catch (err) {
      resolve({ forwarded: false, reason: err.message });
    }
  });
}

/**
 * Primary bubble output: send UTF-8 single-line text (1..72 chars) to BlueFish via
 * `FishCtl.exe stdin` after confirming `FishCtl.exe status` returns `ok`.
 * Only when BlueFish is not running, fall back to the legacy WPF `bubble-overlay.ps1`
 * and optional `XIXI_PET_IPC_URL` HTTP hook.
 */
async function showCommentaryBubble({
  liveComment,
  choiceTag = '',
  choiceIndex = null,
  choiceText = '',
  firstCommentDraft = '',
  title = '希希实时吐槽',
  durationMs = 4500,
  waitForClose = false,
  petIpcUrl = process.env.XIXI_PET_IPC_URL || '',
  fishCtlPath = process.env.XIXI_FISH_CTL_PATH || DEFAULT_FISH_CTL_PATH,
}) {
  // Explicit local stream mode fails closed. Do not invoke other transports on error.
  if (process.env.BLUEFISH_CHANNEL) {
    const { say } = require('../../../windows/BlueFish/channel.cjs');
    const text = formatBlueFishLine(liveComment, { choiceTag, fallbackText: title });
    await say(process.env.BLUEFISH_CHANNEL, { text, durationMs, scalePreset: 'stream' });
    return { ok: true, mode: 'bluefish-stream', transport: 'pipe', text };
  }
  const ipcEvent = {
    type: 'xixi_bubble',
    timestamp: new Date().toISOString(),
    title,
    liveComment,
    choiceIndex,
    choiceTag,
    choiceText,
    firstCommentDraft,
    durationMs,
  };

  // Primary: 27-part BlueFish desktop pet via FishCtl.exe status + stdin
  const fishResult = await sendToBlueFishStdin(liveComment, {
    fishCtlPath,
    choiceTag,
    fallbackText: title,
  });

  if (fishResult.sent) {
    return {
      ok: true,
      mode: 'bluefish-fishctl',
      transport: 'bluefish-fishctl',
      exitCode: fishResult.exitCode,
      text: fishResult.text,
      charCount: fishResult.charCount,
      utf8Bytes: fishResult.utf8Bytes,
      stdout: fishResult.stdout,
      fishCtlPath: fishResult.fishCtlPath,
      blueFishStatus: fishResult.status,
      petForward: { forwarded: false, reason: 'BLUEFISH_PRIMARY_ACTIVE' },
      event: ipcEvent,
    };
  }

  if (fishResult.running) {
    throw new Error(
      `BlueFish FishCtl.exe stdin failed (exitCode=${fishResult.exitCode}, reason=${fishResult.reason}): ${fishResult.stderr || fishResult.stdout}`
    );
  }

  // Fallback (ONLY when BlueFish is not running): HTTP IPC hook + WPF bubble-overlay.ps1
  const petResult = await forwardToDesktopPet(ipcEvent, petIpcUrl);

  const args = [
    '-NoProfile',
    '-STA',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    BUBBLE_PS1,
    '-TitleBase64',
    Buffer.from(title, 'utf8').toString('base64'),
    '-TextBase64',
    Buffer.from(liveComment || '', 'utf8').toString('base64'),
    '-ChoiceTagBase64',
    Buffer.from(choiceTag || '', 'utf8').toString('base64'),
    '-DurationMs',
    String(durationMs),
  ];

  if (!waitForClose) {
    const child = spawn('powershell.exe', args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    return {
      ok: true,
      mode: 'detached',
      transport: 'bubble-overlay-fallback',
      fallbackReason: fishResult.reason,
      blueFishStatus: fishResult.status,
      pid: child.pid,
      petForward: petResult,
      event: ipcEvent,
    };
  }

  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`bubble-overlay.ps1 exited with code ${code}: ${stderr.trim()}`));
      }
      resolve({
        ok: true,
        mode: 'awaited',
        transport: 'bubble-overlay-fallback',
        fallbackReason: fishResult.reason,
        blueFishStatus: fishResult.status,
        exitCode: code,
        petForward: petResult,
        event: ipcEvent,
      });
    });
  });
}

module.exports = {
  DEFAULT_FISH_CTL_PATH,
  BLUEFISH_MAX_CHARS,
  BLUEFISH_MAX_UTF8_BYTES,
  formatBlueFishLine,
  resolveFishCtlPath,
  checkBlueFishStatus,
  sendToBlueFishStdin,
  showCommentaryBubble,
  forwardToDesktopPet,
};
