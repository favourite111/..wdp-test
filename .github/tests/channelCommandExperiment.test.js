'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createChannelCommandExperiment}=require('../../utils/channelCommandExperiment');
const JID='120363123456789000@newsletter', T=1800000000000;
function fixture({enabled=true,prefix='.'}={}) {
 let time=T;const sent=[],logs=[],dispatched=[];
 const sock={sendMessage:async(jid,payload)=>{sent.push({jid,payload});return {key:{remoteJid:jid,id:'sent-id'}}}};
 const dispatch=async(s,m,text)=>{dispatched.push({sock:s,msg:m,text})};
 return {sent,logs,sock,dispatched,advance:n=>time+=n,handle:createChannelCommandExperiment({sock,enabled,getPrefix:()=>prefix,dispatch,now:()=>time,log:x=>logs.push(x)})};
}
function event(overrides={}){return {key:{remoteJid:JID,id:'abc',fromMe:false},messageTimestamp:T/1000,message:{conversation:'.ping'},...overrides}}
test('channels all supported, but never route DMs, groups or broadcasts',async()=>{
 const f=fixture();for(const jid of [JID,'222@newsletter','333@newsletter','234@s.whatsapp.net','234@g.us','status@broadcast']) await f.handle(event({key:{remoteJid:jid,id:'abc'}}),'notify');
 assert.deepEqual(f.sent.map(x=>x.jid),[JID,'222@newsletter','333@newsletter']);
});
test('ping and aliases retain the live-proven plain text response',async()=>{
 for(const cmd of ['.ping','.p','.PONG','.speed']) {const f=fixture();await f.handle(event({message:{conversation:cmd}}),'notify');assert.deepEqual(f.sent,[{jid:JID,payload:{text:'🏓 Pong! June Ultra is online.'}}]);assert.equal(f.dispatched.length,0)}
});
test('fresh generic command routes without trusting fromMe, and retains args and content',async()=>{
 const f=fixture();await f.handle(event({key:{remoteJid:JID,id:'abc',fromMe:true},message:{conversation:'.menu games'}}),'notify');
 assert.equal(f.dispatched.length,1);assert.equal(f.dispatched[0].text,'.menu games');assert.equal(f.dispatched[0].msg.key.fromMe,false);assert.equal(f.sent.length,0);
});
test('configurable prefix is required and disabled switch is respected',async()=>{
 const off=fixture({enabled:false});await off.handle(event(),'notify');assert.equal(off.sent.length,0);assert.equal(off.logs.length,0);
 const f=fixture({prefix:'!'});await f.handle(event(),'notify');await f.handle(event({message:{conversation:'!menu'}}),'notify');assert.equal(f.dispatched.length,1);
 const none=fixture({prefix:''});await none.handle(event(),'notify');assert.equal(none.dispatched.length+none.sent.length,0);
});
test('append, missing IDs, absent/old/future timestamps and non-text do not run',async()=>{
 const f=fixture();await f.handle(event(),'append');for(const m of [event({key:{remoteJid:JID}}),event({messageTimestamp:undefined}),event({messageTimestamp:(T-300001)/1000}),event({messageTimestamp:(T+60001)/1000}),event({message:{imageMessage:{caption:'.ping'}}})])await f.handle(m,'notify');assert.equal(f.sent.length+f.dispatched.length,0);
});
test('wrapped text works, duplicate events dispatch once, and ids are scoped to channel',async()=>{
 const f=fixture();const m=event({message:{ephemeralMessage:{message:{extendedTextMessage:{text:' .menu '}}}}});await Promise.all([f.handle(m,'notify'),f.handle(m,'notify')]);await f.handle(event({key:{remoteJid:'222@newsletter',id:'abc'},message:{conversation:'.menu'}}),'notify');assert.equal(f.dispatched.length,2);
});
test('own sent command-like message IDs are suppressed as echoes',async()=>{
 const f=fixture();await f.handle(event({message:{conversation:'.menu'}}),'notify');await f.dispatched[0].sock.sendMessage(JID,{text:'.ping'});await f.handle(event({key:{remoteJid:JID,id:'sent-id',fromMe:false}}),'notify');assert.equal(f.sent.length,1);
});
test('parallel commands in same channel are queued and processed in order',async()=>{
 let release;const pending=new Promise(r=>release=r);const calls=[];
 const h=createChannelCommandExperiment({sock:{sendMessage:async()=>{}},dispatch:async(_s,_m,text)=>{calls.push(text);if(text==='.menu')await pending},now:()=>T});
 const first=h(event({message:{conversation:'.menu'}}),'notify');const second=h(event({key:{remoteJid:JID,id:'second'},message:{conversation:'.other'}}),'notify');
 await new Promise(r=>setImmediate(r));assert.deepEqual(calls,['.menu']);release();await Promise.all([first,second]);assert.deepEqual(calls,['.menu','.other']);
});
test('an echo arriving before its send returns is queued then suppressed',async()=>{
 let resolveSend, started;const begin=new Promise(r=>started=r);const sent=new Promise(r=>resolveSend=r);let n=0;
 const h=createChannelCommandExperiment({sock:{sendMessage:async()=>{started();return sent}},now:()=>T,dispatch:async s=>{n++;await s.sendMessage(JID,{text:'.menu'})}});
 const first=h(event({message:{conversation:'.menu'}}),'notify');await begin;const echo=h(event({key:{remoteJid:JID,id:'out-id'},message:{conversation:'.menu'}}),'notify');
 resolveSend({key:{id:'out-id'}});await Promise.all([first,echo]);assert.equal(n,1);
});
test('ping failure can retry and logs never expose sensitive errors or IDs',async()=>{
 const f=fixture();let n=0;f.sock.sendMessage=async()=>{if(++n===1)throw new Error('secret /path')};await f.handle(event(),'notify');await f.handle(event(),'notify');assert.equal(n,2);assert.ok(f.logs.every(x=>!x.includes('secret')&&!x.includes(JID)&&!x.includes('abc')&&!x.includes('/')));
});
test('failed ordinary command is not replayed after potential side effects',async()=>{
 let n=0;const h=createChannelCommandExperiment({sock:{},now:()=>T,dispatch:async()=>{n++;throw Error('failure')}});const m=event({message:{conversation:'.menu'}});await h(m,'notify');await h(m,'notify');assert.equal(n,1);
});
function channelHandler({mode='public',self=false,disabled=false,command}) {
 const source=fs.readFileSync(path.join(__dirname,'../../handler.js'),'utf8');const begin=source.indexOf('const handleChannelCommand = async');const end=source.indexOf('\nconst handleMessage = async',begin);assert.ok(begin>0&&end>begin);
 const map=new Map([['menu',command],['m',command]]);const db={getBotSetting:key=>key==='prefix'?'.':key==='selfMode'?self:false,runWithCommonFooterCommand:async(_name,cb)=>cb()};
 return vm.runInNewContext(source.slice(begin,end)+'\nhandleChannelCommand',{database:db,getMode:()=>mode,commands:map,commandToggle:{isDisabled:()=>disabled},normalizeStatusTextEditCommand:x=>x.toLowerCase(),createExtraReply:()=>async()=>{},sendBotMessage:()=>{},getActiveUsers:()=>{},getInactiveUsers:()=>{}});
}
test('real channel dispatcher loads public command and gives no owner, sudo, admin or inferred sender privileges',async()=>{
 let got;const command={name:'menu',execute:async(_s,m,args,ctx)=>{got={m,args,ctx}}};const run=channelHandler({command});await run({},event({key:{remoteJid:JID,id:'abc',fromMe:true,participant:'234@s.whatsapp.net'}}),'.m foo');
 assert.ok(got);assert.equal(got.m.key.fromMe,false);assert.equal(got.ctx.isOwner,false);assert.equal(got.ctx.isSudo,false);assert.equal(got.ctx.sender,'');assert.equal(got.ctx.isChannel,true);assert.equal(got.args[0],'foo');
});
test('real channel dispatcher blocks restricted commands, self mode, non-public modes and disabled commands',async()=>{
 for(const flag of ['ownerOnly','modOnly','adminOnly','groupOnly','privateOnly','botAdminNeeded']) {let n=0;const cmd={name:'menu',[flag]:true,execute:async()=>n++};await channelHandler({command:cmd})({},event(),'.menu');assert.equal(n,0,flag)}
 for(const opts of [{self:true},{mode:'private'},{mode:'group'},{mode:'pm'},{disabled:true}]){let n=0;const cmd={name:'menu',execute:async()=>n++};await channelHandler({command:cmd,...opts})({},event(),'.menu');assert.equal(n,0,JSON.stringify(opts))}
});
test('wiring preserves existing ordinary command system-JID block',()=>{
 const s=fs.readFileSync(path.join(__dirname,'../../index.js'),'utf8');assert.ok(s.indexOf('await channelCommandExperiment(message, type)')<s.indexOf("if (type !== 'notify') return"));assert.match(s,/if \(!from \|\| isSystemJid\(from\)\) continue/);
});
