// Inject an in-process implementation for tests. No provider SDK or network default.
export const synthetic = {
  model: 'fixture-v1',
  async run() {
    return { model: 'fixture-v1', finish: 'stop', text: '模拟回复 · 小鱼看见了海星。', simulated: true };
  }
};

export function createResponder(primary = synthetic, backup, timeoutMs = 4000) {
  if (backup && backup.model === primary.model) throw Error('Duplicate model');
  async function invoke(profile, input, fallback) {
    const abort = new AbortController();
    let timer;
    try {
      const result = await Promise.race([
        profile.run({ ...input, signal: abort.signal }),
        new Promise((_, reject) => {
          timer = setTimeout(() => { abort.abort(); reject(Error('timeout')); }, timeoutMs);
        })
      ]);
      if (!profile.model || result.model !== profile.model ||
          !['stop', 'STOP'].includes(result.finish) || typeof result.text !== 'string' ||
          !result.text.trim() || result.text.length > 2048 || typeof result.simulated !== 'boolean') {
        throw Error('Invalid completion');
      }
      return { text: result.text, model: result.model, simulated: result.simulated, fallback };
    } finally {
      clearTimeout(timer);
    }
  }
  return async input => {
    try {
      return await invoke(primary, input, false);
    } catch (error) {
      if (!backup) throw error;
      return invoke(backup, input, true);
    }
  };
}
