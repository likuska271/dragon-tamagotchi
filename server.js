'use strict';
const http=require('http'),fs=require('fs'),path=require('path');
const {WebSocketServer}=require('ws');
const PORT=process.env.PORT||8080, ROOT=__dirname;
const LOCATIONS=['room','city','market','forest','cave','sky'];
const DANGEROUS=new Set(['forest','cave','sky']);
const MOB_TYPES={forest:['rat','boar','wolf'],cave:['bat','rat','golem'],sky:['harpy','wolf','golem']};
const RES_TYPES={forest:['herb','mushroom','flower'],cave:['crystal','mushroom','herb'],sky:['crystal','flower','herb']};
let nextId=1,nextRoom=1;
const clients=new Map(); // ws -> player
const chats={}; LOCATIONS.forEach(l=>chats[l]=[]);
const rooms=new Map(); // roomId -> {id,loc,players:Set,mobs:[],resources:[]}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.webp':'image/webp','.png':'image/png','.css':'text/css','.json':'application/json','.md':'text/plain; charset=utf-8'};
const server=http.createServer((req,res)=>{
  let url=decodeURIComponent((req.url||'/').split('?')[0]);
  if(url==='/health'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok');}
  if(url==='/')url='/index.html';
  const file=path.normalize(path.join(ROOT,url));
  if(!file.startsWith(ROOT)||url.includes('node_modules')){res.writeHead(403);return res.end('forbidden');}
  fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end('not found');}
    res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':url.startsWith('/assets/')?'public, max-age=86400':'no-cache'});res.end(data);});
});
const wss=new WebSocketServer({server});
function send(ws,obj){if(ws.readyState===1)ws.send(JSON.stringify(obj));}
function clean(s,n){return String(s||'').replace(/[<>&"]/g,'').trim().slice(0,n);}
function presence(loc){return [...clients.values()].filter(p=>p.loc===loc).map(p=>({id:p.id,nick:p.nick,level:p.level,dragon:p.dragonColor}));}
function broadcastLoc(loc,obj){for(const [ws,p] of clients)if(p.loc===loc)send(ws,obj);}
function broadcastPresence(loc){broadcastLoc(loc,{t:'presence',loc,players:presence(loc)});}
function spawnMob(loc){const types=MOB_TYPES[loc];return{id:'m'+(nextId++),type:types[Math.floor(Math.random()*types.length)],x:80+Math.random()*1440,y:70+Math.random()*660,vx:0,vy:0,tx:0,ty:0,change:0};}
const GATHER_TIME={herb:3,mushroom:4,flower:5,crystal:7};
function spawnRes(loc){const types=RES_TYPES[loc];const type=types[Math.floor(Math.random()*types.length)];
  const rare=Math.random()<0.16; // a really cool flower: rarer and much slower to gather
  return{id:'r'+(nextId++),type,rare,x:60+Math.random()*1480,y:60+Math.random()*680};}
function makeRoom(loc){const room={id:loc+'-'+(nextRoom++),loc,players:new Set(),mobs:[],resources:[]};
  for(let i=0;i<8;i++)room.mobs.push(spawnMob(loc)); // bigger world, more life in it
  for(let i=0;i<14;i++)room.resources.push(spawnRes(loc));
  rooms.set(room.id,room);return room;}
function assignRoom(player){
  leaveRoom(player);
  if(!DANGEROUS.has(player.loc)){player.room=null;return null;}
  let open=[...rooms.values()].filter(r=>r.loc===player.loc&&r.players.size<5);
  let room=open.length?open[Math.floor(Math.random()*open.length)]:makeRoom(player.loc);
  room.players.add(player.id);player.room=room.id;return room;
}
function leaveRoom(player){if(player.room&&rooms.has(player.room)){const r=rooms.get(player.room);r.players.delete(player.id);if(r.players.size===0)rooms.delete(r.id);}player.room=null;}
function roomState(room){return{t:'room',room:room.id,loc:room.loc,mobs:room.mobs,resources:room.resources,
  players:[...clients.values()].filter(p=>p.room===room.id).map(p=>({id:p.id,nick:p.nick,x:p.x,y:p.y,dragon:p.dragonColor,level:p.level}))};}
function broadcastRoom(room){for(const [ws,p] of clients)if(p.room===room.id)send(ws,roomState(room));}
setInterval(()=>{ // wander mobs, broadcast interactive rooms
  for(const room of rooms.values()){
    for(const m of room.mobs){m.change-=100;
      if(m.change<=0){m.tx=60+Math.random()*1480;m.ty=60+Math.random()*680;m.change=2000+Math.random()*3000;}
      const dx=m.tx-m.x,dy=m.ty-m.y,d=Math.hypot(dx,dy)||1,sp=room.loc==='sky'?1.35:1.1; // calm wandering across the bigger world
      if(d>4){m.x+=dx/d*sp*2.2;m.y+=dy/d*sp*2.2;}}
    if(room.players.size)broadcastRoom(room);
  }
},100);
wss.on('connection',ws=>{
  const player={id:'p'+(nextId++),nick:'Всадник',level:1,dragonColor:'green',loc:'room',room:null,x:800,y:400,lastChat:0};
  clients.set(ws,player);
  send(ws,{t:'welcome',id:player.id});
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw);}catch(e){return;}
    if(m.t==='hello'){player.nick=clean(m.nick,24)||'Всадник';player.level=Math.max(1,Math.min(99,m.level|0||1));player.dragonColor=clean(m.dragonColor,20)||'green';}
    else if(m.t==='loc'&&LOCATIONS.includes(m.loc)){
      const old=player.loc;player.loc=m.loc;player.x=800;player.y=400;
      const room=assignRoom(player);
      send(ws,{t:'loc',loc:player.loc,room:room?room.id:null,chat:chats[player.loc],players:presence(player.loc)});
      if(room)send(ws,roomState(room));
      broadcastPresence(old);broadcastPresence(player.loc);
    }
    else if(m.t==='chat'){const now=Date.now();if(now-player.lastChat<400)return;player.lastChat=now;
      const text=clean(m.text,240);if(!text)return;
      const msg={nick:player.nick,text,time:new Date().toISOString(),loc:player.loc};
      chats[player.loc].push(msg);if(chats[player.loc].length>50)chats[player.loc].shift();
      broadcastLoc(player.loc,{t:'chat',msg});}
    else if(m.t==='pos'&&player.room){player.x=Math.max(10,Math.min(1590,+m.x||800));player.y=Math.max(10,Math.min(790,+m.y||400));}
    else if(m.t==='gather'&&player.room){player.gather={id:m.id,at:Date.now()};}
    else if(m.t==='collect'&&player.room&&rooms.has(player.room)){const room=rooms.get(player.room);
      const i=room.resources.findIndex(r=>r.id===m.id);if(i>=0){const r=room.resources[i];
        const need=(GATHER_TIME[r.type]||4)*(r.rare?2.6:1)*1000;
        const waited=player.gather&&player.gather.id===r.id?Date.now()-player.gather.at:0;
        if(Math.hypot(r.x-player.x,r.y-player.y)<95&&waited>=need*0.88){
          room.resources.splice(i,1);room.resources.push(spawnRes(room.loc));player.gather=null;
          send(ws,{t:'collected',kind:r.type,rare:r.rare,n:r.rare?2:1});broadcastRoom(room);}}}
    else if(m.t==='kill'&&player.room&&rooms.has(player.room)){const room=rooms.get(player.room);
      const i=room.mobs.findIndex(x=>x.id===m.id);if(i>=0){room.mobs.splice(i,1);
        setTimeout(()=>{if(rooms.has(room.id)){room.mobs.push(spawnMob(room.loc));broadcastRoom(room);}},4000);
        broadcastRoom(room);}}
  });
  ws.on('close',()=>{const loc=player.loc;leaveRoom(player);clients.delete(ws);broadcastPresence(loc);});
});
server.listen(PORT,'0.0.0.0',()=>console.log('Dragon Tamagotchi on '+PORT));
