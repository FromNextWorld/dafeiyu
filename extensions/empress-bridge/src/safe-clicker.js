'use strict';

const path = require('path');
const { execFile } = require('child_process');

const CLICKER_PS1 = path.join(__dirname, 'safe-clicker.ps1');

/**
 * Safe mouse clicker:
 * - Default dryRun=true: NEVER moves cursor or sends click; returns planned click record.
 * - Live click (dryRun=false): invokes safe-clicker.ps1 with (0,0) top-left failsafe (exit code 42).
 */
function performSafeClick({ targetChoice, dryRun = true, failsafeMargin = 12 }) {
  if (!targetChoice || !targetChoice.clickPoint) {
    return Promise.resolve({
      ok: true,
      mode: dryRun ? 'dry-run' : 'live-click',
      clicked: false,
      aborted: false,
      reason: 'NO_TARGET_CHOICE',
      target: null,
    });
  }

  const { x, y } = targetChoice.clickPoint;
  if (dryRun) {
    return Promise.resolve({
      ok: true,
      mode: 'dry-run',
      clicked: false,
      aborted: false,
      choiceIndex: targetChoice.choiceIndex,
      choiceText: targetChoice.text,
      target: { x, y },
      bbox: targetChoice.bbox,
      note: 'Dry-run enabled: cursor not moved, click simulated only.',
    });
  }

  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        CLICKER_PS1,
        '-X',
        String(Math.round(x)),
        '-Y',
        String(Math.round(y)),
        '-FailsafeMargin',
        String(failsafeMargin),
      ],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
      (err, stdout, stderr) => {
        const trimmed = (stdout || '').trim();
        let parsed = null;
        if (trimmed) {
          try {
            parsed = JSON.parse(trimmed.split(/\r?\n/).pop());
          } catch (_) {
            parsed = null;
          }
        }

        if (err && err.code === 42) {
          const failsafeErr = new Error(
            `Safety abort: cursor near top-left (0,0) failsafe corner (${JSON.stringify(parsed)})`
          );
          failsafeErr.code = 'ABORT_FAILSAFE_TOPLEFT';
          failsafeErr.details = parsed;
          return reject(failsafeErr);
        }

        if (err) {
          return reject(
            new Error(`safe-clicker.ps1 failed (code=${err.code}): ${(stderr || err.message).trim()}`)
          );
        }

        resolve({
          ok: true,
          mode: 'live-click',
          clicked: Boolean(parsed && parsed.clicked),
          aborted: false,
          choiceIndex: targetChoice.choiceIndex,
          choiceText: targetChoice.text,
          target: { x: Math.round(x), y: Math.round(y) },
          bbox: targetChoice.bbox,
        });
      }
    );
  });
}

module.exports = {
  performSafeClick,
};
