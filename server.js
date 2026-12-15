'use strict';
const http=require('http'),fs=require('fs'),path=require('path');
const {WebSocketServer}=require('ws');
const PORT=process.env.PORT||8080, ROOT=__dirname;
const LOCATIONS=['room','yard','city','tavern','market','forest','forest2','forest3','cave','dungeon1','dungeon2','dungeon3','sky'];
const SKY_DRAGON_LEVEL=10; // the crag is reached by riding the dragon; a small dragon cannot be ridden
const DANGEROUS=new Set(['forest','forest2','forest3','cave','dungeon1','dungeon2','dungeon3','sky']);
// Entrance spawns, same table as the client: a rider appears on the
// interactive map beside the entrance they came from (from the city
// by the city entrance, back from the deep forest by the deeper
// path, and so on), outside the exit circle so they do not walk
// straight back by accident.
const ENTRANCE_SPAWNS={
 forest:{city:[296,800],forest2:[2904,500],cave:[2720,1160],sky:[1460,196]},
 forest2:{forest:[296,650],forest3:[2880,650]},
 forest3:{forest2:[296,980]},
 cave:{forest:[330,560],dungeon1:[2820,760]},
 dungeon1:{cave:[296,940],dungeon2:[2904,940]},
 dungeon2:{dungeon1:[296,940],dungeon3:[2904,940]},
 dungeon3:{dungeon2:[296,940]},
 sky:{forest:[1460,1404]}};
function entranceSpawn(to,from){
  const table=ENTRANCE_SPAWNS[to];if(!table)return[1600,800];
  return table[from]||Object.values(table)[0];}
// Home and backyard are private: only yours, no other riders there.
// Interactive rooms of up to five exist only on the dangerous
// locations above (forest, cave, dungeon floors, sky crag).
const PRIVATE_LOCS=new Set(['room','yard']);
// Deeper forest and deeper dungeon floors: stronger creatures, better loot.
const LOC_DEPTH={forest:1,forest2:2,forest3:3,cave:1,dungeon1:2,dungeon2:3,dungeon3:4,sky:2};
// no beasts underground: the cave and dungeon are skeletons and monsters only
const MOB_TYPES={forest:['rat','boar','wolf'],forest2:['boar','wolf','spikyTurtle','golem'],
  forest3:['wolf','spikyTurtle','harpy','wolf'],cave:['imp','skeleton','bat'],
  dungeon1:['skeleton','imp','skeleton','ghoul'],
  dungeon2:['skeleton','skeletonMage','imp','ghoul','wraith'],
  dungeon3:['skeletonMage','ghoul','wraith','boneKnight','skeleton'],
  sky:['harpy','wolf','golem']};
const RES_TYPES={forest:['herb','mushroom','flower'],forest2:['mushroom','herb','crystal','flower'],
  forest3:['rareHerb','flower','mushroom','rareHerb'],cave:['crystal','mushroom','herb'],
  dungeon1:['crystal','mushroom','herb'],dungeon2:['crystal','crystal','mushroom'],
  dungeon3:['crystal','crystal','flower','mushroom'],sky:['crystal','flower','herb']};
// Dungeon labyrinth walls (same layout the client draws and collides with):
// stone walls with door gaps left/right, stairs down at the far end.
const WORLD_W=3200,WORLD_H=1600; // interactive map twice as big again: room to spread out
const DUNGEON_WALLS=[[772,0,56,1240],[1572,360,56,1240],[2372,0,56,1240],[0,772,500,56],[1100,772,472,56],[1628,772,472,56],[2700,772,500,56],[360,240,56,360],[1160,1120,56,360],[1960,160,56,360],[2800,1120,56,360],[240,360,400,48],[1040,1240,400,48],[1840,360,400,48],[2640,1240,400,48],[1240,240,48,360],[2040,1000,48,360],[440,1120,360,48],[2400,240,360,48]];
const isDungeon=loc=>loc&&loc.startsWith('dungeon');
function inWall(x,y,pad){pad=pad||0;return DUNGEON_WALLS.some(w=>x>w[0]-pad&&x<w[0]+w[2]+pad&&y>w[1]-pad&&y<w[1]+w[3]+pad);}
// Solid things on the location pictures, same ellipses as the client:
// pond and tree crowns in the forest, rocks and pools in
// the cave, pink trees on the sky crag. Creatures and
// resources never spawn inside them and creatures walk around them.
const MAP_OBSTACLES={
 forest:[[2100,1380,400,300],[700,120,270,140],[1250,90,210,120],[1850,120,230,140],[2500,190,340,200],[930,390,300,190],[860,710,230,240],[1890,790,230,170],[2180,390,260,170],[2520,800,210,175],[150,1030,240,190],[320,1410,320,220],[1280,1350,300,260],[2750,1520,240,150],[100,170,220,180]],
 forest2:[[420,180,260,150],[1050,180,300,160],[1750,170,280,150],[2450,200,320,170],[3050,180,240,150],[250,1250,280,180],[900,1400,320,170],[1550,1280,280,180],[2200,1380,330,180],[2900,1300,300,190],[650,1050,220,140],[2050,1020,230,150],[1350,330,210,130],[2750,980,210,140]],
 forest3:[[350,220,300,180],[950,180,330,190],[1600,240,340,200],[2250,190,330,190],[2900,250,300,180],[600,620,240,150],[1250,560,260,150],[1950,620,250,150],[2600,560,240,150],[300,1420,300,160],[1000,1480,330,150],[1750,1450,320,160],[2450,1480,330,150],[3050,1400,260,160],[1550,820,220,130]],
 cave:[[470,760,95,64],[760,930,110,72],[1180,330,105,70],[1720,300,95,65],[1900,560,120,78],[1320,1240,100,68],[1980,1280,105,70],[2520,850,110,72],[980,620,55,70],[1500,760,55,70],[2250,980,55,70],[2860,900,50,64],[1424,360,176,120],[1648,1304,176,120]],
 sky:[[940,620,150,150],[1080,760,170,170],[1360,560,180,180],[1440,700,130,130],[1420,900,160,160],[1200,1080,190,190],[2780,660,180,180],[2720,1020,200,200],[760,820,130,130],[720,980,90,130],[820,1280,100,150],[1050,1320,130,170],[1520,940,100,140]]};
function mapObstaclesSrv(locId){
  if(locId==='forest'||locId==='forest2'||locId==='forest3')return MAP_OBSTACLES[locId];
  if(locId==='cave')return MAP_OBSTACLES.cave; // dungeon floors keep their stone labyrinth walls
  if(locId==='sky')return MAP_OBSTACLES.sky;
  return [];}
// The grey rock around the pale cave passage is wall, not floor:
// you walk only on the pale stone passage and in the two pool
// chambers. Same corridor on the server, so creatures and finds
// stay on the passage too.
const CAVE_PATH=[[[80,500],[350,720],[600,980],[900,1040],[1120,900],[1300,860],[1550,930],[1850,1020],[2150,1060],[2500,1020],[2800,840],[3044,640]],145];
const CAVE_BRANCHES=[[[[1120,900],[1250,560],[1424,430]],125],[[[1950,1040],[1750,1180],[1648,1240]],125]];
const CAVE_CHAMBERS=[[1424,360,300,205],[1648,1304,300,205]];
function caveSegDist(x,y,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy||1;
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/len2));
  const px=a[0]+dx*t,py=a[1]+dy*t;
  return{d:Math.hypot(x-px,y-py),px,py};}
function caveWalkable(x,y,pad){
  pad=pad||0;
  for(const [pts,r] of [CAVE_PATH,...CAVE_BRANCHES])
    for(let i=0;i<pts.length-1;i++)
      if(caveSegDist(x,y,pts[i],pts[i+1]).d<=r-pad)return true;
  return CAVE_CHAMBERS.some(ch=>{
    const dx=(x-ch[0])/(ch[2]-pad),dy=(y-ch[1])/(ch[3]-pad);
    return dx*dx+dy*dy<=1;});}
function caveNearestWalkable(x,y,pad){
  pad=pad||0;let best=null,bestOver=1e18;
  for(const [pts,r] of [CAVE_PATH,...CAVE_BRANCHES])
    for(let i=0;i<pts.length-1;i++){
      const s=caveSegDist(x,y,pts[i],pts[i+1]),over=s.d-(r-pad);
      if(over<bestOver){bestOver=over;
        const k=s.d>0.01?(r-pad)/s.d:0;
        best={x:s.px+(x-s.px)*k,y:s.py+(y-s.py)*k};}}
  for(const ch of CAVE_CHAMBERS){
    const dx=(x-ch[0])/(ch[2]-pad),dy=(y-ch[1])/(ch[3]-pad),q=Math.sqrt(dx*dx+dy*dy)||1;
    const bx=ch[0]+(x-ch[0])/q,by=ch[1]+(y-ch[1])/q,over=Math.hypot(x-bx,y-by);
    if(over<bestOver){bestOver=over;best={x:bx,y:by};}}
  return best;}
const CAVE_WALLS=[[250,80,560,150],[1050,50,650,130],[2050,60,720,150],[2980,110,430,220],[70,1240,340,340],[480,1510,680,170],[1300,1540,720,150],[2380,1510,780,190],[3060,1300,340,320],[50,930,140,250],[3160,930,170,270]]; // dark cave walls, same as client
const DUNGEON_PROPS=[[300,320,240],[620,1280,170],[1050,320,180],[1450,1400,260],[1850,320,220],[2250,1280,170],[2650,340,180],[3050,1280,240]]; // x,y,width; rocks by the walls
function inEllipse(x,y,e,pad){const dx=(x-e[0])/(e[2]+pad),dy=(y-e[1])/(e[3]+pad);return dx*dx+dy*dy<1;}
function inMapObstacle(locId,x,y,pad){pad=pad||0;
  if(locId==='cave'&&!caveWalkable(x,y,pad))return true; // grey cave walls: nothing spawns in them
  if(locId==='cave'&&CAVE_WALLS.some(w=>inEllipse(x,y,w,pad)))return true;
  if(isDungeon(locId)&&DUNGEON_PROPS.some(pr=>inEllipse(x,y,[pr[0],pr[1],pr[2]*0.42,42],pad)))return true;
  return mapObstaclesSrv(locId).some(o=>inEllipse(x,y,o,pad));}
// Movement collision is only the trunk/base (pond and pools whole):
// trees, rocks and crystals are a second layer you can walk behind,
// same solid ellipses as the client. Spawning still avoids crowns.
function obstacleKindSrv(locId,i){
  if(locId==='forest')return i===0?'pond':'tree';
  if(locId==='forest2'||locId==='forest3')return 'tree';
  if(locId==='cave')return i>=12?'pool':'rock'; // no decorative crystals
  if(locId==='sky')return 'sakura';
  return 'rock';}
function inMapSolid(locId,x,y,pad){pad=pad||0;
  if(locId==='cave'&&!caveWalkable(x,y,pad))return true; // grey cave walls are not walkable
  if(locId==='cave'&&CAVE_WALLS.some(w=>inEllipse(x,y,w,pad)))return true; // dark cave walls solid
  if(isDungeon(locId)&&DUNGEON_PROPS.some(pr=>inEllipse(x,y,[pr[0],pr[1],pr[2]*0.42,42],pad)))return true; // dungeon rocks solid whole
  return mapObstaclesSrv(locId).some((o,i)=>{
    const kind=obstacleKindSrv(locId,i);
    // cave rocks solid whole: walk around them, never fade
    const e=(kind==='pond'||kind==='pool'||locId==='cave')?o:[o[0],o[1]+o[3]*0.95,Math.min(58,o[2]*0.24),30]; // visible trunk base, same as client
    return inEllipse(x,y,e,pad);});}

let nextId=1,nextRoom=1;
const clients=new Map(); // ws -> player
// One world chat for everyone, wherever they are. Each message carries
// the author's location, and the history is sent on every location
// change so it survives moving between locations.
const worldChat=[];
const rooms=new Map(); // roomId -> {id,loc,players:Set,mobs:[],resources:[]}
const battles=new Map(); // battleId -> shared co-op battle session
const MIME={'.html':'text/html; charset=utf-8','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.svg':'image/svg+xml','.avif':'image/avif','.ico':'image/x-icon','.bmp':'image/bmp'};
// Pictures are served dynamically from the assets folder: ANY image file
// dropped into assets/ is reachable at /assets/<name> with no whitelist
// of names to update, so a newly added picture can never 404 just
// because the server did not know about it. Safety: only image files
// physically inside assets/ (realpath-checked, so ../ and symlinks
// cannot escape), and outside assets only index.html is public.
const ASSETS=path.join(ROOT,'assets');
function serveFile(res,file,cache){
  fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end('not found');}
    res.writeHead(200,{'Content-Type':MIME[path.extname(file).toLowerCase()]||'application/octet-stream','Cache-Control':cache});res.end(data);});
}
const server=http.createServer((req,res)=>{
  let url;
  try{url=decodeURIComponent((req.url||'/').split('?')[0]);}
  catch(e){res.writeHead(400);return res.end('bad request');}
  if(url==='/health'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok');}
  if(url==='/'||url==='/index.html')return serveFile(res,path.join(ROOT,'index.html'),'no-cache');
  if(url.startsWith('/assets/')){
    const rel=url.slice('/assets/'.length);
    if(!rel||rel.includes('\\')||rel.includes('\0')||!MIME[path.extname(rel).toLowerCase()]||path.extname(rel).toLowerCase()==='.html'){
      res.writeHead(404);return res.end('not found');}
    const file=path.resolve(ASSETS,rel);
    if(file!==ASSETS&&!file.startsWith(ASSETS+path.sep)){res.writeHead(403);return res.end('forbidden');}
    return fs.realpath(file,(e,real)=>{
      if(e){res.writeHead(404);return res.end('not found');}
      fs.realpath(ASSETS,(e2,realAssets)=>{
        if(e2||(real!==realAssets&&!real.startsWith(realAssets+path.sep))){res.writeHead(403);return res.end('forbidden');}
        fs.stat(real,(e3,st)=>{
          if(e3||!st.isFile()){res.writeHead(404);return res.end('not found');}
          serveFile(res,real,'public, max-age=86400');
        });
      });
    });
  }
  res.writeHead(404);return res.end('not found');
});
const wss=new WebSocketServer({server});
function send(ws,obj){if(ws.readyState===1)ws.send(JSON.stringify(obj));}
function clean(s,n){return String(s||'').replace(/[<>&"]/g,'').trim().slice(0,n);}
// Rider profile pages: appearance, dragon and worn gear are shared with
// everyone online, strictly whitelisted/clamped so a client cannot inject
// markup or absurd values into other players' profile windows.
const DRAGON_IDS=['red','blue','green','yellow','purple','brown','white','black','gold','silver'];
const ARMOR_KEYS=['helmet','armor','pants','gloves','boots','bracers'];
const RING_KINDS=['ember','leaf','stone','wind','luck','heart'];
const DRAGON_GEAR=['нагрудник','седло']; // wing ribbons removed
function clampInt(v,a,b){v=v|0;return Math.max(a,Math.min(b,v));}
function cleanProfile(m,player){
  player.nick=clean(m.nick,24)||'Всадник';
  player.level=clampInt(m.level||1,1,99);
  player.dragonColor=DRAGON_IDS.includes(m.dragonColor)?m.dragonColor:'green';
  player.dragonLevel=clampInt(m.dragonLevel||1,1,99);
  const app=m.app||{};
  player.app={gender:app.gender==='boy'?'boy':'girl',hair:clampInt(app.hair,0,3),
    color:clampInt(app.color,0,8),face:0};
  player.armor={};ARMOR_KEYS.forEach(k=>{if(m.armor&&m.armor[k])player.armor[k]=true;});
  // exact worn pieces (slot + tier 1-3) so profiles show the real item pictures
  player.gear={};ARMOR_KEYS.forEach(k=>{const id=m.gear&&m.gear[k];
    if(typeof id==='string'&&new RegExp('^'+k+'[123]$').test(id)){player.gear[k]=id;player.armor[k]=true;}});
  player.sword=!!m.sword;player.swordPlus=clampInt(m.swordPlus,0,3);
  player.shield=clampInt(m.shield,0,3);
  player.rings=(Array.isArray(m.rings)?m.rings:[]).slice(0,3)
    .map(r=>r&&RING_KINDS.includes(r.kind)?{kind:r.kind,tier:clampInt(r.tier||1,1,3)}:null);
  while(player.rings.length<3)player.rings.push(null);
  player.dragonGear=(Array.isArray(m.dragonGear)?m.dragonGear:[]).filter(k=>DRAGON_GEAR.includes(k));
  player.luck=clampInt(m.luck,0,9);
}
function publicPlayer(p){return{id:p.id,nick:p.nick,level:p.level,loc:p.loc,
  dragon:p.dragonColor,dragonLevel:p.dragonLevel,app:p.app,armor:p.armor,gear:p.gear||{},
  sword:p.sword,swordPlus:p.swordPlus||0,shield:p.shield,rings:p.rings,dragonGear:p.dragonGear};}
// who is online at all, on any location, for the online window
function presence(){return [...clients.values()].map(publicPlayer);}
function broadcastAll(obj){for(const ws of clients.keys())send(ws,obj);}
function broadcastPresence(){const obj={t:'presence',players:presence()};
  for(const ws of clients.keys())send(ws,obj);}
// Victory and loot are announced to the whole world in world chat:
// everyone sees which rider won, over which creature, and what
// dropped. The line stays in world chat history like any message.
// Structured fields, so each client renders it in its own language.
const MOB_TYPE_IDS=['rat','boar','wolf','bat','golem','harpy','skeleton','skeletonMage','imp','ghoul','wraith','boneKnight','spikyTurtle'];
function cleanLootDescriptor(loot){
  if(!loot||typeof loot!=='object')return null;
  if(loot.kind==='ring'&&loot.ring&&RING_KINDS.includes(loot.ring.kind))
    return{kind:'ring',ring:{kind:loot.ring.kind,tier:clampInt(loot.ring.tier||1,1,3)}};
  if(loot.kind==='shield'&&loot.shield)
    return{kind:'shield',shield:{tier:clampInt(loot.shield.tier||1,1,3)}};
  if(loot.kind==='find'&&['herb','mushroom','flower','crystal'].includes(loot.find))
    return{kind:'find',find:loot.find};
  return null;
}
function announceLootWorld(nick,loc,fields){
  const msg={id:'c'+(nextId++),nick,loc:LOCATIONS.includes(loc)?loc:'forest',
    time:new Date().toISOString(),kind:'loot',
    mobType:MOB_TYPE_IDS.includes(fields.mobType)?fields.mobType:null,
    chest:!!fields.chest,
    meat:clampInt(fields.meat||0,0,99),coins:clampInt(fields.coins||0,0,9999),
    crystals:clampInt(fields.crystals||0,0,99),
    loot:cleanLootDescriptor(fields.loot),
    trophy:['ratTail','boarTusk','wolfFang','claw'].includes(fields.trophy)?fields.trophy:null};
  worldChat.push(msg);if(worldChat.length>100)worldChat.shift();
  broadcastAll({t:'chat',msg});
  return msg;
}
// The interactive world is 3200x1600, split into an 8x4 grid of home zones.
// Each mob lives and wanders in its own zone, so mobs stay spread over the
// whole map instead of drifting together into the middle.
function zonePoint(zone){const col=zone%8,row=Math.floor(zone/8);
  return{x:col*400+50+Math.random()*300,y:row*400+50+Math.random()*300};}
const MOB_SPAWN_MIN_DIST=260; // a mob never appears on or right next to a rider
const MOB_SPAWN_WARN_MS=3500; // warning sign/circle on the map before the mob appears
function minDistTo(p,points){return points&&points.length?Math.min(...points.map(q=>Math.hypot(q.x-p.x,q.y-p.y))):1e9;}
// Pick a spawn spot in the mob's home zone, always at least MOB_SPAWN_MIN_DIST
// from every rider. Usually far away; rarely (15%) just past the minimum, so
// it can appear nearby-but-not-point-blank, visible on the map with its ring.
// Returns null when no spot in the zone is far enough right now.
function caveRandomPoint(){
  const all=[CAVE_PATH,...CAVE_BRANCHES];
  const [pts,r]=all[Math.floor(Math.random()*all.length)];
  const i=Math.floor(Math.random()*(pts.length-1)),t=Math.random();
  const x=pts[i][0]+(pts[i+1][0]-pts[i][0])*t+(Math.random()-0.5)*r;
  const y=pts[i][1]+(pts[i+1][1]-pts[i][1])*t+(Math.random()-0.5)*r;
  return{x:Math.max(40,Math.min(3160,x)),y:Math.max(40,Math.min(1560,y))};}
function chooseSpawnPoint(zone,avoid,loc){
  const allowed=[];
  if(loc==='cave'){ // creatures live on the pale passage, never in the grey walls
    for(let i=0;i<160;i++){const p=caveRandomPoint();
      if(inMapObstacle(loc,p.x,p.y,42))continue;
      const d=minDistTo(p,avoid);
      if(d>=MOB_SPAWN_MIN_DIST)allowed.push({p,d});}
    if(allowed.length){allowed.sort((a,b)=>b.d-a.d);
      return allowed[0].p;} // most isolated spot: cave creatures never sit on each other
    return null;}
  for(let i=0;i<120;i++){const p=zonePoint(zone);if(isDungeon(loc)&&inWall(p.x,p.y,42))continue;if(inMapObstacle(loc,p.x,p.y,42))continue;const d=minDistTo(p,avoid);
    if(d>=MOB_SPAWN_MIN_DIST)allowed.push({p,d});}
  if(!allowed.length){ // home zone is all pond / tree crowns right now:
    // fall back to any free spot on the map, still far from riders
    for(let i=0;i<200;i++){const p={x:60+Math.random()*3080,y:60+Math.random()*1480};
      if(isDungeon(loc)&&inWall(p.x,p.y,42))continue;
      if(inMapObstacle(loc,p.x,p.y,42))continue;
      const d=minDistTo(p,avoid);if(d>=MOB_SPAWN_MIN_DIST)allowed.push({p,d});}}
  if(!allowed.length)return null;
  allowed.sort((a,b)=>a.d-b.d);
  if(Math.random()<0.15){const near=allowed.filter(a=>a.d<MOB_SPAWN_MIN_DIST+140);
    if(near.length)return near[Math.floor(Math.random()*near.length)].p;}
  const far=allowed.slice(Math.floor(allowed.length/2));
  return far[Math.floor(Math.random()*far.length)].p;
}
function spawnMob(loc,zone,avoid,point,type){const types=MOB_TYPES[loc];
  const p=point||chooseSpawnPoint(zone,avoid,loc);if(!p)return null;
  let t=zonePoint(zone);for(let i=0;i<40&&((isDungeon(loc)&&inWall(t.x,t.y,42))||inMapObstacle(loc,t.x,t.y,42));i++)t=zonePoint(zone);
  return{id:'m'+(nextId++),type:type||types[Math.floor(Math.random()*types.length)],zone,x:p.x,y:p.y,vx:0,vy:0,tx:p.x,ty:p.y,change:2600,spawnAt:Date.now()};} // stands a moment where it appeared
function roomPlayerPoints(room){return [...clients.values()].filter(p=>p.room===room.id).map(p=>({x:p.x,y:p.y}));}
// Respawn is never sudden: first a warning sign/circle shows on the map for a
// few seconds at the exact spot, then the mob appears there with an effect.
// If a rider walks close to the warning spot meanwhile, it is postponed and
// a new far spot is chosen instead of spawning on the rider.
function scheduleMobRespawn(room,zone,delay,guard){ // guard: skeleton post at the dungeon passage
  setTimeout(()=>{
    if(!rooms.has(room.id))return;
    const types=MOB_TYPES[room.loc];
    const type=guard?guard.type:types[Math.floor(Math.random()*types.length)];
    const point=guard?{x:guard.x,y:guard.y}:chooseSpawnPoint(zone,[...roomPlayerPoints(room),...room.mobs],room.loc);
    if(!point){scheduleMobRespawn(room,zone,3000,guard);return;} // riders everywhere in the zone: wait
    const warn={id:'w'+(nextId++),zone,type,x:point.x,y:point.y,at:Date.now(),inMs:MOB_SPAWN_WARN_MS};
    room.warnings.push(warn);broadcastRoom(room);
    setTimeout(()=>{
      if(!rooms.has(room.id))return;
      room.warnings=room.warnings.filter(w=>w.id!==warn.id);
      if(minDistTo(point,roomPlayerPoints(room))<MOB_SPAWN_MIN_DIST){
        broadcastRoom(room);scheduleMobRespawn(room,zone,2000,guard);return;}
      const mob=spawnMob(room.loc,zone,null,point,type);
      if(mob){if(guard){mob.guard=guard;mob.tx=guard.x;mob.ty=guard.y;}room.mobs.push(mob);}
      broadcastRoom(room);
    },MOB_SPAWN_WARN_MS);
  },delay);
}
const GATHER_TIME={herb:3,mushroom:4,flower:5,crystal:7,rareHerb:6};
const RES_MAX=10; // bigger map, still scarce: not a carpet
function spawnRes(loc,existing){const types=RES_TYPES[loc];const type=types[Math.floor(Math.random()*types.length)];
  const rare=Math.random()<0.16+((LOC_DEPTH[loc]||1)-1)*0.07; // deeper: rare finds more often, slower to gather
  // spread resources out too: of several random spots keep the one farthest
  // from the resources already on the map
  let best=null,bestDist=-1;
  for(let i=0;i<160;i++){const p=loc==='cave'?caveRandomPoint():{x:60+Math.random()*3080,y:60+Math.random()*1480};
    if(isDungeon(loc)&&inWall(p.x,p.y,46))continue;
    if(inMapObstacle(loc,p.x,p.y,46))continue; // never inside the pond or a tree crown
    const d=existing&&existing.length?Math.min(...existing.map(r=>Math.hypot(r.x-p.x,r.y-p.y))):1e9;
    if(d>bestDist){bestDist=d;best=p;}}
  if(!best)best=loc==='cave'?{x:900,y:1040}:{x:1600,y:800};
  return{id:'r'+(nextId++),type,rare,x:best.x,y:best.y};}

// Dungeon chests are extremely rare: most floors have none, sometimes
// one, rarely two, hidden in far corners of the labyrinth. They never
// respawn in the same room, and a rider who opened one cannot open
// another for a long while, so chests cannot be farmed run after run.
const CHEST_SPOTS=[[300,220],[1400,220],[2200,1440],[2960,220],[300,1440],[1400,1440],[2200,220],[2960,1440],[960,600],[1760,1120],[2560,600]];
const CHEST_CHANCE={dungeon1:[0.72,0.23],dungeon2:[0.65,0.28],dungeon3:[0.58,0.32]}; // [none, one], rest = two
const CHEST_COOLDOWN_MS=30*60*1000;
const chestOpenedAt=new Map(); // nick -> time of last opened chest
function rollChests(loc){
  if(!isDungeon(loc))return[];
  const [pNone,pOne]=CHEST_CHANCE[loc]||[0.7,0.25],roll=Math.random();
  const n=roll<pNone?0:roll<pNone+pOne?1:2;
  const spots=[...CHEST_SPOTS].sort(()=>Math.random()-0.5).slice(0,n);
  return spots.map(([x,y])=>({id:'ch'+(nextId++),x,y,opened:false}));
}
function openChest(player,id){
  const room=player.room&&rooms.get(player.room);
  const chest=room&&(room.chests||[]).find(c=>c.id===id);
  if(!chest)return;
  if(chest.opened){sendToPlayer(player,{t:'chestLoot',id,already:true});return;}
  if(Math.hypot(chest.x-player.x,chest.y-player.y)>120){sendToPlayer(player,{t:'chestLoot',id,far:true});return;}
  const last=chestOpenedAt.get(player.nick)||0;
  if(Date.now()-last<CHEST_COOLDOWN_MS){sendToPlayer(player,{t:'chestLoot',id,cooldown:true});return;}
  chest.opened=true;chestOpenedAt.set(player.nick,Date.now());
  const depth=LOC_DEPTH[room.loc]||2;
  if(Math.random()<0.12){sendToPlayer(player,{t:'chestLoot',id,empty:true});
    announceLootWorld(player.nick,room.loc,{chest:true});
    broadcastRoom(room);return;}
  const loot=Math.random()<0.55?rollBattleLoot('boneKnight',player.luck,depth+1):null;
  const chestCoins=Math.round((35+Math.random()*45)*(1+(depth-2)*0.6));
  const chestMeat=Math.random()<0.6?2:0,chestCrystals=1+(Math.random()<0.4?1:0);
  sendToPlayer(player,{t:'chestLoot',id,
    coins:chestCoins,meat:chestMeat,crystals:chestCrystals,loot});
  announceLootWorld(player.nick,room.loc,{chest:true,coins:chestCoins,
    meat:chestMeat,crystals:chestCrystals,loot});
  broadcastRoom(room);
}
// Skeleton guards hold the passage to the next dungeon floor: you
// cannot slip through the dungeon without facing them.
const DUNGEON_GUARDS={dungeon1:[{x:2920,y:900,type:'skeleton'},{x:2920,y:1040,type:'skeleton'}],
  dungeon2:[{x:2920,y:900,type:'skeleton'},{x:2920,y:1040,type:'skeletonMage'}],
  dungeon3:[{x:2920,y:900,type:'skeletonMage'},{x:2920,y:1040,type:'boneKnight'}]};
function makeRoom(loc,avoid){const room={id:loc+'-'+(nextRoom++),loc,players:new Set(),mobs:[],resources:[],warnings:[],chests:rollChests(loc),drops:[]};
  const mobCount=isDungeon(loc)?20:loc==='cave'?10:16; // cave passage is narrow: fewer creatures, spread along it
  for(let i=0;i<mobCount;i++){const mob=spawnMob(loc,i%32,[...(avoid||[]),...room.mobs]);if(mob)room.mobs.push(mob);} // spread out, never on the entering rider or each other
  for(const g of DUNGEON_GUARDS[loc]||[]){const mob=spawnMob(loc,31,null,{x:g.x,y:g.y},g.type);
    if(mob){mob.guard=g;mob.tx=g.x;mob.ty=g.y;room.mobs.push(mob);}}
  for(let i=0;i<RES_MAX;i++)room.resources.push(spawnRes(loc,room.resources));
  rooms.set(room.id,room);return room;}
// Entering a dangerous location also never drops you on top of a mob:
// you appear beside the entrance you came from, and only if a mob is
// camping that exact spot do you step a little aside from the
// entrance, still right by it, never across the map.
function chooseEntryPoint(room,pref){
  if(!pref)pref=isDungeon(room.loc)?{x:240,y:940}:
    (room.loc==='forest2'||room.loc==='forest3')?{x:280,y:800}:{x:1600,y:800};
  if(minDistTo(pref,room.mobs)>190&&!inWall(pref.x,pref.y,30)&&!inMapObstacle(room.loc,pref.x,pref.y,30))return pref;
  let best=pref,bestScore=minDistTo(best,room.mobs);
  for(let i=0;i<200;i++){const a=Math.random()*Math.PI*2,r=40+Math.random()*210;
    const p={x:Math.max(60,Math.min(3140,pref.x+Math.cos(a)*r)),
             y:Math.max(60,Math.min(1540,pref.y+Math.sin(a)*r))};
    if(isDungeon(room.loc)&&inWall(p.x,p.y,34))continue;
    if(inMapObstacle(room.loc,p.x,p.y,34))continue;
    const score=minDistTo(p,room.mobs)-Math.hypot(p.x-pref.x,p.y-pref.y)*0.45;
    if(score>bestScore){bestScore=score;best=p;}}
  return best;
}
function assignRoom(player){
  leaveRoom(player);
  if(PRIVATE_LOCS.has(player.loc)||!DANGEROUS.has(player.loc)){player.room=null;return null;}
  let open=[...rooms.values()].filter(r=>r.loc===player.loc&&r.players.size<5);
  // one shared map for everyone (up to five): join the fullest open
  // room, never scatter friends into separate copies of the location
  let room=open.length?open.sort((a,b)=>b.players.size-a.players.size)[0]:makeRoom(player.loc,[{x:player.x,y:player.y}]);
  room.players.add(player.id);player.room=room.id;
  const entry=chooseEntryPoint(room,{x:player.x,y:player.y});player.x=entry.x;player.y=entry.y;
  return room;
}
function leaveRoom(player){if(player.room&&rooms.has(player.room)){const r=rooms.get(player.room);r.players.delete(player.id);if(r.players.size===0)rooms.delete(r.id);}player.room=null;}
// Chase on departure: only a monster whose red ring had already
// touched the rider before they stepped to another location runs
// after them in the first seconds of the road (no road is longer
// than five seconds). Merely close or far monsters never chase,
// and leaving by itself starts no battle.
const CHASE_TOUCH_R=loc=>isDungeon(loc)?98:82; // same as the client's red ring
function startChase(player,seconds){
  player.chaseUntil=0;player.chaseMobIds=null;
  const secs=Math.max(0,Math.min(5,+seconds||0));
  if(!secs||!player.room||!rooms.has(player.room)||player.battleId)return;
  const room=rooms.get(player.room),R=CHASE_TOUCH_R(room.loc);
  const touched=room.mobs.filter(m=>Math.hypot(m.x-player.x,m.y-player.y)<R);
  if(!touched.length)return; // ring never touched: nobody chases
  player.chaseUntil=Date.now()+secs*1000;
  player.chaseMobIds=new Set(touched.map(m=>m.id));
}
function roomState(room){const fighting=new Set();
  for(const b of battles.values())if(b.roomId===room.id)for(const e of b.enemies.values())if(e.hp>0)fighting.add(e.mobId);
  return{t:'room',room:room.id,loc:room.loc,
  mobs:room.mobs.map(m=>({...m,inBattle:fighting.has(m.id),
    aggroLeftMs:m.aggroSince?Math.max(0,2000-(Date.now()-m.aggroSince)):null,
    chasing:[...clients.values()].some(p=>p.room===room.id&&p.chaseUntil>Date.now()&&
      p.chaseMobIds&&p.chaseMobIds.has(m.id))})),
  // ongoing battles on this map, each with its big orange circle around
  // the fighting rider(s) and creatures: everyone in the room sees it
  battles:[...battles.values()].filter(b=>b.roomId===room.id)
    .map(b=>battleCircle(b,room)).filter(Boolean),
  resources:room.resources,warnings:room.warnings||[],chests:room.chests||[],drops:room.drops||[],
  players:[...clients.values()].filter(p=>p.room===room.id).map(p=>({id:p.id,nick:p.nick,x:p.x,y:p.y,dragon:p.dragonColor,level:p.level,app:p.app,armor:p.armor,gear:p.gear||{},sword:p.sword,inBattle:!!p.battleId}))};}
function broadcastRoom(room){for(const [ws,p] of clients)if(p.room===room.id)send(ws,roomState(room));}
// ---------- dropped items on the interactive map ----------
// A rider can drop an item from the bag onto the shared map; it lies
// there as its picture for everyone in the room, anyone can walk up
// and pick it up (first one wins), and world chat says who dropped
// what. Descriptors are strictly whitelisted, like loot.
const DROP_STACK=['meat','eggs','herb','mushroom','flower','crystal','apple','healthJar','ratTail','claw','boarTusk','wolfFang','rareHerb','parcel'];
const GEAR_IDS=[];ARMOR_KEYS.forEach(k=>[1,2,3].forEach(t=>GEAR_IDS.push(k+t)));
function cleanDropItem(item){
  if(!item||typeof item!=='object')return null;
  if(item.kind==='stack'&&DROP_STACK.includes(item.stack))return{kind:'stack',stack:item.stack};
  if(item.kind==='gear'&&GEAR_IDS.includes(item.gear))
    return{kind:'gear',gear:item.gear,dur:clampInt(item.dur==null?100:item.dur,0,100)};
  if(item.kind==='sword')return{kind:'sword',plus:clampInt(item.plus,0,3),
    dur:clampInt(item.dur==null?100:item.dur,0,100)};
  if(item.kind==='shield'&&item.shield)
    return{kind:'shield',shield:{tier:clampInt(item.shield.tier||1,1,3),
      dur:clampInt(item.shield.dur==null?100:item.shield.dur,0,100)}};
  if(item.kind==='ring'&&item.ring&&RING_KINDS.includes(item.ring.kind))
    return{kind:'ring',ring:{kind:item.ring.kind,tier:clampInt(item.ring.tier||1,1,3)}};
  if(item.kind==='dragonGear'&&DRAGON_GEAR.includes(item.dragonGear))
    return{kind:'dragonGear',dragonGear:item.dragonGear};
  return null;
}
function announceDropWorld(player,item){
  const msg={id:'c'+(nextId++),nick:player.nick,loc:player.loc,
    time:new Date().toISOString(),kind:'drop',item};
  worldChat.push(msg);if(worldChat.length>100)worldChat.shift();
  broadcastAll({t:'chat',msg});
}
function dropItem(player,m){
  const room=player.room&&rooms.get(player.room);
  const item=cleanDropItem(m.item);
  if(!room||!item||player.battleId){sendToPlayer(player,{t:'dropError'});return;}
  if((room.drops||[]).length>=60){sendToPlayer(player,{t:'dropError',reason:'full'});return;}
  const now=Date.now();
  player.dropAt=(player.dropAt||[]).filter(t=>now-t<10000);
  if(player.dropAt.length>=10){sendToPlayer(player,{t:'dropError',reason:'fast'});return;}
  player.dropAt.push(now);
  const drop={id:'d'+(nextId++),
    x:Math.round(Math.max(30,Math.min(WORLD_W-30,player.x+34))),
    y:Math.round(Math.max(40,Math.min(WORLD_H-30,player.y+18))),
    item,by:player.nick,byId:player.id,at:now};
  room.drops.push(drop);
  sendToPlayer(player,{t:'dropAccepted',id:drop.id,item});
  announceDropWorld(player,item); // chat history: who dropped what
  broadcastRoom(room);
}
function pickupDrop(player,id){
  const room=player.room&&rooms.get(player.room);
  if(!room||player.battleId)return;
  const i=(room.drops||[]).findIndex(d=>d.id===id);
  if(i<0){sendToPlayer(player,{t:'dropGone',id});return;}
  const drop=room.drops[i];
  if(Math.hypot(drop.x-player.x,drop.y-player.y)>110){
    sendToPlayer(player,{t:'dropFar',id});return;} // walk up to it first
  room.drops.splice(i,1); // first rider there gets it
  sendToPlayer(player,{t:'dropPickup',id,item:drop.item,by:drop.by});
  broadcastRoom(room);
}
// ---------- the world lives in the chat ----------
// Every so often a grey, atmospheric line appears in the chat for one
// occupied location (rotating, so every place lives): somebody
// sneezed at the market, a pigeon has decorated the guard. Only
// riders standing in that location see it. Sometimes it is
// interactive instead: a dropped coin, a fallen apple, a bundle of
// herbs. Whoever picks it up first gets the tiny reward (+1 coin is
// deliberately tiny, no farming through the chat); everyone else
// there sees that it is already taken, and by whom. An unclaimed
// find quietly disappears after 45 seconds.
const AMBIENT_POOLS={room:'room',yard:'yard',city:'city',market:'market',forest:'forest',forest2:'forest',forest3:'forest',cave:'cave',dungeon1:'cave',dungeon2:'cave',dungeon3:'cave',sky:'sky'};
const AMBIENT_COUNTS={room:6,yard:6,city:6,market:6,forest:6,cave:6,sky:6}; // keep in sync with client AMBIENT_TEXTS
const AMBIENT_KINDS={room:['coin'],yard:['apple'],city:['coin','apple'],market:['coin','apple'],forest:['apple','herb'],forest2:['apple','herb'],forest3:['herb'],cave:['coin'],dungeon1:['coin'],dungeon2:['coin'],dungeon3:['coin'],sky:[]};
const AMBIENT_MS=+process.env.AMBIENT_MS||0; // tests shorten the wait
const ambientItems=new Map(); // id -> {loc,kind,expiresAt,taken}
let nextAmbientAt=Date.now()+(AMBIENT_MS||90000),lastAmbientIdx={},lastInteractiveAt=0,ambientLocCursor=0;
function sendToLoc(loc,obj){for(const [ws,p] of clients)if(p.loc===loc)send(ws,obj);}
function ambientTick(){
  const now=Date.now();
  for(const [id,it] of ambientItems)
    if(!it.taken&&now>it.expiresAt){ambientItems.delete(id);
      if(it.ownerId){const owner=[...clients.values()].find(p=>p.id===it.ownerId);
        if(owner)sendToPlayer(owner,{t:'ambientGone',id});}
      else sendToLoc(it.loc,{t:'ambientGone',id});}
  if(now<nextAmbientAt||!clients.size)return;
  // rarely: one grey world line every few minutes (2.5-4.5), not
  // every minute — too frequent lines spam the chat
  nextAmbientAt=now+(AMBIENT_MS||150000+Math.random()*120000);
  const occupied=[...new Set([...clients.values()].map(p=>p.loc))];
  const loc=occupied[ambientLocCursor++%occupied.length];
  const pool=AMBIENT_POOLS[loc]||'city',count=AMBIENT_COUNTS[pool]||6;
  let idx=Math.floor(Math.random()*count);
  if(count>1&&idx===lastAmbientIdx[pool])idx=(idx+1)%count; // not the same line twice
  lastAmbientIdx[pool]=idx;
  const kinds=AMBIENT_KINDS[loc]||[],force=process.env.AMBIENT_FORCE_KIND;
  // a find at home or in the yard is private to one rider there:
  // each home is only its owner's, strangers never share it
  const privates=PRIVATE_LOCS.has(loc)?[...clients.values()].filter(p=>p.loc===loc):[];
  const owner=privates.length?privates[Math.floor(Math.random()*privates.length)]:null;
  const interactive=kinds.length&&(force?kinds.includes(force):Math.random()<0.2)&&
    now-lastInteractiveAt>(AMBIENT_MS?0:240000)&&
    ![...ambientItems.values()].some(it=>it.loc===loc&&!it.taken&&
      (!owner||it.ownerId===owner.id));
  const kind=interactive?(force||kinds[Math.floor(Math.random()*kinds.length)]):null;
  const id='a'+(nextId++);
  if(kind){ambientItems.set(id,{loc,kind,expiresAt:now+45000,taken:false,
    ownerId:owner?owner.id:null});lastInteractiveAt=now;}
  if(kind&&owner)sendToPlayer(owner,{t:'ambient',id,loc,idx,kind});
  else sendToLoc(loc,{t:'ambient',id,loc,idx,kind});
}
setInterval(ambientTick,AMBIENT_MS?200:5000);
function ambientGrab(player,id){
  const it=ambientItems.get(id);
  if(!it||it.taken||Date.now()>it.expiresAt){sendToPlayer(player,{t:'ambientGone',id});return;}
  if(player.loc!==it.loc)return; // only riders standing there can pick it up
  if(it.ownerId&&player.id!==it.ownerId)return; // a private home find is the owner's alone
  it.taken=true;ambientItems.delete(id); // first one wins
  sendToPlayer(player,{t:'ambientReward',id,kind:it.kind});
  if(it.ownerId)sendToPlayer(player,{t:'ambientTaken',id,kind:it.kind,nick:player.nick});
  else sendToLoc(it.loc,{t:'ambientTaken',id,kind:it.kind,nick:player.nick});
}

// ---------- co-op battles ----------
// Nobody is invited into a battle. A neighbouring rider on the
// interactive map sees a big orange circle around the fighting rider
// and the creatures, and decides for themselves: walk into the circle
// (or click the battle and walk in) to join and help, or pass by.
// The server keeps the shared enemy health and every participant's
// damage. Loot for each creature is rolled randomly (weighted by
// damage) among participants who dealt at least 30% of the damage to
// that creature: one poke earns no loot.
const BATTLE_CIRCLE_PAD=110,BATTLE_CIRCLE_MIN_R=200,LOOT_MIN_SHARE=0.30;
const MOB_REWARDS={rat:{meat:1,coins:2},boar:{meat:2,coins:4},wolf:{meat:2,coins:6},
  bat:{meat:1,coins:4},golem:{meat:0,coins:13},harpy:{meat:2,coins:11},
  skeleton:{meat:0,coins:10},skeletonMage:{meat:0,coins:13},imp:{meat:0,coins:8},
  ghoul:{meat:0,coins:12},wraith:{meat:0,coins:16},boneKnight:{meat:0,coins:24},spikyTurtle:{meat:2,coins:14}}; // coins are scarcer
function sendToPlayer(player,obj){for(const [ws,p] of clients)if(p===player){send(ws,obj);return;}}
function battleSnapshot(b){return{battleId:b.id,loc:b.loc,from:b.initiator.nick,fromId:b.initiator.id,
  enemies:[...b.enemies.values()].map(e=>({mobId:e.mobId,type:e.type,hp:Math.max(0,e.hp),max:e.max})),
  participants:[...b.participants.values()].map(publicPlayer)};}
function sendBattle(b,obj,exceptId){for(const p of b.participants.values())if(p.id!==exceptId)sendToPlayer(p,obj);}
// The orange battle circle: centred on the fighting rider(s) and the
// living creatures, big enough to contain them all with room to step in.
function battleCircle(b,room){
  const pts=[...b.participants.values()].map(p=>({x:p.x,y:p.y}));
  for(const e of b.enemies.values())if(e.hp>0){
    const m=room.mobs.find(x=>x.id===e.mobId);if(m)pts.push({x:m.x,y:m.y});}
  if(!pts.length)return null;
  const cx=(Math.min(...pts.map(p=>p.x))+Math.max(...pts.map(p=>p.x)))/2;
  const cy=(Math.min(...pts.map(p=>p.y))+Math.max(...pts.map(p=>p.y)))/2;
  let r=BATTLE_CIRCLE_MIN_R;
  for(const p of pts)r=Math.max(r,Math.hypot(p.x-cx,p.y-cy)+BATTLE_CIRCLE_PAD);
  return{id:b.id,x:Math.round(cx),y:Math.round(cy),r:Math.round(r),
    mobIds:[...b.enemies.values()].filter(e=>e.hp>0).map(e=>e.mobId),
    playerIds:[...b.participants.keys()]};
}
// Joining is the rider's own choice, made with their feet: they must
// actually be inside the orange circle (small margin for position lag).
function nearBattle(player,b){
  if(!player.room||player.room!==b.roomId)return false;
  const room=rooms.get(b.roomId);if(!room)return false;
  const c=battleCircle(b,room);if(!c)return false;
  return Math.hypot(player.x-c.x,player.y-c.y)<=c.r+40;
}
function rollBattleLoot(type,luck,depth){
  const strong=({rat:0,bat:0.03,boar:0.05,wolf:0.09,harpy:0.12,golem:0.16,spikyTurtle:0.17,imp:0.08,skeleton:0.10,ghoul:0.14,skeletonMage:0.16,wraith:0.20,boneKnight:0.26}[type]||0)+((depth||1)-1)*0.045; // deeper floors drop better loot
  luck=luck||0;
  if(Math.random()<0.24+strong+luck*0.03){
    const kind=RING_KINDS[Math.floor(Math.random()*RING_KINDS.length)];
    const roll=Math.random()+strong+luck*0.02;
    return{kind:'ring',ring:{kind,tier:roll>0.92?3:roll>0.68?2:1}};
  }
  if(Math.random()<0.09+strong*0.5){
    const roll=Math.random()+strong;
    return{kind:'shield',shield:{tier:roll>0.94?3:roll>0.72?2:1}};
  }
  if(Math.random()<0.30+luck*0.04){
    const finds=['herb','mushroom','flower','crystal'];
    return{kind:'find',find:finds[Math.floor(Math.random()*finds.length)]};
  }
  return null;
}
function pickLootWinner(enemy){
  const total=Object.values(enemy.damageBy).reduce((a,v)=>a+v,0);
  const shares={};for(const [id,d] of Object.entries(enemy.damageBy))shares[id]=total?d/total:0;
  let eligible=Object.keys(shares).filter(id=>shares[id]>=LOOT_MIN_SHARE-1e-9);
  if(!eligible.length&&total>0) // e.g. four riders at 25% each: best contributor
    eligible=[Object.keys(shares).sort((a,b)=>shares[b]-shares[a])[0]];
  if(!eligible.length)return{winnerId:null,shares,eligible};
  // random among the eligible, weighted by how much damage each dealt
  let roll=Math.random()*eligible.reduce((a,id)=>a+shares[id],0),winnerId=eligible[eligible.length-1];
  for(const id of eligible){roll-=shares[id];if(roll<=0){winnerId=id;break;}}
  return{winnerId,shares,eligible};
}
function endBattleSession(b){
  for(const p of b.participants.values())if(p.battleId===b.id)p.battleId=null;
  battles.delete(b.id);
  const room=rooms.get(b.roomId);if(room)broadcastRoom(room);
}
function leaveBattle(player){
  if(!player.battleId)return;
  const b=battles.get(player.battleId);player.battleId=null;
  if(!b)return;
  b.participants.delete(player.id);
  sendBattle(b,{t:'battleLeft',battleId:b.id,from:player.id,nick:player.nick});
  if(!b.participants.size)battles.delete(b.id);
  const room=rooms.get(b.roomId);if(room)broadcastRoom(room);
}
function joinBattle(player,b){
  if(player.battleId&&player.battleId!==b.id){sendToPlayer(player,{t:'battleError'});return false;}
  if(!b.participants.has(player.id)){
    if(!nearBattle(player,b)){sendToPlayer(player,{t:'battleError'});return false;}
    b.participants.set(player.id,player);b.everParticipants.set(player.id,player);player.battleId=b.id;
    sendBattle(b,{t:'battleParticipant',battleId:b.id,player:publicPlayer(player)},player.id);
  }
  sendToPlayer(player,{t:'battleJoined',...battleSnapshot(b)});
  const room=rooms.get(b.roomId);if(room)broadcastRoom(room);
  return true;
}
function startBattleSession(player,m){
  if(!player.room||!rooms.has(player.room)||player.battleId)return;
  const room=rooms.get(player.room);
  const wanted=(Array.isArray(m.enemies)?m.enemies:[]).slice(0,4);
  const foes=[];
  for(const w of wanted){const mob=room.mobs.find(x=>x.id===(w&&w.mobId));
    if(mob&&!foes.some(f=>f.mob.id===mob.id))foes.push({mob,hp:Math.max(1,Math.min(10000,+w.hp||100))});}
  if(!foes.length)return;
  // no starting a battle from across the map: the rider must actually
  // be right up against the first creature (its red ring, plus a
  // margin for position lag and the road chase). Joiners nearby are
  // fine; the clicked creature itself must be close.
  const first=foes[0].mob,reach=(isDungeon(room.loc)?98:82)+80;
  if(Math.hypot(first.x-player.x,first.y-player.y)>reach){
    sendToPlayer(player,{t:'battleError',reason:'far'});return;}
  // clicking a creature somebody already fights joins that battle
  for(const b of battles.values())if(b.roomId===room.id&&foes.some(f=>b.enemies.has(f.mob.id))){joinBattle(player,b);return;}
  createBattleSession(player,room,foes);
}
function createBattleSession(player,room,foes){
  const b={id:'b'+(nextId++),roomId:room.id,loc:room.loc,initiator:player,
    participants:new Map([[player.id,player]]),everParticipants:new Map([[player.id,player]]),enemies:new Map()};
  for(const f of foes)b.enemies.set(f.mob.id,{mobId:f.mob.id,type:f.mob.type,
    hp:f.hp,max:f.hp,damageBy:{},dead:false});
  battles.set(b.id,b);player.battleId=b.id;
  sendToPlayer(player,{t:'battleStarted',...battleSnapshot(b)});
  // no invitation is sent to anybody: the room broadcast carries the
  // orange battle circle, and neighbours decide for themselves
  broadcastRoom(room);
}
function battleHit(player,m){
  const b=battles.get(m.battleId);
  if(!b||player.battleId!==b.id||!b.participants.has(player.id))return;
  const e=b.enemies.get(m.mobId);if(!e||e.dead||e.hp<=0)return;
  const dmg=Math.max(0,Math.min(250,+m.dmg||0));
  const credit=Math.min(dmg,e.hp);if(credit<=0)return;
  e.hp-=credit;e.damageBy[player.id]=(e.damageBy[player.id]||0)+credit;
  const dead=e.hp<=0;
  sendBattle(b,{t:'battleHit',battleId:b.id,mobId:e.mobId,from:player.id,nick:player.nick,
    dmg:credit,hp:Math.max(0,e.hp),dead},player.id);
  if(!dead)return;
  e.dead=true;
  const room=rooms.get(b.roomId);
  if(room){const i=room.mobs.findIndex(x=>x.id===e.mobId);
    if(i>=0){const zone=room.mobs[i].zone||0,guard=room.mobs[i].guard;room.mobs.splice(i,1);
      scheduleMobRespawn(room,zone,isDungeon(room.loc)?45000+Math.random()*30000:7000+Math.random()*4000,guard);}}
  const {winnerId,shares,eligible}=pickLootWinner(e);
  const winner=winnerId?b.everParticipants.get(winnerId):null; // even if they fell/left
  const baseReward=MOB_REWARDS[e.type]||{meat:0,coins:0};
  const depth=LOC_DEPTH[b.loc]||1;
  const reward={meat:Math.random()<0.72?baseReward.meat+(depth>=3&&baseReward.meat?1:0):0,
    coins:Math.random()<0.8?Math.round(baseReward.coins*(1+(depth-1)*0.45)):0}; // loot not always, coins scarcer
  const loot=winner?rollBattleLoot(e.type,winner.luck,depth):null;
  // trophies for the mage, each from its own creature: rat tail, boar
  // tusk, wolf fang, and a monster claw only from the little imp
  const trophy=winner?(e.type==='rat'?(Math.random()<0.45?'ratTail':null)
    :e.type==='boar'?(Math.random()<0.4?'boarTusk':null)
    :e.type==='wolf'?(Math.random()<0.4?'wolfFang':null)
    :e.type==='imp'?(Math.random()<0.45?'claw':null):null):null;
  const sharePct={};for(const [id,v] of Object.entries(shares))sharePct[id]=Math.round(v*100);
  const lootMsg={t:'battleLoot',battleId:b.id,mobId:e.mobId,type:e.type,
    winnerId,winnerNick:winner?winner.nick:null,eligible,shares:sharePct,
    meat:reward.meat,coins:reward.coins,loot,trophy};
  sendBattle(b,lootMsg);
  if(winner&&!b.participants.has(winner.id))sendToPlayer(winner,lootMsg);
  // the whole world sees the victory and what dropped, in world chat
  announceLootWorld(winner?winner.nick:b.initiator.nick,b.loc,
    {mobType:e.type,meat:winner?reward.meat:0,coins:winner?reward.coins:0,loot,trophy});
  if([...b.enemies.values()].every(x=>x.dead)){
    sendBattle(b,{t:'battleEnd',battleId:b.id,win:true});
    endBattleSession(b);
  }else if(room)broadcastRoom(room);
}
// Creatures attack EVERY rider on the shared map, not only the one
// whose screen you are looking at: the server watches every rider in
// the room. Standing inside a creature's red ring for two seconds
// starts its battle (orange circle for everyone else, who may step
// in); stepping out resets the countdown. The countdown is in the
// room state, so neighbours see the ring filling around that rider.
const MOB_HP={rat:42,boar:70,wolf:86,bat:48,golem:140,harpy:95,skeleton:105,
  skeletonMage:88,imp:78,ghoul:145,wraith:115,boneKnight:210,spikyTurtle:175};
function aggroTick(room){
  const fighting=new Set();
  for(const b of battles.values())if(b.roomId===room.id)
    for(const e of b.enemies.values())if(e.hp>0)fighting.add(e.mobId);
  const R=isDungeon(room.loc)?98:82,now=Date.now();
  const riders=[...clients.values()].filter(p=>p.room===room.id&&!p.battleId);
  for(const m of room.mobs){
    if(fighting.has(m.id)){m.aggroPlayerId=null;m.aggroSince=0;continue;}
    let best=null,bd=R;
    for(const p of riders){const d=Math.hypot(m.x-p.x,m.y-p.y);
      if(d<bd){bd=d;best=p;}}
    if(!best){m.aggroPlayerId=null;m.aggroSince=0;continue;}
    if(m.aggroPlayerId!==best.id){m.aggroPlayerId=best.id;m.aggroSince=now;continue;}
    if(now-m.aggroSince<2000)continue;
    // two seconds inside the ring: the creature attacks that rider;
    // really nearby neighbours join, like a clicked battle
    m.aggroPlayerId=null;m.aggroSince=0;
    const depth=LOC_DEPTH[room.loc]||1,dung=isDungeon(room.loc);
    const scale=2.3*(1+(best.level-1)*0.12+(depth-1)*0.38+(room.loc==='sky'?0.2:0))*(dung?1.35:1);
    const foes=room.mobs.filter(x=>!fighting.has(x.id)&&
        Math.hypot(x.x-m.x,x.y-m.y)<=175&&Math.hypot(x.x-best.x,x.y-best.y)<=280)
      .sort((a,b2)=>Math.hypot(a.x-m.x,a.y-m.y)-Math.hypot(b2.x-m.x,b2.y-m.y))
      .slice(0,4).map(mob=>({mob,hp:Math.round((MOB_HP[mob.type]||80)*scale)}));
    if(foes.length&&!best.battleId)createBattleSession(best,room,foes);
  }
}
setInterval(()=>{ // wander mobs, broadcast interactive rooms
  for(const room of rooms.values()){
    // creatures in a battle stay put, so the orange circle stays around
    // the fighting rider and the creatures instead of wandering off
    const fighting=new Set();
    for(const b of battles.values())if(b.roomId===room.id)
      for(const e of b.enemies.values())if(e.hp>0)fighting.add(e.mobId);
    aggroTick(room);
    for(const m of room.mobs){if(fighting.has(m.id))continue;
      if(m.aggroSince)continue; // counting down on a rider: it stays, ring honest
      const prey=[...clients.values()].find(p=>p.room===room.id&&
        p.chaseUntil>Date.now()&&p.chaseMobIds&&p.chaseMobIds.has(m.id));
      if(prey){ // already touched by the red ring: catch up on the road
        const dx=prey.x-m.x,dy=prey.y-m.y,d=Math.hypot(dx,dy)||1;
        const step=Math.min(d,9.5); // ~95 px/s, faster than wandering
        const nx=m.x+dx/d*step,ny=m.y+dy/d*step;
        if(!(isDungeon(room.loc)&&inWall(nx,ny,24))&&!inMapSolid(room.loc,nx,ny,24)){m.x=nx;m.y=ny;} // behind trees is fine, trunk is solid
        m.tx=m.x;m.ty=m.y;continue;}
      m.change-=100;
      const dx=m.tx-m.x,dy=m.ty-m.y,d=Math.hypot(dx,dy)||1,sp=room.loc==='sky'?1.35:1.1; // calm wandering across the bigger world
      if(m.change<=0||d<=6){ // reached the spot (or wandered long enough): pick a new one in the home zone, sometimes just pause
        if(Math.random()<0.25){m.tx=m.x;m.ty=m.y;m.change=2000+Math.random()*2500;}
        else if(m.guard){m.tx=m.guard.x+(Math.random()-0.5)*90;m.ty=m.guard.y+(Math.random()-0.5)*90;m.change=6000+Math.random()*5000;} // skeleton guard holds the passage
        else{let t=room.loc==='cave'?caveRandomPoint():zonePoint(m.zone||0);for(let i=0;i<20&&inMapObstacle(room.loc,t.x,t.y,42);i++)t=room.loc==='cave'?caveRandomPoint():zonePoint(m.zone||0);m.tx=t.x;m.ty=t.y;m.change=12000+Math.random()*8000;}}
      else{const nx=m.x+dx/d*sp*2.2,ny=m.y+dy/d*sp*2.2;
        if((isDungeon(room.loc)&&inWall(nx,ny,24))||inMapSolid(room.loc,nx,ny,24)){m.change=0;} // stone wall, pond or trunk: pick another way
        else{m.x=nx;m.y=ny;}}}
    if(room.players.size)broadcastRoom(room);
  }
},100);
// ---------- tavern mini-games for coins ----------
// The tavern is a safe city room. A rider throws a challenge with a
// stake, the open lobby is shown to everyone in the tavern with the
// amount, and another rider joins it. Coins live in each rider's
// browser save (there are no accounts yet), so the server is the
// referee: it deals the dragon cards, spins the arm-wrestling
// circle, keeps the sticks and tells each client exactly one
// escrow/settlement delta to apply to its own balance. The stake
// is only taken when the game actually starts, so cancelling or
// leaving a waiting lobby never loses coins.
const tavernLobbies=new Map(); // lobbyId -> waiting challenge
const tavernGames=new Map(); // gameId -> active game
const TAVERN_GAMES=['cards','arm'];
const TAVERN_MAX_STAKE=1000;
function tavernLobbyList(){
  return [...tavernLobbies.values()].map(l=>({id:l.id,game:l.game,stake:l.stake,
    hostId:l.host.id,hostNick:l.host.nick,hostLevel:l.host.level}));}
function broadcastTavernList(){
  const obj={t:'tavernList',lobbies:tavernLobbyList()};
  for(const [ws,p] of clients)if(p.loc==='tavern')send(ws,obj);}
function tavernError(player,reason){sendToPlayer(player,{t:'tavernError',reason});}
function tavernSnapshot(g,player){
  const me=g.players[0]===player?0:1,opp=1-me;
  const snap={t:'tavernGame',gameId:g.id,game:g.game,stake:g.stake,phase:g.phase,
    round:g.round,me:{id:player.id,nick:player.nick,score:g.scores[me],sticks:g.sticks[me]},
    opp:{id:g.players[opp].id,nick:g.players[opp].nick,score:g.scores[opp],sticks:g.sticks[opp]},
    acted:!!g.acted[me],oppActed:!!g.acted[opp],message:g.message||null};
  if(g.game==='cards'){
    snap.hand=g.hands[me].map(c=>c.used?null:{color:c.color,power:c.power});
    snap.oppCards=g.hands[opp].filter(c=>!c.used).length;
    snap.oppUsed=g.hands[opp].filter(c=>c.used).map(c=>c.power);
    snap.history=(g.history||[]).map(h=>({mine:h[me],opp:h[opp]}));
    if(g.phase==='reveal'&&g.reveal)snap.reveal={mine:g.reveal[me],opp:g.reveal[opp]};
  }else if(g.arm){
    snap.arm={greenStart:g.arm.greenStart,greenWidth:g.arm.greenWidth,
      duration:g.arm.duration,startsInMs:Math.max(0,g.arm.startAt-Date.now()),
      myResult:g.arm.results[me],oppResult:g.arm.results[opp]};}
  return snap;}
function sendTavernGame(g){g.players.forEach(p=>sendToPlayer(p,tavernSnapshot(g,p)));}
function finishTavernGame(g,winnerIdx,reason){
  if(g.finished)return;g.finished=true;g.phase='finished';
  clearTimeout(g.timer);clearTimeout(g.botTimer);
  g.players.forEach((p,i)=>{
    p.tavernGameId=null;
    const delta=winnerIdx==null?g.stake:(i===winnerIdx?g.stake*2:0);
    sendToPlayer(p,{t:'tavernSettled',settlementId:'ts'+(nextId++),gameId:g.id,
      game:g.game,stake:g.stake,delta,
      result:winnerIdx==null?'draw':(i===winnerIdx?(reason==='forfeit'?'forfeitWin':'win'):'lose'),
      reason:reason||'score',oppNick:g.players[1-i].nick,
      myScore:g.scores[i],oppScore:g.scores[1-i],
      mySticks:g.sticks[i],oppSticks:g.sticks[1-i]});});
  tavernGames.delete(g.id);broadcastTavernList();}
function leaveTavern(player,reason){
  if(player.tavernLobbyId){
    const l=tavernLobbies.get(player.tavernLobbyId);
    if(l&&l.host===player)tavernLobbies.delete(l.id);
    player.tavernLobbyId=null;broadcastTavernList();}
  if(player.tavernGameId){
    const g=tavernGames.get(player.tavernGameId);
    if(g&&!g.finished){
      const idx=g.players[0]===player?0:1;
      finishTavernGame(g,1-idx,'forfeit');}
    player.tavernGameId=null;}}
function startTavernRound(g){
  g.acted=[false,false];g.message=null;
  if(g.game==='cards'){
    g.phase='pick';g.reveal=null;g.picks=[null,null];
    clearTimeout(g.timer);
    g.timer=setTimeout(()=>{ // nobody waits forever: lowest card plays itself
      g.players.forEach((p,i)=>{if(!g.acted[i]){
        let best=-1;g.hands[i].forEach((c,ci)=>{if(!c.used&&(best<0||c.power<g.hands[i][best].power))best=ci;});
        if(best>=0)tavernCardPick(g,i,best,true);}});},30000);
  }else{
    g.phase='spin';
    const duration=Math.max(430,760-(g.round-1)*45); // needle spins much faster: hard to catch green
    const greenWidth=Math.max(26,42-(g.round-1)*2);
    g.arm={greenStart:Math.floor(Math.random()*360),greenWidth,duration,
      startAt:Date.now()+900,results:[null,null]};
    clearTimeout(g.timer);
    g.timer=setTimeout(()=>{ // no click in time: red stick
      g.players.forEach((p,i)=>{if(!g.acted[i])tavernArmResult(g,i,false,true);});},
      900+duration*4+2500);
  }
  sendTavernGame(g);scheduleTavernBot(g);}
function scheduleTavernBot(g){
  // the bot rider plays by the same rules and never peeks at the
  // human's face-down card: in cards it spends low values early and
  // keeps high dragons for the last turns; in arm wrestling it is
  // very strong and lands on green almost every time, so it very
  // rarely loses. It moves after a human-looking pause.
  if(g.botIdx==null||g.finished)return;
  clearTimeout(g.botTimer);
  const round=g.round,idx=g.botIdx;
  const delay=g.game==='cards'?900+Math.random()*1100:1300+Math.random()*1600;
  g.botTimer=setTimeout(()=>{
    if(g.finished||g.round!==round||g.acted[idx]||!tavernGames.has(g.id))return;
    if(g.game==='cards'){
      const open=g.hands[idx].map((c,i)=>c.used?-1:i).filter(i=>i>=0)
        .sort((a,b)=>g.hands[idx][a].power-g.hands[idx][b].power);
      if(open.length){
        const left=open.length,oppLeft=g.hands[1-idx].filter(c=>!c.used).map(c=>c.power);
        const oppMax=Math.max(...oppLeft),oppMin=Math.min(...oppLeft);
        let pick;
        if(left===1)pick=open[0];
        else if(g.scores[idx]<g.scores[1-idx]&&left<=3)
          pick=open[open.length-1]; // behind near the end: strong dragon out
        else if(Math.random()<0.28)
          pick=open[Math.floor(Math.random()*Math.min(2,left))]; // sacrifice a small one
        else{
          // just above the middle of what the opponent still holds,
          // without wasting the very strongest dragon too early
          const target=Math.max(oppMin+1,Math.round((oppMin+oppMax)/2)+1);
          pick=open.find(i=>g.hands[idx][i].power>=target&&g.hands[idx][i].power<7)
            ??open[Math.min(left-1,Math.floor(left/2))];}
        tavernCardPick(g,idx,pick,true);}
    }else tavernArmResult(g,idx,Math.random()<0.95,true);
  },delay);}
function tavernRoundDone(g){
  clearTimeout(g.timer);
  const done=g.game==='cards'?g.round>=7:
    (g.round>=5&&g.scores[0]!==g.scores[1])||g.round>=9;
  if(done){
    finishTavernGame(g,g.scores[0]===g.scores[1]?null:(g.scores[0]>g.scores[1]?0:1),'score');
    return;}
  g.round++;startTavernRound(g);}
function tavernCardPick(g,idx,cardIdx,auto){
  if(g.finished||g.phase!=='pick'||g.acted[idx])return;
  const card=g.hands[idx][cardIdx];
  if(!card||card.used)return;
  card.used=true;g.acted[idx]=true;g.picks[idx]={color:card.color,power:card.power};
  if(!(g.acted[0]&&g.acted[1])){sendTavernGame(g);return;}
  clearTimeout(g.timer);g.phase='reveal';g.reveal=g.picks;
  if(!g.history)g.history=[];
  g.history.push([{...g.picks[0]},{...g.picks[1]}]);
  const a=g.picks[0].power,b=g.picks[1].power;
  if(a>b){g.scores[0]++;g.sticks[0].push(true);g.sticks[1].push(false);}
  else if(b>a){g.scores[1]++;g.sticks[1].push(true);g.sticks[0].push(false);}
  else{g.sticks[0].push(null);g.sticks[1].push(null);} // equal values: both cards are simply discarded, no stick for either
  sendTavernGame(g);
  g.timer=setTimeout(()=>tavernRoundDone(g),2300);}
function tavernArmResult(g,idx,hit,auto){
  if(g.finished||g.phase!=='spin'||g.acted[idx])return;
  g.acted[idx]=true;g.arm.results[idx]=!!hit;
  g.sticks[idx].push(!!hit);if(hit)g.scores[idx]++;
  if(!(g.acted[0]&&g.acted[1])){sendTavernGame(g);return;}
  g.phase='reveal';sendTavernGame(g);
  clearTimeout(g.timer);
  g.timer=setTimeout(()=>tavernRoundDone(g),1800);}
function startTavernGame(lobby,guest){
  const host=lobby.host;
  tavernLobbies.delete(lobby.id);host.tavernLobbyId=null;guest.tavernLobbyId=null;
  const g={id:'tg'+(nextId++),game:lobby.game,stake:lobby.stake,
    players:[host,guest],scores:[0,0],sticks:[[],[]],round:1,phase:'start',
    acted:[false,false],finished:false,timer:null,botTimer:null,message:null,
    botIdx:guest.isBot?1:(host.isBot?0:null)};
  if(g.game==='cards'){
    // both riders get exactly the same set: values 1 to 7, one card
    // each. You choose which value to play face down; higher value
    // takes the turn, equal values are both discarded.
    const colors={1:'brown',2:'green',3:'blue',4:'purple',5:'red',6:'silver',7:'gold'};
    const deal=()=>[1,2,3,4,5,6,7].map(power=>({color:colors[power],power,used:false}));
    g.hands=[deal(),deal()];g.history=[];}
  tavernGames.set(g.id,g);host.tavernGameId=g.id;guest.tavernGameId=g.id;
  // the stake leaves both purses now, exactly once each
  g.players.forEach(p=>sendToPlayer(p,{t:'tavernEscrow',escrowId:'te'+(nextId++),
    gameId:g.id,game:g.game,stake:g.stake,delta:-g.stake,
    oppNick:g.players[g.players[0]===p?1:0].nick}));
  broadcastTavernList();startTavernRound(g);}
function tavernCreate(player,m){
  if(player.loc!=='tavern'){tavernError(player,'notTavern');return;}
  if(player.tavernLobbyId||player.tavernGameId){tavernError(player,'busy');return;}
  const game=TAVERN_GAMES.includes(m.game)?m.game:null;
  const stake=clampInt(m.stake,0,TAVERN_MAX_STAKE);
  if(!game||stake<1){tavernError(player,'badStake');return;}
  if(clampInt(m.coins,0,100000000)<stake){tavernError(player,'noCoins');return;}
  const lobby={id:'tl'+(nextId++),game,stake,host:player,createdAt:Date.now()};
  tavernLobbies.set(lobby.id,lobby);player.tavernLobbyId=lobby.id;
  sendToPlayer(player,{t:'tavernLobby',lobbyId:lobby.id,game,stake});
  broadcastTavernList();}
function tavernJoin(player,m){
  if(player.loc!=='tavern'){tavernError(player,'notTavern');return;}
  if(player.tavernLobbyId||player.tavernGameId){tavernError(player,'busy');return;}
  const lobby=tavernLobbies.get(m.lobbyId);
  if(!lobby||lobby.host===player||lobby.host.loc!=='tavern'){
    tavernError(player,'gone');broadcastTavernList();return;}
  if(clampInt(m.coins,0,100000000)<lobby.stake){tavernError(player,'noCoins');return;}
  startTavernGame(lobby,player);}
function tavernBot(player,m){
  // play with a bot rider instead of waiting for another rider:
  // same stake, same escrow/settlement, the bot just has no purse
  if(player.loc!=='tavern'){tavernError(player,'notTavern');return;}
  if(player.tavernGameId){tavernError(player,'busy');return;}
  const game=TAVERN_GAMES.includes(m.game)?m.game:null;
  const stake=clampInt(m.stake,0,TAVERN_MAX_STAKE);
  if(!game||stake<1){tavernError(player,'badStake');return;}
  if(clampInt(m.coins,0,100000000)<stake){tavernError(player,'noCoins');return;}
  if(player.tavernLobbyId){ // waiting challenge turns into the bot game
    const l=tavernLobbies.get(player.tavernLobbyId);
    if(l&&l.host===player)tavernLobbies.delete(l.id);
    player.tavernLobbyId=null;}
  const bot={id:'bot'+(nextId++),nick:'🤖 Бот-всадник',level:player.level||1,
    loc:'tavern',isBot:true,tavernLobbyId:null,tavernGameId:null};
  startTavernGame({id:'tl'+(nextId++),game,stake,host:player},bot);}
function tavernCancel(player){
  if(!player.tavernLobbyId)return;
  const l=tavernLobbies.get(player.tavernLobbyId);
  if(l&&l.host===player)tavernLobbies.delete(l.id);
  player.tavernLobbyId=null;
  sendToPlayer(player,{t:'tavernLobbyCancelled'});
  broadcastTavernList();}
function tavernAction(player,m){
  const g=tavernGames.get(player.tavernGameId);
  if(!g||g.finished)return;
  const idx=g.players[0]===player?0:1;
  if(g.game==='cards')tavernCardPick(g,idx,clampInt(m.card,0,6),false);
  else{
    if(g.phase!=='spin'||g.acted[idx])return;
    const angle=((+m.angle||0)%360+360)%360;
    const rel=((angle-g.arm.greenStart)%360+360)%360;
    tavernArmResult(g,idx,rel<=g.arm.greenWidth,false);}}
wss.on('connection',ws=>{
  const player={id:'p'+(nextId++),nick:'Всадник',level:1,dragonColor:'green',dragonLevel:1,
    app:{gender:'girl',hair:0,color:0,face:0},armor:{},sword:false,shield:0,
    rings:[null,null,null],dragonGear:[],luck:0,loc:'room',room:null,battleId:null,x:1600,y:800,lastChat:0,
    chaseUntil:0,chaseMobIds:null,tavernLobbyId:null,tavernGameId:null};
  clients.set(ws,player);
  send(ws,{t:'welcome',id:player.id});
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw);}catch(e){return;}
    if(m.t==='hello'){cleanProfile(m,player);broadcastPresence();}
    else if(m.t==='loc'&&LOCATIONS.includes(m.loc)){
      if(m.dragonLevel!=null)player.dragonLevel=clampInt(m.dragonLevel||1,1,99);
      // the Sky Crag opens only at dragon level 10, on the server
      // too: a small dragon cannot be ridden up there, so the rider
      // is put back in the forest and told why
      const skyDenied=m.loc==='sky'&&player.dragonLevel<SKY_DRAGON_LEVEL;
      const targetLoc=skyDenied?'forest':m.loc;
      if(targetLoc!=='tavern')leaveTavern(player,'loc');
      leaveBattle(player);player.chaseUntil=0;player.chaseMobIds=null;
      player.loc=targetLoc;
      if(skyDenied){const p=entranceSpawn('forest','sky');player.x=p[0];player.y=p[1];}
      else if(LOCATIONS.includes(m.from)){ // arrived from a neighbour: appear by that entrance
        const p=entranceSpawn(targetLoc,m.from);player.x=p[0];player.y=p[1];
      }else if(typeof m.x==='number'&&typeof m.y==='number'){ // reconnect: keep your spot
        player.x=Math.max(10,Math.min(3190,m.x));player.y=Math.max(10,Math.min(1590,m.y));
      }else{const p=entranceSpawn(targetLoc,null);player.x=p[0];player.y=p[1];}
      const room=assignRoom(player);
      send(ws,{t:'loc',loc:player.loc,skyDenied:skyDenied||undefined,room:room?room.id:null,x:player.x,y:player.y,chat:worldChat,players:presence()});
      if(room)send(ws,roomState(room));
      if(player.loc==='tavern')send(ws,{t:'tavernList',lobbies:tavernLobbyList()});
      broadcastPresence();
    }
    else if(m.t==='chat'){const now=Date.now();if(now-player.lastChat<400)return;player.lastChat=now;
      const text=clean(m.text,240);if(!text||text.startsWith('/'))return; // slash commands are private cheats, never world chat
      const msg={id:'c'+(nextId++),nick:player.nick,text,time:new Date().toISOString(),loc:player.loc};
      worldChat.push(msg);if(worldChat.length>100)worldChat.shift();
      broadcastAll({t:'chat',msg});}
    else if(m.t==='pos'&&player.room){player.x=Math.max(10,Math.min(3190,+m.x||1600));player.y=Math.max(10,Math.min(1590,+m.y||800));}
    else if(m.t==='gather'&&player.room){player.gather={id:m.id,at:Date.now()};}
    else if(m.t==='collect'&&player.room&&rooms.has(player.room)){const room=rooms.get(player.room);
      const i=room.resources.findIndex(r=>r.id===m.id);if(i>=0){const r=room.resources[i];
        const need=(GATHER_TIME[r.type]||4)*(r.rare?2.6:1)*1000;
        const waited=player.gather&&player.gather.id===r.id?Date.now()-player.gather.at:0;
        if(Math.hypot(r.x-player.x,r.y-player.y)<95&&waited>=need*0.88){
          room.resources.splice(i,1);player.gather=null;
          // no instant replacement: a new mushroom/flower grows back slowly
          setTimeout(()=>{if(rooms.has(room.id)&&room.resources.length<RES_MAX){
            room.resources.push(spawnRes(room.loc,room.resources));broadcastRoom(room);}},45000+Math.random()*45000);
          send(ws,{t:'collected',kind:r.type,rare:r.rare,n:r.rare?2:1});broadcastRoom(room);}}}
    else if(m.t==='lootAnnounce'){
      // loot rolled locally (no shared battle session): still shown
      // to the whole world, fields whitelisted/clamped, bursts capped
      const now=Date.now();
      player.lootAnnounceAt=(player.lootAnnounceAt||[]).filter(t=>now-t<10000);
      if(MOB_TYPE_IDS.includes(m.mobType)&&player.lootAnnounceAt.length<8){
        player.lootAnnounceAt.push(now);
        announceLootWorld(player.nick,player.loc,{mobType:m.mobType,
          meat:m.meat,coins:m.coins,loot:m.loot,trophy:m.trophy});}}
    else if(m.t==='chest')openChest(player,m.id);
    else if(m.t==='dropItem')dropItem(player,m);
    else if(m.t==='pickupDrop')pickupDrop(player,m.id);
    else if(m.t==='ambientGrab')ambientGrab(player,m.id);
    else if(m.t==='travelChase')startChase(player,m.seconds);
    else if(m.t==='battleStart'){player.chaseUntil=0;player.chaseMobIds=null;startBattleSession(player,m);}
    else if(m.t==='battleJoin'){let b=battles.get(m.battleId);
      if(!b&&m.mobId)for(const x of battles.values())
        if(x.roomId===player.room&&x.enemies.has(m.mobId)){b=x;break;}
      if(b)joinBattle(player,b);else send(ws,{t:'battleError'});}
    else if(m.t==='battleHit')battleHit(player,m);
    else if(m.t==='battlePos'){const b=battles.get(m.battleId);
      if(b&&player.battleId===b.id)sendBattle(b,{t:'battlePos',battleId:b.id,from:player.id,
        nick:player.nick,x:Math.max(0,Math.min(960,+m.x||0)),y:Math.max(0,Math.min(540,+m.y||0)),
        z:Math.max(0,Math.min(160,+m.z||0)),face:(+m.face)<0?-1:1},player.id);}
    else if(m.t==='battleLeave')leaveBattle(player);
    else if(m.t==='tavernList'){if(player.loc==='tavern')send(ws,{t:'tavernList',lobbies:tavernLobbyList()});}
    else if(m.t==='tavernCreate')tavernCreate(player,m);
    else if(m.t==='tavernJoin')tavernJoin(player,m);
    else if(m.t==='tavernBot')tavernBot(player,m);
    else if(m.t==='tavernCancel')tavernCancel(player);
    else if(m.t==='tavernAction')tavernAction(player,m);
    else if(m.t==='tavernLeave')leaveTavern(player,'leave');
    else if(m.t==='kill'&&player.room&&rooms.has(player.room)){const room=rooms.get(player.room);
      const i=room.mobs.findIndex(x=>x.id===m.id);if(i>=0){const zone=room.mobs[i].zone||0,guard=room.mobs[i].guard;room.mobs.splice(i,1);
        scheduleMobRespawn(room,zone,isDungeon(room.loc)?45000+Math.random()*30000:7000+Math.random()*4000,guard); // warning sign first, then the mob
        broadcastRoom(room);}}
  });
  ws.on('close',()=>{leaveTavern(player,'close');leaveBattle(player);leaveRoom(player);clients.delete(ws);broadcastPresence();});
});
server.listen(PORT,'0.0.0.0',()=>console.log('Dragon Tamagotchi on '+PORT));
