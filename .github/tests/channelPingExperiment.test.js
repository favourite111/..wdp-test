'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createChannelPingExperiment } = require('../../utils/channelPingExperiment');
const JID = '120363123456789000@newsletter';
const T = 1800000000000;
function fixture(enabled=true) {
  const sent=[], logs=[]; let time=T;
  const sock={sendMessage:async (jid,payload)=>sent.push({jid,payload})};
  return {sent,logs,sock,advance:n=>time+=n,handle:createChannelPingExperiment({sock,enabled,now:()=>time,log:x=>logs.push(x)})};
}
function event(overrides={}) { return { key:{remoteJid:JID,id:'abc',fromMe:false}, messageTimestamp:T/1000,message:{conversation:'.ping'},...overrides}; }
test('all channels are supported, without routing DMs, groups or broadcasts',async()=>{
 const f=fixture(); for (const jid of [JID,'222@newsletter','333@newsletter']) await f.handle(event({key:{remoteJid:jid,id:'abc'}}),'notify');
 assert.deepEqual(f.sent.map(x=>x.jid),[JID,'222@newsletter','333@newsletter']);
 await f.handle(event({key:{remoteJid:'234@s.whatsapp.net',id:'abc'}}),'notify');
 await f.handle(event({key:{remoteJid:'234@g.us',id:'abc'}}),'notify');
 await f.handle(event({key:{remoteJid:'status@broadcast',id:'abc'}}),'notify'); assert.equal(f.sent.length,3);
});
test('explicitly disabling the experiment causes no sends or logs',async()=>{
 const f=fixture(false); await f.handle(event(),'notify'); assert.equal(f.sent.length,0); assert.equal(f.logs.length,0);
});
test('fresh channel notify .ping gets a plain pong, regardless of unreliable fromMe',async()=>{
 for(const fromMe of [true,false]) {const f=fixture();const m=event({key:{remoteJid:JID,id:'abc',fromMe}});await f.handle(m,'notify');assert.deepEqual(f.sent,[{jid:JID,payload:{text:'🏓 Pong! June Ultra is online.'}}]);}
});
test('other commands, self response, captions and old or future or missing timestamps cannot trigger',async()=>{
 const f=fixture(); for(const m of [event({message:{conversation:'.menu'}}),event({message:{conversation:'🏓 Pong! June Ultra is online.'}}),event({message:{imageMessage:{caption:'.ping'}}}),event({messageTimestamp:(T-300001)/1000}),event({messageTimestamp:(T+60001)/1000}),event({messageTimestamp:undefined})])await f.handle(m,'notify');assert.equal(f.sent.length,0);
});
test('append events and invalid message IDs never execute',async()=>{
 const f=fixture();await f.handle(event(),'append');await f.handle(event({key:{remoteJid:JID}}),'notify');assert.equal(f.sent.length,0);
});
test('wrapped text works; concurrent duplicate deliveries produce one post',async()=>{
 const f=fixture();const m=event({message:{ephemeralMessage:{message:{extendedTextMessage:{text:' .PING '}}}}});await Promise.all([f.handle(m,'notify'),f.handle(m,'notify')]);assert.equal(f.sent.length,1);
});
test('send failure logs no sensitive error and permits retry',async()=>{
 const f=fixture();let n=0;f.sock.sendMessage=async()=>{if(++n===1)throw new Error('secret text /secret/path');};await f.handle(event(),'notify');await f.handle(event(),'notify');assert.equal(n,2);assert.ok(f.logs.some(x=>x.includes('send failed')));assert.ok(f.logs.every(x=>!x.includes('secret')&&!x.includes(JID)&&!x.includes('abc')&&!x.includes('/')));
});
test('wiring runs observation before notify-only gate while keeping system-JID block',()=>{
 const fs=require('node:fs');const s=fs.readFileSync(require('node:path').join(__dirname,'../../index.js'),'utf8');
 assert.ok(s.indexOf('await channelPingExperiment(message, type)')<s.indexOf("if (type !== 'notify') return"));
 assert.match(s,/if \(!from \|\| isSystemJid\(from\)\) continue/);
});
