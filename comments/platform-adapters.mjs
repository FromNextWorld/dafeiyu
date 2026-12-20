import { platforms } from '../server/xixi457/comments.mjs';

// Test doubles only. A real implementation would have to deduplicate across restarts.
export function exampleAdapters(onDelivery) {
  const delivered = new Set();
  return Object.fromEntries(platforms.map(platform => [platform, async task => {
    if (task.platform !== platform || delivered.has(task.idempotencyKey)) return 'needs_manual_verify';
    delivered.add(task.idempotencyKey);
    await onDelivery(task);
    return 'sent';
  }]));
}
