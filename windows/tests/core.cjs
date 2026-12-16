const test=require('node:test')
const assert=require('node:assert/strict')
const {generateChatReply,updateDefaultChatConfig}=require('../src/chat-service')
const {CompanionLife}=require('../src/companion-life')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')

test('local replies and disabled network settings',async()=>{
  const r=await generateChatReply('你好')
  assert.ok(r.ok && r.reply && r.mode==='local')
  assert.equal(updateDefaultChatConfig().ok,false)
  assert.equal((await generateChatReply(' ')).ok,false)
})
test('room actions, local preference and fresh application storage',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dafeiyu-test-'))
  try{
    const life=new CompanionLife(dir)
    assert.equal(life.recall('我喜欢什么？').mode,'memory')
    life.rememberChat('我喜欢蓝色小鲸鱼')
    assert.match(new CompanionLife(dir).recall('我喜欢什么？').reply,/蓝色小鲸鱼/)
    assert.ok(life.rememberRoom('rice',require('node:crypto').randomUUID()))
    assert.match(life.recall('上次小屋做过什么？').reply,/热饭/)
    await life.refreshRoom()
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
