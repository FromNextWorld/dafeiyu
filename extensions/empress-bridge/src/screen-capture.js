'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { FIXED_WIDTH, FIXED_HEIGHT, MAX_JPEG_BYTES, validateScreenImage } = require('./jpeg-contract');
const { classifyOcrLines, computeSceneFingerprint } = require('./ocr-classifier');

const CAPTURE_PS1 = path.join(__dirname, 'screen-capture-ocr.ps1');

/**
 * Capture target window (or --sample-image) purely in memory, run WinRT zh-Hans-CN OCR
 * on full-res frame, encode fixed 512x288 3-channel baseline JPEG (SOF0 <= 40,960B) in memory
 * with automatic quality step-down if needed, pipe directly to Node memory, encode standard
 * padded Base64, and assert the v1 JPEG SOF0 contract.
 */
function captureAndOcr(options = {}) {
  const {
    windowPattern = '盛世天下|Empress',
    sampleImage = '',
    jpegQuality = 72,
    maxBytes = MAX_JPEG_BYTES,
    fullScreenFallback = false,
    timeoutMs = 30000,
  } = options;

  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    CAPTURE_PS1,
    '-TargetWidth',
    String(FIXED_WIDTH),
    '-TargetHeight',
    String(FIXED_HEIGHT),
    '-JpegQuality',
    String(jpegQuality),
    '-MaxBytes',
    String(Math.min(MAX_JPEG_BYTES, maxBytes)),
  ];

  if (sampleImage) {
    args.push('-SampleImage', path.resolve(sampleImage));
  }
  if (fullScreenFallback) {
    args.push('-FullScreenFallback');
  }

  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: {
        ...process.env,
        EMPRESS_WINDOW_PATTERN: windowPattern,
      },
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const rawOut = Buffer.concat(stdoutChunks);
      const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();

      if (timedOut) {
        return reject(new Error(`screen-capture-ocr.ps1 timed out after ${timeoutMs}ms`));
      }

      let parsed = null;
      let jpegBuf = null;
      const magicIdx = rawOut.indexOf(Buffer.from('EMPR', 'ascii'));
      if (magicIdx !== -1 && magicIdx + 12 <= rawOut.length) {
        const metaLen = rawOut.readUInt32BE(magicIdx + 4);
        const jpegLen = rawOut.readUInt32BE(magicIdx + 8);
        const metaStart = magicIdx + 12;
        const metaEnd = metaStart + metaLen;
        const jpegEnd = metaEnd + jpegLen;
        if (metaLen > 0 && jpegEnd <= rawOut.length) {
          const metaStr = rawOut.subarray(metaStart, metaEnd).toString('utf8');
          try {
            parsed = JSON.parse(metaStr);
            jpegBuf = rawOut.subarray(metaEnd, jpegEnd);
          } catch (_) {
            parsed = null;
          }
        }
      }

      if (code !== 0) {
        if (parsed && parsed.ok === false) {
          const e = new Error(parsed.message || parsed.error || 'Window capture failed');
          e.code = parsed.error || 'CAPTURE_FAILED';
          return reject(e);
        }
        return reject(
          new Error(`screen-capture-ocr.ps1 failed (code=${code}): ${stderrText || 'unknown error'}`)
        );
      }

      if (!parsed || !parsed.ok || !jpegBuf || jpegBuf.length < 4) {
        return reject(
          new Error(`Invalid framed capture output (bytes=${rawOut.length}, stderr=${stderrText})`)
        );
      }

      try {
        const strictImage = {
          mediaType: parsed.imageMeta.mediaType,
          width: parsed.imageMeta.width,
          height: parsed.imageMeta.height,
          data: jpegBuf.toString('base64'),
        };

        const jpegCheck = validateScreenImage(strictImage);
        const classified = classifyOcrLines(
          (parsed.ocr && parsed.ocr.lines) || [],
          parsed.sourceRect
        );
        const fingerprint = computeSceneFingerprint({
          classified,
          visualHash: parsed.visualHash,
        });

        resolve({
          capturedAt: parsed.capturedAt,
          elapsedMs: parsed.elapsedMs,
          sourceMode: parsed.sourceMode,
          windowTitle: parsed.windowTitle,
          windowHandle: parsed.windowHandle,
          sourceRect: parsed.sourceRect,
          visualHash: parsed.visualHash,
          fingerprint,
          ocrLanguage: parsed.ocr ? parsed.ocr.language : 'zh-Hans-CN',
          classified,
          image: strictImage,
          jpegCheck,
          jpegQuality: parsed.imageMeta ? parsed.imageMeta.quality : jpegQuality,
          jpegCompressionAttempts: parsed.imageMeta ? parsed.imageMeta.attempts : 1,
        });
      } catch (verifyErr) {
        reject(verifyErr);
      }
    });
  });
}

module.exports = {
  captureAndOcr,
};
