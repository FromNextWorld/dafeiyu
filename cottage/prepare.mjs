import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { mkdir, copyFile } from 'node:fs/promises'
import path from 'node:path'
const here = path.dirname(fileURLToPath(import.meta.url))
const src = path.join(here, 'node_modules/three')
const out = path.join(here, 'vendor')
const libs = 'addons/libs/meshopt_decoder.module.js'
await mkdir(path.dirname(path.join(out,'three',libs)),{recursive:true})
await build({entryPoints:[path.join(here,'runtime.js')], bundle:true, format:'iife',
  legalComments:'inline', charset:'utf8', outfile:path.join(out,'three-bundle.js')})
await copyFile(path.join(src,'examples/jsm/libs/meshopt_decoder.module.js'), path.join(out,'three',libs))
await copyFile(path.join(src,'LICENSE'), path.join(out,'three-LICENSE'))
await copyFile(path.join(here,'../licenses/meshoptimizer.txt'), path.join(out,'meshoptimizer-LICENSE'))
console.log('Three.js and Meshopt are ready for local use.')
