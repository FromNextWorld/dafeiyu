// Playback-head clock. No audio cache, media URL, microphone or autoplay retry.
let track=null
export function silence(){
 if(track){track.stop();track=null}
}
export function position(){return track?track.ms():-1}
export async function play(data,duration,valid,stereo){
 if(typeof data!=='string'||data.length>7700000)throw Error()
 const bin=atob(data),bytes=Uint8Array.from(bin,c=>c.charCodeAt(0)),view=new DataView(bytes.buffer)
 const u=i=>view.getUint32(i,true),s=i=>view.getUint16(i,true)
 if(bin.slice(0,4)!=='RIFF'||u(4)+8!==bin.length||bin.slice(8,12)!=='WAVE')throw Error()
 let ch=0,start=0,len=0
 for(let i=12;i+8<=bin.length;){
  const n=u(i+4),name=bin.slice(i,i+4);if(i+8+n>bin.length)throw Error()
  if(name==='fmt '&&n>=16&&s(i+8)===1&&u(i+12)===48000&&s(i+22)===16)ch=s(i+10)
  if(name==='data'){start=i+8;len=n}
  i+=8+n+(n&1)
 }
 if((stereo&&ch!==2)||![1,2].includes(ch)||!start||!len||len%(2*ch)||Math.abs(len/(96*ch)-duration)>.51||!valid())throw Error()
 silence()
 if(window.RiceNative){
  if(!RiceNative.play(data,start,len,ch))throw Error()
  track={ms:()=>RiceNative.position(),stop:()=>RiceNative.stop()}
 }else{
  const ctx=new AudioContext({sampleRate:48000})
  try{
   const buffer=await ctx.decodeAudioData(bytes.buffer)
   await ctx.resume()
   if(!valid())throw Error()
   const node=ctx.createBufferSource()
   node.buffer=buffer;node.connect(ctx.destination)
   const t=ctx.currentTime;node.start(t)
   track={ms:()=>Math.max(0,(ctx.currentTime-t)*1000),stop:()=>{node.stop();node.disconnect();ctx.close()}}
  }catch(e){ctx.close();throw e}
 }
 return len/(96*ch)
}