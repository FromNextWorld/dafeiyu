const $=id=>document.getElementById(id)
let timer,focus=0
export function clearWall(){
 clearInterval(timer);$('wall').replaceChildren();$('serve').disabled=true
 $('empty').hidden=true;$('wall').scrollTop=0
}
export function present(box,source){
 clearWall()
 const {episode,empty,items}=box
 if(!Number.isInteger(episode)||episode<1||episode>999999||!Array.isArray(items)||items.length>20||empty!==(items.length===0))throw Error()
 $('episode').textContent='第 '+episode+' 集  ·  '+source
 const wall=$('wall')
 $('empty').hidden=!empty
 for(const [i,row] of items.entries()){
  if(!['avoid','choose'].includes(row.direction)||row.index!==i+1||typeof row.nickname!=='string'||typeof row.commentQuote!=='string'||![1,2,3].includes(row.bowlId)||typeof row.hasGrudgeHistory!=='boolean')throw Error()
  const item=document.createElement('div')
  item.className='slip';item.dataset.index=row.index
  for(const [tag,text] of [['b',String(row.index).padStart(2,'0')],['strong',row.nickname],['small',(row.direction==='avoid'?'避开 ':'推荐 ')+'①②③'[row.bowlId-1]],['p',row.commentQuote]]){
   const child=document.createElement(tag);child.textContent=text;item.append(child)
  }
  wall.append(item)
 }
 if(items.length){
  focus=0
  const next=()=>{
   const card=wall.children[focus]
   for(const item of wall.children)item.classList.toggle('lit',card===item)
   wall.scrollTo({top:Math.max(0,card.offsetTop-(wall.clientHeight-card.offsetHeight)*.4),behavior:'smooth'})
   focus=(focus+1)%items.length
  }
  next();timer=setInterval(next,3100)
  wall.onpointerdown=wall.onwheel=()=>clearInterval(timer)
 }
 $('serve').disabled=false
 return episode
}