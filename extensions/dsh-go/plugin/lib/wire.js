import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto'
import {connect} from 'node:net'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
export const home=process.env.DAFEIYU_LINK_DIR||''
export const config=join(home,'pair.json')
const sign=(key,str)=>createHmac('sha256',key).update(str).digest('hex')
export const hex=n=>randomBytes(n).toString('hex')
export function exchange(action,alias,id='-',signal=AbortSignal.timeout(5500)){
 if(!home)throw Error('No isolated test directory')
 const {port,key}=JSON.parse(readFileSync(config,'utf8'))
 if(!Number.isInteger(port)||port<1024||port>65535||!/^[a-f0-9]{32}$/.test(key))throw Error('unpaired')
 const msg=[action,alias,id,Date.now(),hex(12)].join(' ')
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  const c=connect({host:'127.0.0.1',port,signal},()=>c.write(msg+' '+sign(key,msg)+'\n'))
  let buf=''
  c.setTimeout(4800,()=>c.destroy(Error('timeout')))
  c.on('close',()=>reject(Error('closed'))).on('error',reject)
  c.on('data',chunk=>{
   buf+=chunk
   if(buf.length>350)return c.destroy(Error('size'))
   if(!buf.endsWith('\n'))return
   const [t,sig]=buf.trim().split('|')
   if(!t.startsWith('ack '+msg+' ')||!/^[a-f0-9]{64}$/.test(sig)||!timingSafeEqual(Buffer.from(sig),Buffer.from(sign(key,t))))return c.destroy(Error('bad signature'))
   const result=t.slice(('ack '+msg+' ').length)
   if(!/^(ok|idle|busy|paused|(question|slow)-[a-f0-9]{16}:[A-Za-z0-9_-]{1,80}|stop-[a-f0-9]{16})$/.test(result))return c.destroy(Error('bad value'))
   resolve(result);c.destroy()
  })
 })
}
