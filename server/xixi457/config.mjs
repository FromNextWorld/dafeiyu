export const disabled = 'https://example.invalid';

export function localOrigin(value) {
  if (value === disabled) return value;
  if (typeof value !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value) ||
      new URL(value).origin !== value) throw Error('Use an explicit loopback origin and port');
  return value;
}

export function config(env = {}) {
  const example = localOrigin(env.EXAMPLE_ORIGIN || disabled);
  return Object.freeze({
    site: localOrigin(env.SITE_ORIGIN || example),
    cloud: localOrigin(env.XIXI_CLOUD_ORIGIN || example),
    owner: env.OWNER_EMAIL || 'owner@example.com'
  });
}
