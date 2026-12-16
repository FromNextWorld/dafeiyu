'use strict';
// Only injected transports. The public edition never discovers hardware.
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const states = ['idle','sleep','watch','play','design','rest','stretch','visit','owner','offline','sleepProtected'];
const sha = bytes => crypto.createHash('sha256').update(bytes).digest();
const now = () => performance.now();

// ADB smart socket, one bounded read at a time. No shell, forwarding, URL or free-form service.
class Channel {
  constructor(socket, onClose) {
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.pending = null;
    socket.on('data', chunk => {
      if (this.buffer.length + chunk.length > 512) return socket.destroy();
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });
    socket.on('error', () => socket.destroy());
    socket.once('close', () => {
      this.pending?.finish(null);
      onClose();
    });
  }
  drain() {
    const p = this.pending;
    if (p && this.buffer.length >= p.size) {
      const result = this.buffer.subarray(0,p.size);
      this.buffer = this.buffer.subarray(p.size);
      p.finish(result);
    }
  }
  read(size) {
    if (this.pending || this.socket.destroyed) throw Error('closed');
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => this.socket.destroy(), 2400);
      this.pending = { size, finish: b => {
        clearTimeout(timer);
        this.pending = null;
        if (b) resolve(b); else reject(Error('read'));
      }};
      this.drain();
    });
  }
  async request(name) {
    this.socket.write(name.length.toString(16).padStart(4,'0') + name);
    if ((await this.read(4)).toString('latin1') !== 'OKAY') throw Error('adb');
  }
}
function seal(dir,key,s,c,data) {
  const aad=Buffer.concat([Buffer.from(dir),s,c]);
  const iv=sha(aad).subarray(0,12);
  const tx=dir==='P'||dir==='K';
  const g=(tx ? crypto.createCipheriv : crypto.createDecipheriv)('aes-128-gcm',key,iv);
  g.setAAD(aad);
  if(!tx)g.setAuthTag(data.subarray(1));
  return Buffer.concat([g.update(data.subarray(0,1)),g.final(),tx?g.getAuthTag():Buffer.alloc(0)]);
}
const service='localabstract:org.fromnextworld.dafeiyu.offline.life163';
const errors={multi:'设备不唯一',offline:'离线或未获系统授权',wireless:'仅支持有线 USB',changed:'设备已变化，重新识别',empty:'等待 USB 手机',list:'无法核对 USB 身份',adb:'手机日常服务或 USB 不可用',closed:'已断开',read:'连接超时',invalid:'端点验证失败'};
const mac=(key,...args)=>crypto.createHmac('sha256',key).update(Buffer.concat(args)).digest();
async function handshake(ch){
 const server=await ch.read(123),pub=server.subarray(0,91);
 const kp=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const local=kp.publicKey.export({type:'spki',format:'der'});
 if(!local.subarray(0,27).equals(pub.subarray(0,27))||pub.equals(local))throw Error('invalid');
 const remote=crypto.createPublicKey({key:pub,type:'spki',format:'der'});
 const shared=crypto.diffieHellman({privateKey:kp.privateKey,publicKey:remote});
 const offer=Buffer.concat([local,crypto.randomBytes(32)]);
 const t=sha(Buffer.concat([Buffer.from('pet-life-163/v1'),server,offer]));
 const prk=mac(t,shared);shared.fill(0);
 const derive=n=>mac(prk,Buffer.from([n]),t,Buffer.from([1]));
 try{
   ch.socket.write(Buffer.concat([offer,derive(1)]));
   if(!crypto.timingSafeEqual(await ch.read(32),derive(2)))throw Error('invalid');
   return {key:Buffer.from(derive(3).subarray(0,16))};
 }finally{prk.fill(0);}
}
class DailyUsb{
 constructor(bridge,notify=()=>{},openChannel){
  this.openChannel=openChannel;
   this.bridge=bridge;this.notify=notify;this.status='已暂停';this.enabled=false;
   this.touch=()=>{
     const s=this.run;
     if(!this.valid(s)||!s.sleeping||!s.authorized||now()-s.at>=5500)return;
     s.wake=now()+1800;
     if(!s.busy)this.schedule(10);
   };
   bridge.on('usb-touch',this.touch);
 }
 valid(s){return !!s&&s===this.run&&this.enabled&&!this.bridge.disposed&&this.bridge.phoneSyncEnabled;}
 label(v){if(this.status!==v){this.status=v;
     this.bridge.usbPhase=({'已暂停':'paused','正在识别':'searching','已发现':'discovered','等待活动':'waiting','同步中':'syncing'})[v]||'disconnected';
     this.notify(v);}}
 setEnabled(on){
  if(on && typeof this.openChannel!=='function') throw Error('No demo transport');
  this.enabled=!!on;this.drop();
   if(this.enabled){this.label('正在识别');this.schedule(0);}else this.label('已暂停');
 }
 close(){this.setEnabled(false);this.bridge.removeListener('usb-touch',this.touch);}
 schedule(ms){clearTimeout(this.timer);if(this.enabled)this.timer=setTimeout(()=>this.tick(),ms);}
 drop(){
   const s=this.run;this.run=null;clearTimeout(this.timer);
   if(!s)return;
   clearTimeout(s.guard);s.key?.fill(0);s.wake=0;s.target=null;s.authorized=false;
   for(const ch of s.channels)ch.socket.destroy();
   this.bridge.detachPhone();
 }
 failed(s,reason){
   if(this.run!==s)return;
   const lost=s.authorized;this.drop();
   this.label(errors[reason]||(lost?'已断开':'本机 ADB 不可用'));
   this.schedule(4000);
 }
 open(s){
   if(!this.valid(s))throw Error('closed');
   const socket=this.openChannel();
   const ch=new Channel(socket,()=>{
     s.channels.delete(ch);if(ch===s.stream)this.failed(s,'closed');
   });
   s.channels.add(ch);return ch;
 }
 async query(name,s){
   if(!['host:devices-l','host-usb:get-serialno'].includes(name))throw Error('invalid');
   const ch=this.open(s);
   try{
     await ch.request(name);
     const n=(await ch.read(4)).toString('ascii');
     if(!/^[0-9a-fA-F]{4}$/.test(n)||parseInt(n,16)>500)throw Error('list');
     return parseInt(n,16)?(await ch.read(parseInt(n,16))).toString('latin1'):'';
   }finally{ch.socket.destroy();}
 }
   async identity(owner,expected) {
    const data=await this.query('host:devices-l',owner);
    const rows=data.trim().split(/\r?\n/);
    if(!data.trim())throw Error('empty');
    if(rows.length!==1)throw Error('multi');
    const [serial,state,...fields]=rows[0].split(/\s+/);
    if(!/^[A-Za-z0-9_-]{4,80}$/.test(serial) || /^(emulator-|adb-.*-adb-tls)|_adb-tls/i.test(serial))throw Error('wireless');
    if(state!=='device')throw Error('offline');
    const field=name=>fields.filter(t=>t.startsWith(name+':'));
    const m=field('model'), id=field('transport_id');
    if(m.length!==1 || id.length!==1 || !/^model:[A-Za-z0-9._+-]{1,48}$/.test(m[0]) ||
      !/^transport_id:[1-9][0-9]{0,12}$/.test(id[0]))throw Error('list');
    const model=m[0].slice(6),tid=id[0].slice(13);
    if(model.toLowerCase().includes(serial.toLowerCase()))throw Error('list');
    if(expected && (serial!==expected.serial || model!==expected.model ||
        (expected.tid && tid!==expected.tid)))throw Error('changed');
    if(await this.query('host-usb:get-serialno',owner)!==serial)throw Error('changed');
    return {serial,model,tid};
  }

 async tick(){
   if(!this.enabled||this.bridge.disposed||!this.bridge.phoneSyncEnabled)return;
   const s=this.run||(this.run={channels:new Set(),wake:0,at:0});
   if(s.busy)return;
   s.busy=true;s.guard=setTimeout(()=>this.failed(s,'read'),4600);
   try{
     const dev=await this.identity(s,s.target);
     if(!this.valid(s))throw Error('closed');
     if(!s.stream){
       s.target=dev;this.label('已发现');const ch=s.stream=this.open(s);
       await ch.request('host:transport-id:'+dev.tid);
       await this.identity(s,dev);
       if(!this.valid(s))throw Error('closed');
       await ch.request(service);
       const hs=await handshake(ch);
       if(!this.valid(s)){hs.key.fill(0);return;}
       s.key=hs.key;
     }
     const ch=s.stream,challenge=await ch.read(16);
     if(!this.valid(s))throw Error('closed');
     const nonce=crypto.randomBytes(16);
     const wake=s.authorized&&s.sleeping&&now()<s.wake;
     s.wake=0;
     ch.socket.write(Buffer.concat([nonce,seal('P',s.key,challenge,nonce,Buffer.from([wake?1:0]))]));
     const frame=await ch.read(17);
     if(!this.valid(s)||ch.socket.destroyed)throw Error('closed');
     const state=seal('A',s.key,challenge,nonce,frame)[0];
     if(state>=states.length)throw Error('invalid');
     if(state===9)this.bridge.detachPhone();
     else{
       const result=this.bridge.syncPhone({activity:state===8?'idle':state===10?'sleep':states[state]});
       if(!result?.enabled||!this.bridge.companion())throw Error('invalid');
     }
     if(!this.valid(s)||ch.socket.destroyed)throw Error('closed');
     s.authorized=true;s.at=now();s.sleeping=state===1;
     ch.socket.write(seal('K',s.key,challenge,nonce,Buffer.from([state])));
     this.label(state===9?'等待活动':'同步中');
     clearTimeout(s.guard);s.busy=false;
     this.schedule(s.wake?10:state===9?1800:3200);
   }catch(err){this.failed(s,err.message);}
 }
}
module.exports={DailyUsb};
