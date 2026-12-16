const $=id=>document.getElementById(id)
let paused=false
const sync=()=>{
 const rect=$('fish').getBoundingClientRect()
 const show=!document.hidden&&!paused&&!$('landing').hidden&&rect.height>0
 HomeNative.place(show,rect.top/innerHeight,rect.height/innerHeight)
}
window.hasVisitor=on=>{$('bay').querySelector('strong').textContent=on?'Live2D 希希':'等待渲染'}
window.addEventListener('resize',sync)
window.addEventListener('scroll',sync)
function open(page){
 for(const item of document.querySelectorAll('main'))item.hidden=item.id!==page
 scrollTo(0,0);sync()
}
window.goHome=()=>{if(!$('landing').hidden)return false;$('confirm').close();$('leaves').replaceChildren();state=null;open('landing');return true}
window.restHome=()=>{paused=true;sync()}
window.resumeHome=()=>{paused=false;sync()}
document.addEventListener('visibilitychange',sync)
$('settings').onclick=()=>open('prefs')
$('diary').onclick=startBook
for(const b of document.querySelectorAll('.return'))b.onclick=goHome
for(const b of document.querySelectorAll('[data-act]'))b.onclick=()=>HomeNative.choose(b.dataset.act)
requestAnimationFrame(sync)
// The page runs only inside RiceHome's local asset allowlist. All user text goes through textContent.
let state,busy=false,active='people',person='',compare=[]
const $page=$('leaves'), entries=Object.entries
function el(tag,text='',cls=''){
 const x=document.createElement(tag);x.textContent=text;x.className=cls;return x
}
function btn(text,action,cls=''){
 const x=el('button',text,cls);x.onclick=action;return x
}
function panel(cls=''){const x=el('section','','sheet '+cls);$page.append(x);return x}
function notice(t){$('ink').textContent=t;$('ink').hidden=!t;if(t)$('ink').scrollIntoView({block:'nearest'})}
async function run(a,done){
 if(busy)return
 busy=true
 try{
  let next=JSON.parse(await HomeNative.diary(JSON.stringify(a)))
  if(!next.cards)throw Error()
  state=next;notice('');done(next.selected)
 }catch{notice('没能写进本子。请核对内容，捣乱和辱骂不用记。')}
 finally{busy=false}
}
function startBook(){open('book');compare=[];run({op:'view'},()=>show('people'))}
function reset(tab){
 active=tab;notice('');$page.replaceChildren();scrollTo(0,0)
 for(const t of document.querySelectorAll('#tabs button'))t.classList.toggle('chosen',t.dataset.tab===tab)
}
const names={wait:'等结果',rival:'对方赢了我',help:'真帮了我',miss:'跟错建议',lie:'熟人骗了我',own:'我自己选的'}
const label=c=>c.name+' · '+c.site+' '+String(c.no).padStart(2,'0')
function face(c){
 const x=el('span',Array.from(c.name)[0],'face');x.dataset.n=c.no%4;return x
}

function quote(t){return el('div',t,'say')}
function personTile(k,c){
 const x=btn('',()=>detail(k),'row')
 const info=el('div')
 info.append(el('b',c.name),el('small',c.site+'  ·  第 '+String(c.no).padStart(2,'0')+' 位'))
 x.append(face(c),info,el('em',c.tone),el('span','›','chev'))
 return x
}
function ask(text,action){
 const d=$('confirm');$('question').textContent=text
 $('cancel').onclick=()=>d.close()
 $('yesBook').onclick=()=>{d.close();action()}
 d.showModal()
}
function show(tab){
 reset(tab)
 if(tab==='people'){
  const total=entries(state.cards).length
  const p=panel('intro')
  p.append(el('small','只留在这部手机　 ·　 '+total+' 位相识'),el('h4',total?'我都记得，真的。':'第一笔，记谁呀？'),
   el('p',total?'点名字再见一面，也能给上回的事添个结局。':'帮过我的，赢过我的，我都想记住。光来捣乱的嘛，才不给他留地方。'))
  const bar=el('div','','actions')
  bar.append(btn('＋ 认识一个人',()=>nameForm(),'solid'))
  if(total>1)bar.append(btn('这次听谁',choose,'light'))
  p.append(bar)
  for(const [k,c] of entries(state.cards).reverse())$page.append(personTile(k,c))
  if(!total)panel('hint').append(el('b','一张纸条，两次落笔'),el('p','先记我怎么想、选了什么。等结果真的出来了，再把输赢和缘由写上。'))
  return
 }
 const night=tab==='night'
 const data=entries(state.events).reverse().filter(([,e])=>!night||e.night).sort((a,b)=>b[1].day.localeCompare(a[1].day))
 if(night){
  const p=panel('moon')
  p.append(el('small','☾　夜里回想　 /　 '+entries(state.nights).length+' 夜'),el('h4',data.length?'明天再碰见你…':'先让我想一想。'),
   el('p',data.length?(data[0][1].who?label(state.cards[data[0][1].who]):'我自己')+' · '+data[0][1].line:'晚上十点后，等手机空下来，我把有结果的事翻一遍。没赶上就下次补。'))
 }else{
  const p=panel('linehead');p.append(el('b','我的经历 · '+data.length),btn('＋ 记一笔',()=>entries(state.cards).length?form(''):nameForm(),'solid'))
  if(!data.length)panel('hint').append(el('b','还没落笔呢。'),el('p','可以先记判断。正式确认杀青的白饭也会写在这里。'))
 }
 let day=''
 for(const [id,e] of data){
  if(e.day!==day){day=e.day;$page.append(el('h3',day+(night?'　·　'+state.nights[day]+' 件':'')))}
  story(id,e,night)
 }
}
function story(id,e,night=false){
 const p=panel('story')
 p.append(el('small',e.source+'　·　'+(e.started!==e.day?e.started+' 起 → ':'')+e.day),
  el('h4',(e.who?label(state.cards[e.who]):'我自己')+'　'+names[e.kind]),
  el('p','我当时想　'+e.thought),
  el('p',(e.followed?'听了建议':'自己决定')+'　'+e.choice))
 if(e.quote)p.append(el('p',(e.direction==='avoid'?'避让提醒　':'推荐原文　')+e.quote))
 if(e.kind!=='wait')p.append(el('p','结果　'+e.result+' · '+e.why))
 if(e.night){
  p.append(el('em',e.change))
  if(night)p.append(quote(e.line))
 }else p.append(el('em',e.kind==='wait'?'还没揭晓，不算输赢':'留待夜里想一想'))
 const bar=el('div','','actions')
 if(e.source==='亲记')bar.append(btn(e.kind==='wait'?'补上结果':'纠正',()=>form(e.who,id,e),'light'))
 bar.append(btn('忘掉这件',()=>ask('连同这件事带来的想法一起忘掉？',()=>run({op:'delete',id},()=>show(active))),'quiet'))
 p.append(bar)
}
function detail(k){
 reset('people');person=k
 const c=state.cards[k],p=panel('intro')
 p.append(el('small','再见面　/　'+c.site+' · 第 '+c.no+' 位'),el('h4',c.name+'　'+c.tone),quote(c.met?c.line:c.last?'我还记得「'+c.last+'」。先别急着下结论。':c.line))
 const bar=el('div','','actions')
 bar.append(btn('＋ 记一笔',()=>form(k),'solid'),btn('改称呼',()=>nameForm(k),'light'),
  btn('忘记',()=>ask('忘记这个人和全部相关经历？',()=>run({op:'forget',who:k},()=>show('people'))),'quiet'))
 p.append(bar)
 for(const [id,e] of entries(state.events).reverse())if(e.who===k)story(id,e,false)
}
function field(p,title,node){
 const l=el('label',title);l.append(node);p.append(l);return node
}
function input(p,title,hint,n,v=''){
 const x=el(n<=32?'input':'textarea');x.value=v;x.placeholder=hint;x.maxLength=n;x.autocomplete='off';x.spellcheck=false
 return field(p,title,x)
}
function optionsFor(p,title,rows,v){
 const x=el('select')
 for(const [k,text] of rows){const opt=el('option',text);opt.value=k;x.append(opt)}
 if(v)x.value=v
 return field(p,title,x)
}
function tick(p,title,checked){
 const x=el('input');x.type='checkbox';x.checked=!!checked
 const l=el('label',title,'tick');l.prepend(x);p.append(l);return x
}
function nameForm(k){
 reset('people')
 const p=panel()
 p.append(el('h4',k?'以后怎么叫你？':'认识一个人'),el('p','同名也会分开记。已经认识的人，回名单点名字。'))
 const name=input(p,'称呼','平时怎么叫对方',32,k?state.cards[k].name:'')
 const known=k?null:tick(p,'我们已经是熟人',false)
 const bar=el('div','','actions')
 bar.append(btn('保存',()=>{
  if(!name.value.trim())return notice('先写一个称呼吧。')
  run({op:k?'rename':'add',who:k,name:name.value,known:!!known?.checked},detail)
 },'solid'),btn('取消',()=>show('people'),'light'))
 p.append(bar)
}
function choose(){
 reset('people');compare=[]
 const p=panel();p.append(el('h4','这次我听谁的？'),el('p','勾出这次给我出主意的人，至少选两位。'))
 const answer=el('div')
 for(const [k,c] of entries(state.cards)){
  const t=tick(p,label(c),false)
  t.onchange=()=>{answer.replaceChildren();compare=t.checked?[...compare,k]:compare.filter(x=>x!==k)}
 }
 p.append(btn('让希希挑',()=>{
  if(compare.length<2)return notice('再挑一位一起比吧。')
  notice('')
  const list=compare.map(k=>[k,state.cards[k]]).sort((a,b)=>b[1].score-a[1].score)
  const [k,c]=list[0]
  answer.replaceChildren(quote(c.score<0?'先让我自己猜吧。这回我谁也不跟。':c.score===list[1][1].score?'我还没分出高下。这回我自己选。':'我先听'+label(c)+'的。'+c.line))
  for(const [,x] of list)answer.append(el('p',label(x)+' · '+x.tone+'　'+x.line))
  if(c.score>=0&&c.score!==list[1][1].score)answer.append(btn('记下这次选择',()=>form(k,'',{followed:true,thought:'我想先听'+label(c)+'的。'}),'light'))
 },'solid'),answer)
}
function form(k,id='',e={}){
 reset('events')
 const p=panel();p.append(el('h4',id?'把这一页写准':'记下这一回'))
 const who=optionsFor(p,'和谁',entries(state.cards).map(([key,c])=>[key,label(c)]),k);who.disabled=!!id
 const thought=input(p,'我原先怎么想','还不知道结果时的判断',180,e.thought)
 const choice=input(p,'我实际选了什么','写下当时的决定',100,e.choice)
 const followed=tick(p,'我确实采纳了对方的建议',e.followed)
 const kind=optionsFor(p,'这件事',entries(names),e.kind)
 const result=optionsFor(p,'实际结果',['没分胜负','赢了','输了'].map(x=>[x,x]),e.result==='待揭晓'?null:e.result)
 const why=input(p,'发生了什么，凭什么确定','具体经过，不猜对方的动机',220,e.kind==='wait'?'':e.why)
 const proof=tick(p,'确为熟人，有可核对的故意误导证据',false)
 const helper=el('p');p.append(helper)
 function refresh(){
  const t=kind.value
  for(const x of [result,why])x.parentNode.hidden=t==='wait'
  proof.parentNode.hidden=t!=='lie'
  if(t==='rival')result.value='输了'
  if(t==='miss')followed.checked=true
  result.disabled=t==='rival'
  if(t==='own')followed.checked=false
  followed.disabled=t==='own'
  helper.textContent=t==='wait'?'等结果揭晓后，在经历里补上。暂时不影响信任。':t==='lie'?'猜错不算骗我。要有前次来往或事先标记熟人，再写明证据。':'只记真的发生过的事。没有输赢就选没分胜负。'
 }
 kind.onchange=refresh;refresh()
 const bar=el('div','','actions')
 bar.append(btn('本人确认记录',()=>{
  const t=kind.value
  if(!thought.value.trim()||!choice.value.trim()||(t!=='wait'&&!why.value.trim()))return notice('还缺当时的判断、选择或结果缘由。')
  if(t==='miss'&&!followed.checked)return notice('没听对方的，就记成「我自己选的」。')
  if(t==='lie'&&(!proof.checked||why.value.trim().length<6))return notice('要确认熟人身份，并把依据写清楚，至少六个字。')
  run({op:'write',id,who:who.value,thought:thought.value,choice:choice.value,followed:followed.checked,kind:t,
   result:t==='wait'?'待揭晓':result.value,why:why.value,proof:proof.checked,confirmed:true},()=>show('events'))
 },'solid'),btn('取消',()=>show('events'),'light'))
 p.append(bar)
}
for(const t of document.querySelectorAll('#tabs button'))t.onclick=()=>show(t.dataset.tab)
