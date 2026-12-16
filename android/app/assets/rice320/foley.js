// The same local 48k cues used by the offline render.
export function foley(){
 let ctx,loading,active=new Set(),sounds={}
 const names=['serve','clink','scoop','bite','chew','gulp','chicken_leg','wasabi','brush','settle','clear','paper','pencil','letter']
 function init(){
  if(!ctx){
   ctx=new AudioContext({sampleRate:48000})
   loading=Promise.all(names.map(async name=>{
      const buf=ctx.createBuffer(1,7200,48000),pcm=buf.getChannelData(0)
      const freq=220+names.indexOf(name)*65
      for(let i=0;i<pcm.length;i++)pcm[i]=.09*Math.sin(2*Math.PI*freq*i/48000)*Math.exp(-i/1650)
      sounds[name]=buf
   }))
  }
  return Promise.all([ctx.resume(),loading])
 }
 function play(name){
  if(!ctx||!sounds[name])return
  const src=ctx.createBufferSource()
  src.buffer=sounds[name];src.connect(ctx.destination)
  active.add(src);src.onended=()=>{active.delete(src);src.disconnect()}
  src.start()
 }
 function stop(){for(const s of active)s.stop();active.clear()}
 return {init,play,stop,dispose(){stop();ctx?.close();ctx=null}}
}
