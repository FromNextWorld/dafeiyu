import path from 'node:path'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {packs} from './packs.mjs'
const shared = path.dirname(fileURLToPath(import.meta.url))

export function allowedRequest(req, res, port) {
  const host = req.headers.host
  const allowed = ['127.0.0.1','localhost'].some(h=>host===h+':'+port)
  const origin = req.headers.origin
  if (!allowed || (origin && origin !== 'http://'+host) ||
      (req.headers['sec-fetch-site'] && !['none','same-origin'].includes(req.headers['sec-fetch-site']))){
    res.writeHead(403); res.end('Local access only'); return false
  }
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  return true
}
export function localFile(root, rel) {
  if (!/^(?:(?:assets|css|js|vendor|live2d-rig)\/[a-zA-Z0-9_./-]+\.(?:js|css|png|webp|jpg|glb|bin|json|html)|(?:index|rice-stage|rice-vote)\.html)$/.test(rel)) return null
  if (rel.split('/').some(x=>!x || x.startsWith('.') || x.endsWith('.')))return null
  if (rel.startsWith('live2d-rig/')){
    root = path.join(shared,'../shared/live2d')
    rel = rel.slice('live2d-rig/'.length)
  }
  for (const base of new Set([root,shared])){
    const file = path.resolve(base,rel)
    if (file.startsWith(base+path.sep) && fs.existsSync(file) && fs.realpathSync(file)===file && fs.statSync(file).isFile()) return file
  }
  return null
}
export function initialCatalog() {
  return {version:2,packs:packs.map(p=>({...p,author:'FromNextWorld',isPreset:true,visibility:'public',
    stickers:p.stickers.map(s=>({...s,filePath:s.url.replace(/^\.\//,''),bytes:fs.statSync(localFile(shared,s.url.replace(/^\.\//,''))).size}))}))}
}
