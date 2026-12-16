// Generated locally. No recorded voice, derived envelope, or saved conversation.
function cue(line, note, mood, bowlId, result) {
  const durationMs = 1800, hz = 48000, frames = durationMs * 48
  const pcm = new Uint8Array(44 + frames * 2)
  const view = new DataView(pcm.buffer)
  const ascii = (i, s) => { for (const c of s) pcm[i++] = c.charCodeAt(0) }
  const u16 = (i,n) => view.setUint16(i,n,true)
  const u32 = (i,n) => view.setUint32(i,n,true)
  ascii(0,'RIFF'); u32(4,pcm.length-8); ascii(8,'WAVEfmt '); u32(16,16)
  u16(20,1); u16(22,1); u32(24,hz); u32(28,hz*2); u16(32,2); u16(34,16)
  ascii(36,'data'); u32(40,frames*2)
  const envelope = t => .58 * Math.pow(Math.sin(Math.PI*t/.3),2)
  for(let i=0;i<frames;i++){
    const t=i/hz, f=note*[1,1.5,1.25,1.125,1.5,1][Math.floor(t/.3)]
    view.setInt16(44+i*2, 3900*envelope(t)*Math.sin(2*Math.PI*f*t),true)
  }
  return {line, mood, bowlId, result, pcm, audioId:'tone'+note, fps:30, durationMs,
    action:note===330?'OPENING':'RESPOND',
    mouthEnvelope:Array.from({length:54}, (_,i)=>envelope(i/30))}
}
export const archived=[
  cue('我想先尝一号碗！',330,'CURIOUS',1,'chicken_leg'),
  cue('鸡腿！再试试三号。',392,'HAPPY',3,'wasabi'),
  cue('呜，是芥末！给我一口白饭！',440,'SURPRISED')
]
