'use strict';
const {spawn}=require('child_process');const WebSocket=require('ws');
const PORT=18099;let pass=0,fail=0;
function ok(name,cond){if(cond){pass++;console.log('PASS',name);}else{fail++;console.log('FAIL',name);}}
const srv=spawn('node',['server.js'],{cwd:__dirname,env:{...process.env,PORT:String(PORT)},stdio:'pipe'});
function client(nick){return new Promise(res=>{const ws=new WebSocket('ws://127.0.0.1:'+PORT);const msgs=[];
  ws.on('message',d=>msgs.push(JSON.parse(d)));ws.on('open',()=>res({ws,msgs,nick}));});}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(c,pred,ms=3000){const t0=Date.now();while(Date.now()-t0<ms){const m=c.msgs.find(pred);if(m)return m;await wait(40);}return null;}
(async()=>{
  await wait(600);
  const health=await (await fetch('http://127.0.0.1:'+PORT+'/health')).text();
  ok('health ok',health==='ok');
  const html=await (await fetch('http://127.0.0.1:'+PORT+'/')).text();
  ok('index served',html.includes('Тамагочи-дракон'));
  const img=await fetch('http://127.0.0.1:'+PORT+'/assets/room.webp');
  ok('room image served',img.status===200);
  for(const a of ['ui-texture.webp','battle-bg.webp','mage.webp','dragon-red.webp','rider-girl-0.webp','mob-wolf.webp','map-forest.webp','map-cave.webp','map-sky.webp']){
    const r=await fetch('http://127.0.0.1:'+PORT+'/assets/'+a);
    ok('sprite served '+a,r.status===200);}
  const clients=[];
  for(let i=0;i<7;i++){const c=await client('Игрок'+i);clients.push(c);
    c.ws.send(JSON.stringify({t:'hello',nick:'Игрок'+i,level:1,dragonColor:'red'}));
    c.ws.send(JSON.stringify({t:'loc',loc:'forest'}));}
  await wait(700);
  const rooms=clients.map(c=>{const m=[...c.msgs].reverse().find(x=>x.t==='loc');return m&&m.room;});
  ok('all got interactive room',rooms.every(Boolean));
  const counts={};rooms.forEach(r=>counts[r]=(counts[r]||0)+1);
  ok('rooms max 5 players',Object.values(counts).every(n=>n<=5));
  ok('7 players split into 2+ rooms',Object.keys(counts).length>=2);
  const roomMsg=await waitFor(clients[0],m=>m.t==='room');
  ok('room has mobs',roomMsg&&roomMsg.mobs.length>=3);
  ok('room has resources',roomMsg&&roomMsg.resources.length>=5);
  ok('world is 1600x800, mobs/resources spread over it',roomMsg&&roomMsg.mobs.length>=8&&roomMsg.resources.length>=14&&
    roomMsg.mobs.every(m=>m.x>=0&&m.x<=1600&&m.y>=0&&m.y<=800)&&roomMsg.resources.every(r=>r.x>=0&&r.x<=1600&&r.y>=0&&r.y<=800));
  for(const a of ['rider-girl-0.webp','rider-girl-1.webp','rider-girl-2.webp','rider-girl-3.webp','rider-boy-0.webp','rider-boy-1.webp','rider-boy-2.webp','rider-boy-3.webp']){
    const r=await fetch('http://127.0.0.1:'+PORT+'/assets/'+a);
    ok('rider sprite served '+a,r.status===200);}
  // chat within location
  clients[0].ws.send(JSON.stringify({t:'chat',text:'привет лес'}));
  const chat=await waitFor(clients[1],m=>m.t==='chat'&&m.msg.text==='привет лес');
  ok('location chat broadcast',!!chat);
  // safe location has no interactive room
  clients[6].ws.send(JSON.stringify({t:'loc',loc:'city'}));
  await wait(400);
  const cityLoc=[...clients[6].msgs].reverse().find(m=>m.t==='loc'&&m.loc==='city');
  ok('city is safe, no room',cityLoc&&cityLoc.room===null);
  // position + collect resource near player
  const c0=clients[0];const rm=[...c0.msgs].reverse().find(m=>m.t==='room');
  const res=rm.resources[0];
  c0.ws.send(JSON.stringify({t:'pos',x:res.x,y:res.y}));await wait(150);
  // gathering takes time: instant collect must fail, after the timer it works
  c0.ws.send(JSON.stringify({t:'gather',id:res.id}));
  c0.ws.send(JSON.stringify({t:'collect',id:res.id}));await wait(300);
  ok('instant collect rejected',!c0.msgs.some(m=>m.t==='collected'));
  const need=({herb:3,mushroom:4,flower:5,crystal:7})[res.type]*(res.rare?2.6:1)*1000;
  await wait(need);
  c0.ws.send(JSON.stringify({t:'collect',id:res.id}));
  const col=await waitFor(c0,m=>m.t==='collected');
  ok('collect after gather timer',!!col);
  ok('resources have rare flag',rm.resources.every(r=>typeof r.rare==='boolean'));
  clients.forEach(c=>c.ws.close());srv.kill();
  console.log(pass+'/'+(pass+fail)+' PASS');
  process.exit(fail?1:0);
})().catch(e=>{console.error(e);srv.kill();process.exit(1);});
