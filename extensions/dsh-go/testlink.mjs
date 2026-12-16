import { exchange,hex } from './plugin/lib/wire.js'
import assert from 'node:assert/strict'
const id=hex(8)
assert.equal(await exchange('bind',id),'ok')
assert.equal(await exchange('tap',id),'ok')
assert.equal(await exchange('poll',id),'idle')
console.log('JVM fixture / loopback bind, tap and poll OK')
