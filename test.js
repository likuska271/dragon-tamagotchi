'use strict';
const {spawn}=require('child_process');const WebSocket=require('ws');
const PORT=18099;let pass=0,fail=0;
function ok(name,cond){if(cond){pass++;console.log('PASS',name);}else{fail++;console.log('FAIL',name);}}
const srvSrc=require('fs').readFileSync(__dirname+'/server.js','utf8');
const srv=spawn('node',['server.js'],{cwd:__dirname,env:{...process.env,PORT:String(PORT),AMBIENT_MS:'600',AMBIENT_FORCE_KIND:'coin'},stdio:'pipe'});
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
  ok('RU/EN language switch saved in localStorage',html.includes("LANG_KEY='dragonTamagotchiLang'")&&
    html.includes("btn.id='langBtn'")&&html.includes('🌐 EN')&&html.includes('🌐 RU'));
  { // every Russian UI string must translate to English with no Cyrillic left
    const dict=JSON.parse(html.slice(html.indexOf('const I18N=')+11,html.indexOf(';\nObject.assign(I18N,')));
    Object.assign(dict,JSON.parse(html.slice(html.indexOf('{',html.indexOf('Object.assign(I18N,')),html.indexOf(');\nconst I18N_KEYS'))));
    const keys=Object.keys(dict).sort((a,b)=>b.length-a.length);
    const res=keys.map(k=>new RegExp((/^[А-Яа-яЁё]/.test(k)?'(?<![А-Яа-яЁё])':'')+
      k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+(/[А-Яа-яЁё]$/.test(k)?'(?![А-Яа-яЁё])':''),'g'));
    const tr=v=>{for(let i=0;i<keys.length;i++)if(v.includes(keys[i]))v=v.replace(res[i],()=>dict[keys[i]]);return v;};
    const lits=new Set();
    for(const m of html.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)){
      const v=(m[1]!==undefined?m[1]:m[2]).replace(/\\(["'\\])/g,'$1');if(/[А-Яа-яЁё]/.test(v))lits.add(v);}
    const head=html.split('<script>')[0];
    for(const m of head.matchAll(/>([^<]*[А-Яа-яЁё][^<]*)</g))lits.add(m[1].trim());
    const bad=[...lits].filter(v=>!v.startsWith('(?')&&/[А-Яа-яЁё]/.test(tr(v)));
    ok('EN version: no Cyrillic left in UI strings ('+lits.size+' strings)',bad.length===0);
    if(bad.length)console.log('  untranslated:',bad.slice(0,5));
  }
  ok('no invisible ambush in client',!html.includes('maybeAmbush')&&!html.includes('ambushTimer')&&html.includes('visibleAggroMob'));
  ok('danger ring is true aggro radius',html.includes('MOB_AGGRO_R=82')&&html.includes('c.arc(m.x,m.y,R,0,7)')&&
    html.includes('const R=aggroR()')&&html.includes('riders.map(r=>Math.hypot(m.x-r.x,m.y-r.y))'));
  ok('attack after two seconds inside ring, leaving resets',html.includes('AGGRO_DELAY=2')&&
    html.includes('function updateAggro')&&html.includes('endsAt:now+AGGRO_DELAY*1000')&&
    html.includes('aggro.left=Math.max(0,(aggro.endsAt-now)/1000)')&&
    html.includes('if(!m){aggro=null;return;}')&&html.includes('через две секунды'));
  ok('red ring never burns without a countdown: sticky target, pale near ring',
    html.includes('sticky target')&&html.includes('const counting=m.aggroLeftMs!=null')&&
    html.includes('bright red ONLY while the two-second countdown')&&
    html.includes('if(battle||m.inBattle)return;')&&!html.includes('else if(near){c.font'));
  ok('monsters attack the dragon, dragon HP bar beside rider HP',
    html.includes('function dragonHit')&&html.includes("targetKind:'rider'")&&
    html.includes("e.targetKind=(b.dragon&&b.dragon.hp>0&&Math.random()<0.36)?'dragon':'rider'")&&
    html.includes('dragonHit(b,raw)')&&html.includes('S.dragon.hp=Math.max(0,Math.round(d.hp))')&&
    html.includes('dragon HP beside the rider')&&html.includes('small HP bar over the dragon')&&
    html.includes('Дракон ранен и улетел домой')&&html.includes('монстры бьют и его тоже'));
  ok('chase only if red ring already touched before departure',
    html.includes('const touched=!LOCS[loc].safe&&roomMobs.some')&&
    html.includes('const chaseWindow=touched?Math.min(dur,rnd(2,3)):0')&&
    html.includes("sendWS({t:'travelChase',seconds:chaseWindow})")&&
    html.includes('Монстры догнали тебя и прервали дорогу')&&
    html.includes('red ring had already touched you'));
  ok('no resources on location picture, map only',!html.includes('gatherPicture')&&
    !html.includes('🌸 Цветочки')&&!html.includes('🍄 Грибочки')&&!html.includes('💎 Кристаллы')&&
    html.includes('resources grow'));
  ok('no useless deeper-path button in forest',!html.includes('Тропинка глубже'));
  ok('location list shows neighbours only',html.includes('only neighbouring locations')&&
    html.includes('Object.entries(ROUTES[loc]||{})')&&!html.includes('Object.entries(LOCS).forEach'));
  ok('deeper forest levels with stronger creatures and better loot',
    html.includes("forest2:{name:'🌲🌲 Глубже в лес'")&&html.includes("forest3:{name:'🌲🌲🌲 Чаща леса'")&&
    html.includes('forest:{city:5,forest2:3')&&html.includes('forest2:{forest:3,forest3:3}')&&
    html.includes('LOC_DEPTH')&&html.includes('dungeon is genuinely hard'));
  ok('dungeon labyrinth floors, doors, stairs down',
    html.includes("dungeon1:{name:'🏰 Подземелье · 1 этаж'")&&
    html.includes("dungeon3:{name:'🏰 Подземелье · 3 этаж'")&&
    html.includes('const DUNGEON_WALLS=')&&html.includes('function drawDungeonMaze')&&
    html.includes('function dungeonCollide')&&html.includes('⬇ Вниз · 2 этаж')&&
    html.includes('stairs down at the far end'));
  ok('battle calmer and prettier: slower, slash arcs, rings, sparkles',
    html.includes('BATTLE_SPEED=0.72')&&html.includes('function slashFx')&&
    html.includes('function ringFx')&&html.includes('function sparkleFx')&&
    html.includes('brief telegraph: the ! flashes')&&html.includes('ambient petals'));
  ok('map exits at path ends, no signposts',html.includes('const MAP_EXITS=')&&
    html.includes("label:'🏘 В город'")&&html.includes("label:'🕳 В пещеру'")&&
    html.includes('function drawMapExits')&&html.includes('function checkMapExits')&&
    html.includes('requestTravel(inside.to)'));
  ok('no big signposts on the interactive map, brown hen is a hen',
    !html.includes("loadSprite('signpost')")&&html.includes('no signposts on the map')&&
    html.includes("const cols=['chicken-white','chicken-brown','chicken-golden']"));
  ok('no spawn text label on the map',!html.includes('скоро '+'моб'));
  ok('rustle sound before mob appears',html.includes('function playRustle')&&html.includes('seenWarnings')&&html.includes('createBufferSource'));
  ok('market is three picture layers',html.includes('assets/market-street.webp')&&html.includes('function drawMarketLayers')&&
    html.includes("loadSprite('market-merchant-'+st.kind)")&&html.includes("loadSprite('market-stall-'+st.kind)"));
  ok('market stalls still open shops',html.includes("openShop('smith')")&&html.includes("openShop('armor')")&&
    html.includes("openShop('food')")&&html.includes("openShop('dragonGear')"));
  ok('city: fountain clickable without label, market street, guard twice as big with label by forest, healer full legs by door, elder raised whole behind fountain',
    html.includes('function drawCityLayers')&&!html.includes('function drawStallFront')&&
    !html.includes("'⛲ Фонтан',50")&&html.includes("{invisible:true,w:46,h:28,aria:'Фонтан'}")&&
    html.includes("['🛒 Рынок',53,38,()=>goLoc('market')]")&&
    html.includes("['🌲 Лес',86,96,()=>goLoc('forest')]")&&
    html.includes("loadSprite('npc-guard'),0,0,200")&&html.includes('twice as big as before, full figure with')&&
    html.includes("['🛡 Страж',86,53,()=>guardTalk()]")&&html.includes('his label is back above him')&&
    !html.includes("drawPictureRect(c,'city-healer-shop-front'")&&
    html.includes('no counter layer over her, legs visible')&&
    html.includes("loadSprite('npc-elder'),665,352")&&html.includes('twice as tall as before')&&
    html.includes("loadSprite('npc-healer'),132,396")&&html.includes("npc-healer'),132,396+Math.sin(t*1.6)*0.9,124")&&
    html.includes("['💗 Лекарь',13,46")&&html.includes("['👴 Старейшина',69,37")&&
    !html.includes("npc-guard'),0,0,100")&&!html.includes("npc-elder'),625,398")&&html.includes('?v=batch29')&&
    html.includes("drawPictureRect(c,'city-fountain-front'")&&
    html.includes("elder:'npc-elder'")&&html.includes('👴 Старейшина')&&
    !html.includes("['healer',158,0.0,'market-stall-food']"));
  ok('rider window plain bg with equipment slots',html.includes('plain background picture, no objects')&&html.includes("'Шлем'")&&html.includes("'Наручи'")&&html.includes("'Оружие'"));
  ok('bag like Ultima Online: items lie inside, draggable, weight below',
    html.includes('Ultima Online style')&&html.includes('S.bagPos')&&
    html.includes('pointerdown')&&html.includes('setPointerCapture')&&
    html.indexOf('id="bagGrid"')<html.indexOf('id="bagWeight"')&&
    html.includes('перетаскивать мышкой или пальцем'));
  ok('battle attack cooldowns, no nonstop fists',
    html.includes('attackCd')&&html.includes('b.punchCd=0.95')&&
    html.includes('b.swordCd=1.25')&&html.includes('function refreshBattleCdButtons')&&
    html.includes('no nonstop fists')&&html.includes('!e.repeat'));
  ok('gather only by pressing the resource, never by walking up',
    html.includes('pendingGather')&&html.includes('gathering only by pressing')&&
    !html.includes('walk up to a resource and the ring starts turning'));
  ok('different ring pictures by kind, worn rings change in rider window',
    html.includes('function ringImg')&&html.includes("'item-ring-'+r.kind")&&
    !html.includes("img:'assets/item-ring.webp"));
  ok('bag window cells, no bag text card',html.includes('id="bagOverlay"')&&html.includes('function renderBag')&&!html.includes('Сумка и броня'));
  ok('three ring slots on one hand',html.includes('rings:[null,null,null]')&&html.includes('кольца на руку')&&html.includes('три кольца'));
  ok('loot rings drop and equip from bag',html.includes('function rollLoot')&&html.includes('function equipRing')&&html.includes('Выпало кольцо'));
  ok('shield slot, shop, loot and equip',html.includes("['shield','🛡️','Щит'")&&html.includes('function equipShield')&&
    html.includes('Крепкий щит')&&html.includes('броня заметно растёт')&&html.includes('Выпал щит')&&html.includes('a worn shield is armour too'));
  ok('bag icon is a neutral pouch, no pink backpack',!html.includes('🎒')&&html.includes('class="bagIco"'));
  ok('bag shows only owned items, no zeroes',html.includes('if(S[a[0]]>0)out.push'));
  ok('starting location is your home, mage speaks from crystal ball',html.includes("room:{name:'🏠 Твой дом'")&&
    html.includes('"🏠 Твой дом":"🏠 Your home"')&&!html.includes('Комната мага')&&
    html.includes("loadSprite('crystal-ball')")&&!html.includes('function drawCrystalBall')&&
    !html.includes('drawMage(c,470,525')&&html.includes('🔮 Волшебный шар')&&
    html.includes('🔮 Маг из шара')&&html.includes('mage speaks from the crystal ball picture')&&
    html.includes('В его стекле дремлет туман')&&
    html.includes('сдай его магу через волшебный шар')&&
    html.includes('lively:!asleep')&&html.includes('tail wagging')&&html.includes('crystal ball picture standing ON the table')&&html.includes('animated glow'));
  ok('location texts atmospheric, no click instructions',!html.includes('кликай по ним')&&
    !html.includes('Кликни по')&&!html.includes('кликни по')&&!html.includes('Кликай по')&&
    !html.includes('click them')&&!html.includes('Click the crystal ball')&&
    html.includes('Город встречает фонтаном, запахом трав')&&
    html.includes('The town greets you with its fountain')&&
    html.includes('Лес дышит прохладой и смолой')&&
    html.includes('The forest breathes cool air and resin'));
  ok('location pictures farther, small foreground people and stalls',
    html.includes('id="sceneBackdrop"')&&html.includes('function sceneView')&&
    html.includes('Location pictures farther away')&&html.includes('small people inside the big city picture')&&
    html.includes('small people inside the big city picture')&&
    html.includes('ground:508,k:0.62')&&html.includes('342*st.k')&&
    !html.includes('drawLayerSprite(c,stall,st.x,532,342)')&&
    !html.includes('drawNPC(c,0,452-bob,1.02')&&
    html.includes('S.dragon.level<YARD_DRAGON_LEVEL')&&html.includes('drawDragon(c,eating?672:740,502,0.66'));
  ok('backyard from home, dragon lives there, chickens and eggs',
    html.includes("yard:{name:'🌿 Задний двор',img:'assets/yard.webp'")&&
    html.includes('room:{city:5,yard:2}')&&html.includes('yard:{room:2}')&&
    html.includes('function drawYardLayers')&&html.includes('function ensureYard')&&
    html.includes('function collectEggs')&&html.includes('EGG_INTERVAL_MS=12*60*60*1000')&&html.includes('couple of eggs a day')&&
    html.includes("'chicken-white'")&&html.includes('chickens:1')&&
    html.includes("['🌿 Задний двор',12,90")&&html.includes("['🏠 В дом',50,15")&&
    html.includes("['🥚 Собрать яйца',20,35")&&html.includes('YARD_DRAGON_LEVEL=10')&&
    html.includes("drawPictureRect(c,bowlFoodNow==='meat'?'meat-bowl':'empty-bowl',616-38,486-52,76,52)")&&html.includes('exactly the same size')&&
    html.includes('function feedDragon')&&html.includes('BOWL_EAT_MS=6000')&&
    html.includes('bowlMeat:0,bowlEatUntil:0')&&html.includes("'__bowl__'")&&
    html.includes('Миска пустая')&&html.includes('над миской идёт таймер')&&
    !html.includes("['🍖 Миска',62,82")&&
    html.includes('Курочка для заднего двора')&&html.includes("['eggs','🥚','Яйца',8]"));
  ok('yard has no home ball, bowl or cold box; they stay in the house',
    !html.slice(html.indexOf('function drawYardLayers'),html.indexOf('function drawScene')).match(/crystal-ball|cold-box|meat-bowl|empty-bowl/)&&
    html.includes("drawSprite(c,loadSprite('crystal-ball'),bx,by")&&
    html.includes("const cbx=838,cby=438")&&html.includes('contact shadow under the box')&&
    html.includes('c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,960,540)')&&
    html.includes('home ball/bowl/cold box never linger in the yard')&&
    html.includes('requestAnimationFrame(frame); // schedule first'));
  ok('meat in the home bowl: meat picture, timer ring, dragon dances by the bowl',
    html.includes("drawPictureRect(c,bowlFoodNow==='meat'?'meat-bowl':'empty-bowl'")&&
    html.includes('bowlSecondsLeft()')&&html.includes('dance:eating')&&
    html.includes('meat in the bowl: he dances by it while the timer runs'));
  ok('awake dragon at home draws; reload stays where you were, battle stays battle',
    // regression: lively branch used undefined feetPad, frame threw, dragon invisible
    !html.slice(html.indexOf('function drawDragon'),html.indexOf('function drawMob')).includes('feetPad')&&
    html.includes('shadow right under the feet at home')&&
    html.includes('reload stays where you were, not home')&&
    html.includes('arriveLoc(loc,null,fresh?null:S.pos)')&&
    html.includes('function persistBattle()')&&html.includes('S.battleSave')&&
    html.includes('refreshed in battle: still in battle until you win or fall')&&
    html.includes("sendWS({t:'battleJoin',mobId:battle.mobId})")&&
    html.includes('⚔ Бой продолжается!')&&html.includes('⚔ The battle goes on!')&&
    html.includes("['__dragonHome__',80,97")&& // label at the very bottom, dragon visible on a phone
    html.includes('try{drawScene();}catch(e)'));
  ok('every picture is a file in assets, no code-drawn pictures',
    !html.includes('function drawRiderCode')&&!html.includes('function drawDragonCode')&&
    !html.includes('function drawMobCode')&&!html.includes('function drawNPCCode')&&
    !html.includes('function drawCrystalBall')&&!html.includes('function drawStallFront')&&
    html.includes('every picture is a file in assets'));
  ok('dungeon skeletons and monsters, no beasts underground',
    html.includes("skeleton:{name:'скелет'")&&html.includes("boneKnight:{name:'костяной рыцарь'")&&
    html.includes('no beasts underground')&&html.includes('dungeon is genuinely hard')&&
    html.includes('aggroR()'));
  ok('rare dungeon chests, anti-farm cooldown',
    html.includes('roomChests')&&html.includes("loadSprite(ch.opened?'chest-open':'chest-closed')")&&
    html.includes('pendingChest')&&html.includes('Сундуки не любят жадных'));
  ok('creatures named properly in game texts',!/моб/i.test(html));
  ok('world chat in client with author location',html.includes('Мировой чат')&&html.includes('Написать всему миру')&&
    html.includes('seenChatIds')&&html.includes("LOCS[msg.loc].name")&&!html.includes('Чат локации'));
  ok('interactive map facing: rider mirrored by native picture direction, dragon and creatures toward movement',
    html.includes("function riderNativeFace(app){return app&&app.gender==='boy'?-1:1;}")&&
    html.includes('const riderFlip=face!==riderNativeFace(app)')&&
    html.includes('drawSprite(c,riderSprite(app),0,0,h,riderFlip,pose.moving')&&
    html.includes('walking left showed the rider looking right')&&
    html.includes('drawSprite(c,im,0,0,h,face>0,(pose.moving||act>0.05)')&& // dragon picture faces left
    html.includes("drawSprite(c,loadSprite('mob-'+type),0,0,165*s,f<0,")&& // creature pictures face right
    html.includes("prev.face=x>prev.x?1:-1")&&
    html.includes('mapFace=pos.x>mapPrevPos.x?1:-1'));
  ok('victory loot announced to whole world in world chat',
    html.includes('function lootChatText')&&html.includes("msg.kind==='loot'")&&
    html.includes('visible to the whole world')&&
    html.includes('весь мир видит добычу в мировом чате')&&
    html.includes("t:'lootAnnounce'")&&html.includes('function announceLootWorld'));
  ok('online window with clickable rider profiles',html.includes('id="onlineOverlay"')&&html.includes('id="profileOverlay"')&&
    html.includes('Всадники онлайн')&&html.includes('function openProfile')&&html.includes('function renderOnlineList')&&
    html.includes('function renderProfile')&&html.includes("b.className='presenceNick'"));
  ok('profile shows appearance, dragon, level and worn gear',html.includes('function drawEquipmentWindow')&&
    html.includes('profileGearChips')&&html.includes('Сейчас:')&&html.includes('Надето:')&&html.includes('function syncProfile'));
  ok('battle is oblique 2D arena with free movement and jump',html.includes('oblique 2D arena')&&
    html.includes('function arenaScale')&&html.includes('keys.Space')&&html.includes('keys.KeyW')&&
    html.includes('data-k="up"')&&html.includes('Прыгнул над ударом'));
  ok('only really nearby visible creatures join the battle',html.includes('function battleJoiners')&&
    html.includes('ARENA_JOIN_R=175')&&html.includes('ARENA_JOIN_PLAYER_R=280')&&
    html.includes('ARENA_MAX_FOES=4')&&html.includes('присоединились к бою:')&&
    html.includes('В бою: ')&&html.includes('b.enemies'));
  ok('battle camera twice as far and higher above, dragon arena picture',html.includes('camera twice as far and higher above')&&
    html.includes('ARENA_TOP=205')&&html.includes('return 0.40+')&&
    html.includes('pastel dragon arena')&&html.includes('no code-drawn field markings')&&
    !html.includes('perspective lines converging'));
  ok('no battle invitation, orange circle to step into, loot history in chat',
    !html.includes('battleInvite')&&!html.includes('BattleInvite')&&!html.includes('battleJoinBtn')&&
    html.includes('connect();arriveLoc(loc,null,fresh?null:S.pos)')&&
    html.includes('оранжевый круг')&&html.includes('Приглашений нет')&&
    html.includes('function checkBattleCircles')&&html.includes('function approachBattleCircle')&&
    html.includes('roomBattles')&&html.includes('⚔ БОЙ')&&
    html.includes("t:'battleStart'")&&html.includes("t:'battleJoin'")&&
    html.includes("t:'battleHit'")&&html.includes('function applyBattleLoot')&&
    html.includes('function addLootChat')&&html.includes('выпало ')&&!html.includes('% урона')&&!html.includes('лут достался тебе')&&
    html.includes('kind:\'ally\'')&&html.includes('b.myDamage'));
  ok('no attacking from across the map: click walks up close first',
    html.includes('pendingAttack')&&
    html.includes('no attacking from across the map')&&
    html.includes('Math.hypot(mob.x-pos.x,mob.y-pos.y)<=aggroR()')&&
    html.includes('бой начнётся, когда подойдёшь вплотную')&&
    !html.includes('if(mob){cancelGather();startBattle(mob.type,mob.id,false);return;}'));
  ok('no sword, no sword strike: button greyed with reason, fist remains',
    html.includes("kind==='sword'")&&html.includes('if(!S.sword)')&&
    html.includes('У тебя нет меча. Купи меч на рынке, а пока бей кулаком')&&
    html.includes('noSword')&&html.includes("b.classList.toggle('noSword',!S.sword)")&&
    !html.includes('без меча слабее'));
  ok('rider always faces the enemy in battle, not run direction',
    html.includes('function faceNearestEnemy')&&
    html.includes('rider always faces the nearest foe')&&
    html.includes('faceNearestEnemy(b); // after moving')&&
    !html.includes('if(mx)b.pface=mx'));
  ok('swords mark rider and foes on interactive map during battle',
    html.includes('crossed swords bounce over the rider')&&html.includes('⚔ В БОЮ')&&
    html.includes('foeIds'));
  ok('no face variants in editor, sprite face only',!html.includes('faceRow')&&
    !html.includes('Милое')&&!html.includes('Веснушки')&&!html.includes('Сонное')&&
    !html.includes('app.face===1')&&!html.includes('app.face===2')&&html.includes('face:0'));
  ok('hints one situational strip under map, no giant window',!html.includes('hintOverlay')&&
    !html.includes('Подсказки всаднику')&&html.includes('id="hintBar"')&&
    html.indexOf('id="hintBar"')>html.indexOf('id="chatBox"')&&html.indexOf('id="hintBar"')<html.indexOf('id="dialogue"')&&html.includes('const HINTS=[')&&
    html.includes('function updateHint')&&html.includes('function closeHint')&&
    html.includes('HINT_COOLDOWN_MS=15000')&&html.includes('markHintSeen'));
  ok('dragon home button, curled sleep Zzz, ready hopping',html.includes('function dragonHomeLabel')&&
    html.includes('Оставить дракона дома')&&html.includes('Взять дракона с собой')&&
    html.includes('curled up')&&html.includes('Zzz rising')&&!html.includes('ля-ля-ля')&&!html.toLowerCase().includes('la-la-la')&&html.includes('♫')&&html.includes('♪')&&
    html.includes('ready:S.dragon.accompany&&!asleep'));
  ok('healer sells health jar with target choice',html.includes('function useHealthJar')&&html.includes("openShop('healer')")&&
    html.includes('id="healDragon"')&&html.includes('Банка здоровья')&&!html.includes('не забывай кормить, всадник'));
  ok('batch: healer under location, red heart jar, sleep, regen, pigeons, quest6, shop cells, armour levels, bag weight, dragon beside rider, hunger at home',
    html.indexOf('id="chatBox"')<html.indexOf('id="dialogue"')&&html.indexOf('id="shopCard"')>html.indexOf('id="dialogue"')&&
    html.includes('assets/health-jar.webp')&&html.includes('>Лечить себя</button>')&&!html.includes('>🧑 Себя</button>')&&
    html.includes('SLEEP_SECONDS=60')&&html.includes('function updateSleep')&&html.includes('health comes back by itself, but slowly')&&
    html.includes('fullness drains')&&html.includes('while he fusses around the house awake')&&
    html.includes('курлык-курлык')&&html.includes("aria:'Голубь'")&&
    html.includes('Собери в лесу 6 вещей')&&html.includes("goal:'gather6',need:6")&&
    html.includes('function clawFx')&&html.includes('claw marks of a bite')&&
    html.includes('Твоя сумка — продать')&&html.includes("dragonGear:[['crystal'")&&
    html.includes('GEAR_CATALOG')&&html.includes('Рыцарские штаны')&&html.includes('BAG_LIMIT_KG=20')&&
    html.includes('function bagWeight')&&html.includes('Вес сумки')&&
    html.includes('dragonBeside:S.dragon.accompany?dragonDef():null')&&
    html.includes('taken along: the dragon stands beside the rider')&&
    !html.includes('На интерактивной карте видно')&&html.includes('loot not always')&&html.includes('much more HP: battles last')&&html.includes('smaller blows, longer fights')&&html.includes('health jar during battle')&&html.includes('data-k="heal"')&&html.includes('bare fists barely hurt bones')&&html.includes('unarmoured riders really feel bites')&&html.includes('mirror the picture toward where it walks')&&html.includes('creature mirrors and hops toward where it walks'));
  const img=await fetch('http://127.0.0.1:'+PORT+'/assets/room.webp');
  ok('room image served',img.status===200);
  // assets are served dynamically, no name whitelist: every image file
  // physically in assets/ must be reachable, including the newest ones
  {const fs=require('fs'),path=require('path');
   const files=fs.readdirSync(path.join(__dirname,'assets'))
     .filter(f=>/\.(webp|png|jpe?g|gif|svg|avif|ico|bmp)$/i.test(f));
   let allOk=files.length>0;
   for(const f of files){
     const r=await fetch('http://127.0.0.1:'+PORT+'/assets/'+encodeURIComponent(f));
     if(r.status!==200)allOk=false;}
   ok('every picture in assets/ served dynamically ('+files.length+' files, no whitelist)',allOk);
   for(const f of ['npc-elder.webp','city-healer-shop-front.webp','city-fountain-front.webp','empty-bowl.webp']){
     const r=await fetch('http://127.0.0.1:'+PORT+'/assets/'+f);
     ok('new picture served '+f,r.status===200&&(r.headers.get('content-type')||'').includes('image/webp'));}
   const trav=await fetch('http://127.0.0.1:'+PORT+'/assets/%2e%2e%2fserver.js');
   ok('assets path traversal blocked',trav.status===403||trav.status===404);
   const src=await fetch('http://127.0.0.1:'+PORT+'/server.js');
   ok('server source not public',src.status===404);}
  for(const a of ['ui-texture.webp','battle-bg.webp','mage.webp','dragon-red.webp','rider-girl-0.webp','mob-wolf.webp','forest-deep.webp','forest-thicket.webp','map-forest-ground.webp','map-forest-deep-ground.webp','map-forest-thicket-ground.webp','map-cave-ground.webp','map-dungeon-ground.webp','map-cave-entrance.webp','cave.webp','storage-chest-1.webp','storage-chest-2.webp','map-sky-ground.webp','map-tree-1.webp','map-tree-5.webp','map-tree-6.webp','map-rock-1.webp','tavern.webp','npc-innkeeper.webp','tavern-ale.webp','tavern-card-back.webp','map-sakura-1.webp',
    'market-street.webp','market-merchant-smith.webp','market-merchant-armor.webp','market-merchant-food.webp','market-merchant-dragon.webp',
    'market-stall-smith.webp','market-stall-armor.webp','market-stall-food.webp','market-stall-dragon.webp']){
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
  ok('resources are scarce, at most 10 on the bigger map',roomMsg&&roomMsg.resources.length>=3&&roomMsg.resources.length<=10);
  ok('world is 3200x1600, twice as big, mobs/resources inside it',roomMsg&&roomMsg.mobs.length>=16&&
    roomMsg.mobs.every(m=>m.x>=0&&m.x<=3200&&m.y>=0&&m.y<=1600)&&roomMsg.resources.every(r=>r.x>=0&&r.x<=3200&&r.y>=0&&r.y<=1600)&&
    html.includes('const WORLD_W=3200,WORLD_H=1600')&&html.includes('<canvas id="map" width="3200" height="1600">'));
  // mobs spread over the whole map: one per 400x400 home zone, not clustered in the middle
  const mobZones=roomMsg?roomMsg.mobs.map(m=>Math.floor(m.x/400)+Math.floor(m.y/400)*8):[];
  ok('mobs spread over map zones',new Set(mobZones).size>=14);
  ok('mobs not concentrated in the middle',roomMsg&&roomMsg.mobs.filter(m=>m.x>1200&&m.x<2000&&m.y>600&&m.y<1000).length<=4);
  ok('entry point not on a mob',roomMsg&&roomMsg.players.every(p=>roomMsg.mobs.every(m=>Math.hypot(m.x-p.x,m.y-p.y)>=200)));
  for(const a of ['rider-girl-0.webp','rider-girl-1.webp','rider-girl-2.webp','rider-girl-3.webp','rider-boy-0.webp','rider-boy-1.webp','rider-boy-2.webp','rider-boy-3.webp']){
    const r=await fetch('http://127.0.0.1:'+PORT+'/assets/'+a);
    ok('rider sprite served '+a,r.status===200);}
  // world chat: a forest message reaches a rider in the city too,
  // with the author's location attached
  clients[6].ws.send(JSON.stringify({t:'loc',loc:'city'}));await wait(300);
  clients[0].ws.send(JSON.stringify({t:'chat',text:'привет всему миру'}));
  const chat=await waitFor(clients[6],m=>m.t==='chat'&&m.msg.text==='привет всему миру');
  ok('world chat reaches other locations',!!chat);
  ok('world chat message carries author location and id',!!chat&&chat.msg.loc==='forest'&&!!chat.msg.id&&chat.msg.nick==='Игрок0');
  // history survives moving: after changing location the same history
  // (with the forest message) is sent again, not an empty location chat
  clients[6].ws.send(JSON.stringify({t:'loc',loc:'market'}));await wait(300);
  const movedLoc=[...clients[6].msgs].reverse().find(m=>m.t==='loc'&&m.loc==='market');
  ok('chat history kept after moving location',!!movedLoc&&Array.isArray(movedLoc.chat)&&
    movedLoc.chat.some(m=>m.text==='привет всему миру'&&m.loc==='forest'));
  // rider profile page data: appearance, dragon level and worn gear are
  // shared with everyone online, whoever clicks the rider in the list
  clients[0].ws.send(JSON.stringify({t:'hello',nick:'Игрок0',level:4,dragonColor:'purple',dragonLevel:3,
    app:{gender:'boy',hair:2,color:5,face:1},armor:{helmet:true,boots:true,evil:true},sword:true,shield:2,
    rings:[{kind:'ember',tier:2},null,{kind:'heart',tier:3}],dragonGear:['седло','взлом']}));
  const profMsg=await waitFor(clients[1],m=>m.t==='presence'&&m.players.some(p=>p.nick==='Игрок0'&&p.shield===2));
  const prof=profMsg&&profMsg.players.find(p=>p.nick==='Игрок0');
  ok('presence carries profile: app, dragon level, gear',!!prof&&prof.level===4&&prof.dragon==='purple'&&prof.dragonLevel===3&&
    prof.app.gender==='boy'&&prof.app.hair===2&&prof.app.color===5&&prof.app.face===0&&prof.armor.helmet===true&&prof.armor.boots===true&&
    prof.sword===true&&prof.rings[0].kind==='ember'&&prof.rings[2].tier===3);
  ok('profile gear whitelisted on server',!!prof&&!prof.armor.evil&&prof.dragonGear.length===1&&prof.dragonGear[0]==='седло');
  // absurd profile values are clamped, unknown ring kinds dropped
  clients[2].ws.send(JSON.stringify({t:'hello',nick:'Игрок2',level:999,dragonColor:'rainbow',dragonLevel:999,
    app:{gender:'x',hair:99,color:99,face:99},armor:{},sword:false,shield:99,
    rings:[{kind:'evil',tier:99}],dragonGear:[]}));
  const badMsg=await waitFor(clients[1],m=>m.t==='presence'&&m.players.some(p=>p.nick==='Игрок2'&&p.level===99));
  const bad=badMsg&&badMsg.players.find(p=>p.nick==='Игрок2');
  ok('profile values clamped and sanitised',!!bad&&bad.dragon==='green'&&bad.dragonLevel===99&&bad.shield===3&&
    bad.app.gender==='girl'&&bad.app.hair===3&&bad.app.color===8&&bad.app.face===0&&bad.rings[0]===null&&bad.rings.length===3);
  // safe location has no interactive room
  clients[6].ws.send(JSON.stringify({t:'loc',loc:'city'}));
  await wait(400);
  const cityLoc=[...clients[6].msgs].reverse().find(m=>m.t==='loc'&&m.loc==='city');
  ok('city is safe, no room',cityLoc&&cityLoc.room===null);
  // online list is global: a forest rider sees the city rider too, with location
  const globalMsg=await waitFor(clients[0],m=>m.t==='presence'&&m.players.some(p=>p.nick==='Игрок6'&&p.loc==='city'));
  ok('online list shows riders on any location',!!globalMsg&&globalMsg.players.length>=7&&
    globalMsg.players.every(p=>typeof p.loc==='string'&&typeof p.level==='number'));
  // co-op battle: nobody is invited; a big orange circle around the
  // fighting rider and creature shows on the map, a neighbour steps
  // into the circle of their own accord and flies in, shared enemy
  // health, loot rolled among participants with at least 30% damage
  const idOf=c=>(c.msgs.find(m=>m.t==='welcome')||{}).id;
  const coopRoom=[...clients[0].msgs].reverse().find(m=>m.t==='room');
  const coopMob=coopRoom.mobs[0];
  clients[0].ws.send(JSON.stringify({t:'pos',x:coopMob.x,y:coopMob.y}));
  clients[1].ws.send(JSON.stringify({t:'pos',x:coopMob.x+30,y:coopMob.y}));
  clients[3].ws.send(JSON.stringify({t:'pos',x:coopMob.x<1600?3150:50,y:coopMob.y<800?1550:50}));
  await wait(250);
  // far rider cannot start a battle from across the map either
  clients[3].ws.send(JSON.stringify({t:'battleStart',enemies:[{mobId:coopMob.id,type:coopMob.type,hp:100}]}));
  const farStartErr=await waitFor(clients[3],m=>m.t==='battleError'&&m.reason==='far');
  ok('battle cannot be started from afar, must walk up close',!!farStartErr&&
    !clients[3].msgs.some(m=>m.t==='battleStarted'));
  clients[0].ws.send(JSON.stringify({t:'battleStart',enemies:[{mobId:coopMob.id,type:coopMob.type,hp:100}]}));
  const started=await waitFor(clients[0],m=>m.t==='battleStarted');
  ok('battle session started on server',!!started&&started.enemies.length===1&&started.enemies[0].hp===100);
  const circleMsg=await waitFor(clients[1],m=>m.t==='room'&&started&&
    (m.battles||[]).some(b=>b.id===started.battleId));
  const circle=circleMsg&&circleMsg.battles.find(b=>b.id===started.battleId);
  ok('orange battle circle on map around rider and creature',!!circle&&circle.r>=200&&
    circle.mobIds.includes(coopMob.id)&&circle.playerIds.includes(idOf(clients[0]))&&
    Math.hypot(circle.x-coopMob.x,circle.y-coopMob.y)<=circle.r);
  await wait(300);
  ok('no invitation sent to neighbour or far rider',!!started&&
    !clients[1].msgs.some(m=>m.t==='battleInvite')&&!clients[3].msgs.some(m=>m.t==='battleInvite'));
  // far rider cannot join from afar: must walk into the orange circle
  clients[3].ws.send(JSON.stringify({t:'battleJoin',battleId:started.battleId}));
  const farErr=await waitFor(clients[3],m=>m.t==='battleError');
  ok('far rider cannot join without entering the circle',!!farErr&&
    !clients[3].msgs.some(m=>m.t==='battleJoined'&&m.battleId===started.battleId));
  clients[1].ws.send(JSON.stringify({t:'battleJoin',battleId:started.battleId}));
  const joined=await waitFor(clients[1],m=>m.t==='battleJoined'&&m.battleId===started.battleId);
  ok('ally flies into battle with shared enemies',!!joined&&joined.participants.length===2&&
    joined.enemies[0].mobId===coopMob.id&&joined.enemies[0].hp===100);
  const partMsg=await waitFor(clients[0],m=>m.t==='battleParticipant'&&m.battleId===started.battleId);
  ok('initiator sees ally join',!!partMsg&&partMsg.player.nick==='Игрок1');
  clients[1].ws.send(JSON.stringify({t:'battlePos',battleId:started.battleId,x:321,y:444,z:0,face:1}));
  const posMsg=await waitFor(clients[0],m=>m.t==='battlePos'&&m.battleId===started.battleId);
  ok('ally arena position relayed',!!posMsg&&posMsg.x===321&&posMsg.y===444);
  clients[0].ws.send(JSON.stringify({t:'battleHit',battleId:started.battleId,mobId:coopMob.id,dmg:60}));
  const hitMsg=await waitFor(clients[1],m=>m.t==='battleHit'&&m.battleId===started.battleId);
  ok('shared enemy health after initiator hit',!!hitMsg&&hitMsg.hp===40&&hitMsg.from===idOf(clients[0]));
  clients[1].ws.send(JSON.stringify({t:'battleHit',battleId:started.battleId,mobId:coopMob.id,dmg:40}));
  const loot1=await waitFor(clients[0],m=>m.t==='battleLoot'&&m.battleId===started.battleId);
  const loot1Ally=await waitFor(clients[1],m=>m.t==='battleLoot'&&m.battleId===started.battleId);
  ok('loot rolled among both 30%+ contributors',!!loot1&&!!loot1Ally&&
    loot1.shares[idOf(clients[0])]===60&&loot1.shares[idOf(clients[1])]===40&&
    loot1.eligible.includes(idOf(clients[0]))&&loot1.eligible.includes(idOf(clients[1]))&&
    [idOf(clients[0]),idOf(clients[1])].includes(loot1.winnerId)&&
    typeof loot1.meat==='number'&&typeof loot1.coins==='number');
  // the whole world sees the victory and the loot: a rider in the
  // city gets the loot line in world chat, with nick, creature, drop
  const lootWorld=await waitFor(clients[6],m=>m.t==='chat'&&m.msg.kind==='loot'&&
    m.msg.mobType===coopMob.type&&['Игрок0','Игрок1'].includes(m.msg.nick));
  ok('loot announced to whole world chat with nick and creature',!!lootWorld&&
    lootWorld.msg.loc==='forest'&&typeof lootWorld.msg.meat==='number'&&
    typeof lootWorld.msg.coins==='number'&&!!lootWorld.msg.id);
  ok('world loot line matches the rolled loot',!!lootWorld&&
    lootWorld.msg.nick===loot1.winnerNick&&lootWorld.msg.meat===loot1.meat&&
    lootWorld.msg.coins===loot1.coins);
  // and it stays in world chat history after moving location
  clients[6].ws.send(JSON.stringify({t:'loc',loc:'market'}));await wait(300);
  const lootHistory=[...clients[6].msgs].reverse().find(m=>m.t==='loc'&&m.loc==='market');
  ok('loot line kept in world chat history',!!lootHistory&&
    lootHistory.chat.some(m=>m.kind==='loot'&&m.mobType===coopMob.type));
  clients[6].ws.send(JSON.stringify({t:'loc',loc:'city'}));await wait(200);
  // local-fallback loot announcement is sanitised and clamped
  clients[0].ws.send(JSON.stringify({t:'lootAnnounce',mobType:'wolf',meat:999,coins:5,
    loot:{kind:'ring',ring:{kind:'ember',tier:99}}}));
  const lootLocal=await waitFor(clients[6],m=>m.t==='chat'&&m.msg.kind==='loot'&&
    m.msg.mobType==='wolf'&&m.msg.nick==='Игрок0'&&m.msg.meat===99);
  ok('local loot announcement reaches world, values clamped',!!lootLocal&&
    lootLocal.msg.meat===99&&lootLocal.msg.loot.ring.tier===3);
  const end1=await waitFor(clients[1],m=>m.t==='battleEnd'&&m.battleId===started.battleId);
  ok('co-op battle ends for ally too',!!end1&&end1.win===true);
  await wait(400);
  const afterCoop=[...clients[0].msgs].reverse().find(m=>m.t==='room');
  ok('defeated creature removed from map by server',!!afterCoop&&!afterCoop.mobs.some(m=>m.id===coopMob.id));
  // one poke earns no loot: ally deals only 10%, initiator keeps the loot
  const coopMob2=afterCoop.mobs[0];
  clients[0].ws.send(JSON.stringify({t:'pos',x:coopMob2.x,y:coopMob2.y}));
  clients[1].ws.send(JSON.stringify({t:'pos',x:coopMob2.x+30,y:coopMob2.y}));
  await wait(250);
  clients[0].ws.send(JSON.stringify({t:'battleStart',enemies:[{mobId:coopMob2.id,type:coopMob2.type,hp:100}]}));
  const started2=await waitFor(clients[0],m=>m.t==='battleStarted'&&started&&m.battleId!==started.battleId);
  clients[1].ws.send(JSON.stringify({t:'battleJoin',battleId:started2.battleId}));
  await waitFor(clients[1],m=>m.t==='battleJoined'&&m.battleId===started2.battleId);
  clients[0].ws.send(JSON.stringify({t:'battleHit',battleId:started2.battleId,mobId:coopMob2.id,dmg:90}));
  await wait(200);
  clients[1].ws.send(JSON.stringify({t:'battleHit',battleId:started2.battleId,mobId:coopMob2.id,dmg:10}));
  const loot2=await waitFor(clients[1],m=>m.t==='battleLoot'&&m.battleId===started2.battleId);
  ok('one poke under 30% earns no loot',!!loot2&&loot2.shares[idOf(clients[1])]===10&&
    !loot2.eligible.includes(idOf(clients[1]))&&loot2.winnerId===idOf(clients[0]));
  await wait(400);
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
  await wait(400);
  const afterCollect=[...c0.msgs].reverse().find(m=>m.t==='room');
  ok('no instant resource respawn, count drops',afterCollect&&afterCollect.resources.length===rm.resources.length-1);
  ok('resources have rare flag',rm.resources.every(r=>typeof r.rare==='boolean'));
  // mob respawn: warning sign first, far from every rider, then the mob appears there
  const beforeKill=[...c0.msgs].reverse().find(m=>m.t==='room');
  const victim=beforeKill.mobs[0];const mark=c0.msgs.length;
  c0.ws.send(JSON.stringify({t:'kill',id:victim.id}));
  let warnMsg=null;
  for(let i=0;i<400&&!warnMsg;i++){warnMsg=c0.msgs.slice(mark).find(m=>m.t==='room'&&m.warnings&&m.warnings.length);if(!warnMsg)await wait(50);}
  ok('spawn warning appears before mob',!!warnMsg);
  const warn=warnMsg&&warnMsg.warnings[0];
  ok('warning spot at least 260 from every rider',!!warn&&warnMsg.players.every(p=>Math.hypot(warn.x-p.x,warn.y-p.y)>=260));
  ok('mob not back yet during warning',!!warnMsg&&warnMsg.mobs.length===beforeKill.mobs.length-1);
  let backMsg=null;
  // first room state where the new mob actually appears (other
  // warnings may still be active; waiting for none lets it wander off)
  for(let i=0;i<200&&!backMsg;i++){backMsg=c0.msgs.slice(mark).find(m=>m.t==='room'&&
    m.mobs.some(mb=>!beforeKill.mobs.some(o=>o.id===mb.id)));if(!backMsg)await wait(50);}
  const newMob=backMsg&&backMsg.mobs.find(m=>!beforeKill.mobs.some(o=>o.id===m.id));
  ok('mob appears after warning at warned spot',!!newMob&&!!warn&&Math.hypot(newMob.x-warn.x,newMob.y-warn.y)<60);
  ok('spawned mob far from every rider, with spawn effect time',!!newMob&&backMsg.players.every(p=>Math.hypot(newMob.x-p.x,newMob.y-p.y)>=200)&&typeof newMob.spawnAt==='number');
  // deeper forest and dungeon floors exist on the server with rooms,
  // creatures outside the labyrinth walls, and scaled loot depth
  const deep=await client('Глубокий');
  deep.ws.send(JSON.stringify({t:'hello',nick:'Глубокий',level:3,dragonColor:'green'}));
  for(const locId of ['forest2','forest3','dungeon1','dungeon2','dungeon3']){
    deep.ws.send(JSON.stringify({t:'loc',loc:locId}));await wait(350);
    const lm=[...deep.msgs].reverse().find(m=>m.t==='loc'&&m.loc===locId);
    const rm2=[...deep.msgs].reverse().find(m=>m.t==='room'&&m.loc===locId);
    ok('server location '+locId+' has interactive room',!!lm&&!!lm.room&&!!rm2&&rm2.mobs.length>=3);
    if(locId.startsWith('dungeon')){
      const walls=JSON.parse(html.match(/const DUNGEON_WALLS=(\[.*?\]);/)[1]);
      const inWall=(x,y,pad)=>walls.some(w=>x>w[0]-pad&&x<w[0]+w[2]+pad&&y>w[1]-pad&&y<w[1]+w[3]+pad);
      ok('dungeon creatures and resources outside walls '+locId,!!rm2&&
        rm2.mobs.every(m=>!inWall(m.x,m.y,20))&&rm2.resources.every(r=>!inWall(r.x,r.y,20)));
      ok('dungeon entry not inside wall '+locId,!!lm&&!inWall(lm.x,lm.y,10));
      ok('dungeon only skeletons and monsters '+locId,!!rm2&&rm2.mobs.length>=8&&
        rm2.mobs.every(m=>['skeleton','skeletonMage','imp','ghoul','wraith','boneKnight'].includes(m.type)));
      ok('dungeon chests rare, at most two '+locId,!!rm2&&Array.isArray(rm2.chests)&&rm2.chests.length<=2);
    }
  }
  deep.ws.close();
  // chase on departure: only a monster whose red ring already touched
  // the rider runs after them; merely close (150 away) never chases
  const chaser=await client('Уходящий');
  chaser.ws.send(JSON.stringify({t:'hello',nick:'Уходящий',level:1,dragonColor:'green'}));
  chaser.ws.send(JSON.stringify({t:'loc',loc:'forest'}));await wait(500);
  const chaseRoom=[...chaser.msgs].reverse().find(m=>m.t==='room'&&m.loc==='forest');
  const chaseMob=chaseRoom&&chaseRoom.mobs[0];
  // close but ring not touching: 150 from this mob, >82 from every mob
  let closePt=null;
  for(const m of chaseRoom.mobs)for(const [ox,oy] of [[150,0],[-150,0],[0,150],[0,-150],[120,120],[-120,-120]]){
    const pt={x:Math.max(30,Math.min(1570,m.x+ox)),y:Math.max(30,Math.min(770,m.y+oy))};
    if(chaseRoom.mobs.every(o=>Math.hypot(o.x-pt.x,o.y-pt.y)>100)){closePt=pt;break;}
    if(closePt)break;}
  if(closePt){chaser.ws.send(JSON.stringify({t:'pos',x:closePt.x,y:closePt.y}));await wait(200);
    chaser.ws.send(JSON.stringify({t:'travelChase',seconds:6}));await wait(500);
    const closeRoom=[...chaser.msgs].reverse().find(m=>m.t==='room');
    ok('merely close monster does not chase departure',!!closeRoom&&!closeRoom.mobs.some(m=>m.chasing));}
  // ring already touching: stand on the mob, then depart
  const latestRoom=[...chaser.msgs].reverse().find(m=>m.t==='room');
  const touchMob=latestRoom.mobs[0];
  chaser.ws.send(JSON.stringify({t:'pos',x:touchMob.x,y:touchMob.y}));await wait(200);
  chaser.ws.send(JSON.stringify({t:'travelChase',seconds:6}));await wait(600);
  const chaseMsg=[...chaser.msgs].reverse().find(m=>m.t==='room'&&m.mobs.some(x=>x.chasing));
  ok('ring-touched monster chases departing rider',!!chaseMsg&&
    chaseMsg.mobs.some(x=>x.id===touchMob.id&&x.chasing));
  chaser.ws.send(JSON.stringify({t:'travelChase',seconds:0}));await wait(300);
  const stoppedRoom=[...chaser.msgs].reverse().find(m=>m.t==='room');
  ok('chase stops when journey is cancelled or battle starts',!!stoppedRoom&&!stoppedRoom.mobs.some(m=>m.chasing));
  chaser.ws.close();
  // the world lives in the chat: grey ambient lines per location,
  // sometimes an interactive dropped coin; first rider there wins
  ok('ambient chat lines are grey and rare, with pigeon and market sneeze',
    html.includes('.ambientLine{color:#8b8496')&&html.includes('Голубь нагадил прямо на шлем стража')&&
    html.includes('Кто-то на рынке громко чихнул')&&html.includes('Поднять монетку')&&
    html.includes('Взять яблоко')&&html.includes('function addAmbient')&&
    html.includes('},150000);')&&!html.includes('},40000);')&&
    html.includes('a line every few minutes, not every minute'));
  const ambA=await client('Свидетель'),ambB=await client('Сосед'),ambC=await client('Дальний');
  for(const [c,nick,locId] of [[ambA,'Свидетель','market'],[ambB,'Сосед','market'],[ambC,'Дальний','city']]){
    c.ws.send(JSON.stringify({t:'hello',nick,level:1,dragonColor:'green'}));
    c.ws.send(JSON.stringify({t:'loc',loc:locId}));}
  await wait(400);
  const ambMsg=await waitFor(ambA,m=>m.t==='ambient'&&m.loc==='market'&&m.kind==='coin',9000);
  ok('interactive dropped coin appears in market chat',!!ambMsg);
  ok('grey location lines leave the chat when you leave the location',
    html.includes('function pruneAmbientLines')&&html.includes('d.dataset.loc=m.loc')&&
    html.includes('loc=id;S.loc=id;pruneAmbientLines()')&&
    html.includes('if(!m||m.loc!==loc)return;'));
  ok('ambient event only for riders in that location',
    !!ambMsg&&!ambC.msgs.some(m=>m.t==='ambient'&&m.id===ambMsg.id));
  if(ambMsg){
    ambC.ws.send(JSON.stringify({t:'ambientGrab',id:ambMsg.id}));await wait(400);
    ok('rider in another location cannot grab it',
      !ambC.msgs.some(m=>m.t==='ambientReward'&&m.id===ambMsg.id));
    ambB.ws.send(JSON.stringify({t:'ambientGrab',id:ambMsg.id}));
    const reward=await waitFor(ambB,m=>m.t==='ambientReward'&&m.id===ambMsg.id,3000);
    ok('first rider to pick up the coin gets +1 coin reward',!!reward&&reward.kind==='coin');
    const taken=await waitFor(ambA,m=>m.t==='ambientTaken'&&m.id===ambMsg.id,3000);
    ok('everyone there sees the coin is taken, and by whom',!!taken&&taken.nick==='Сосед');
    ambA.ws.send(JSON.stringify({t:'ambientGrab',id:ambMsg.id}));await wait(500);
    ok('second rider gets no reward for the same coin',
      !ambA.msgs.some(m=>m.t==='ambientReward'&&m.id===ambMsg.id));
  }
  ambA.ws.close();ambB.ws.close();ambC.ws.close();
  // batch: death costs durability + 20 coins, helmet unequip sticks,
  // no whetstone, sword repair/sharpen to +3, item pictures everywhere,
  // equipment slots clickable, eggs never pile up past a pair
  ok('death: gear durability drops and rescue costs 20 coins, into debt if needed',
    html.includes('const rescue=20;S.coins-=rescue;')&&
    html.includes('S.gearDur[id]=clamp(gearDur(id)-ri(16,25),0,100)')&&
    html.includes('Тебя вытащили с поля боя')&&html.includes('function armorRepairCost')&&
    html.includes('function durFactor'));
  ok('unequip helmet stays off (migration only once)',
    html.includes('if(!S.gearMigrated)')&&html.includes('S.armor[slot]=false;ensureGear()'));
  ok('no whetstone; smith repairs sword and sharpens to +3 expensively',
    !html.includes('Точильный камень')&&html.includes('Починить меч')&&
    html.includes('Наточить меч')&&html.includes('SHARPEN_COSTS=[120,220,360]')&&
    html.includes('swordDamageMul()')&&html.includes('Починить броню'));
  ok('all items are picture files in assets',
    ['helmet1','helmet3','armor2','boots3','sword','shield2','dragon-breastplate','saddle','ring','meat','crystal','flower','apple','egg']
      .every(n=>require('fs').existsSync('assets/item-'+n+'.webp'))&&
    html.includes("GEAR_CATALOG.forEach(g=>loadSprite('item-'+g.id))")&&
    html.includes('function drawItemImg')&&!html.includes("c.arc(headX,headY-8*s"));
  ok('equipment slots in rider window clickable with item detail',
    html.includes('function showCharItem')&&html.includes('charItemDetail')&&
    html.includes('EQUIP_SLOTS.find')&&html.includes('нажми на окошко снаряжения'));
  ok('eggs: pair waiting max, more hens slightly faster, no catch-up',
    html.includes('YARD_EGGS_MAX=2')&&html.includes('if(S.yardEggs>YARD_EGGS_MAX)S.yardEggs=YARD_EGGS_MAX')&&
    html.includes('function eggIntervalMs(chickens)')&&
    html.includes('EGG_INTERVAL_MS/(1+0.15*(n-1))')&& // each extra hen +15%
    html.includes('Чем больше курочек, тем немножко быстрее яйца.')&&
    html.includes('The more hens, the slightly faster the eggs.')&&
    html.includes("S.lastEggAt=Date.now(); // next egg after the hens' interval"));
  ok('cold magic cabinet at home: basket under window, lid, sparkles, holds 50 meat',
    html.includes('const COLD_BOX_MAX=50')&&html.includes('function openColdBox')&&
    html.includes('function putColdBox')&&html.includes('function takeColdBox')&&
    html.includes('Холодный магический шкафчик')&&html.includes('assets/cold-box.webp')&&
    require('fs').existsSync('assets/cold-box.webp')&&
    html.includes('const cbx=838,cby=438,cbH=118')&& // under the window, whole in the picture
    html.includes('no cropped edge, no absurd big shadow')&&
    html.includes("['❄️ Холодный магический шкафчик',84,86")&&
    html.includes('snowflakes drifting over the lid'));
  ok('meat is heavy, bag weight limits taking from the cabinet',
    html.includes('meat:2.5')&&html.includes('function coldBoxFit')&&
    html.includes('Math.floor((BAG_LIMIT_KG-bagWeight())/ITEM_WEIGHTS.meat')&&
    html.includes('Math.min(n,S.meat,COLD_BOX_MAX-S.coldBoxMeat)')&&
    html.includes('Math.min(n,S.coldBoxMeat,fit)'));
  const prof2=await client('Снаряжённый');
  prof2.ws.send(JSON.stringify({t:'hello',nick:'Снаряжённый',level:5,dragonColor:'green',
    armor:{helmet:true},gear:{helmet:'helmet3',armor:'armor2',boots:'evil1'},sword:true,swordPlus:3}));
  await wait(400);
  const pres=[...prof2.msgs].reverse().find(m=>m.t==='presence');
  const me=pres&&pres.players.find(x=>x.nick==='Снаряжённый');
  ok('server shares exact gear pieces and sword +3, rejects bad ids',
    !!me&&me.gear.helmet==='helmet3'&&me.gear.armor==='armor2'&&!me.gear.boots&&me.swordPlus===3);
  prof2.ws.close();
  // batch 11: no armor drawn on rider, worn out of bag, realistic bag
  // sizes, feed from bag, six hens max, rider faces foe, animated
  // battle, wolf bite lands after a brief telegraph
  ok('armor not drawn on rider sprite, rings unchanged',
    html.includes('worn armor is NOT drawn on the rider')&&
    !html.includes("drawItemImg(c,'item-'+gid('armor')")&&
    !html.includes("drawItemImg(c,'item-'+gid('helmet')")&&
    html.includes("drawItemImg(c,'item-ring-'+r.kind,x,y,34,false)"));
  ok('one apple is singular, many are plural',
    html.includes("name:S.apple===1?'Яблоко':'Яблоки'")&&
    html.includes("d[0]==='apple'&&S.apple===1?'Яблоко'"));
  ok('worn gear, sword, shield and rings are out of the bag',
    html.includes('if(S.equipped[g.slot]===g.id)return; // worn: not in the bag')&&
    html.includes('if(S.swordOwned&&!S.sword)')&&
    !html.includes('shieldWorn')&&!html.includes('ringWorn')&&
    html.includes('function toggleDragonGearSlot'));
  ok('bag item sizes realistic: armor third of bag, rings tiny',
    html.includes('function bagItemSize')&&html.includes('armor:152')&&
    html.includes("if(it.key.startsWith('ring:'))return 40;"));
  ok('dragon fed from meat in the bag, not only at home',
    html.includes('function feedDragonFromBag')&&
    html.includes("actionLabel:(a[0]==='meat'||a[0]==='eggs')?'Покормить дракона'")&&
    html.includes('Дракон поел прямо из сумки'));
  ok('hens max six in yard and shop',
    html.includes('const CHICKENS_MAX=6')&&
    html.includes('clamp(Math.floor(S.chickens),0,CHICKENS_MAX)')&&
    html.includes('(S.chickens||0)>=CHICKENS_MAX')&&
    !html.includes('Math.min(8,(S.chickens'));
  ok('rider leans and lunges toward the foe he faces',
    html.includes('lean:true')&&html.includes('faceNearestEnemy(b); // always turned to the foe')&&
    html.includes('sprite mirror alone was too subtle'));
  ok('battle animation: sword arc, fist lines, dragon dash, mob crouch/lunge',
    html.includes('function punchFx')&&html.includes('he dashes to the target, not teleports')&&
    html.includes('crouch, then stretch into the bite')&&
    html.includes('acting stretches him toward his target'));
  ok('wolf bite: brief telegraph, locked lunge, real damage',
    html.includes("e.windup=e.type==='wolf'?0.22:0.28")&&
    html.includes('locked-direction lunge')&&html.includes('dist<100&&!e.bit')&&
    html.includes("wolf:{name:'волк',hp:86,dmg:27")&&
    !html.includes('e.windup=0.42'));
  ok('rings sold at dragon shop by quality, worn rings stay on hand',
    html.includes("if(kind==='dragonGear')S.bagRings.forEach")&&
    html.includes('price:[0,25,55,110][r.tier||1]')&&
    html.includes('S.bagRings.splice(it.sellRing,1)')&&
    html.includes('rings from the bag are sold at the dragon shop'));
  ok('wing ribbons removed everywhere, old saves cleaned',
    !html.includes('Ленты на крылья')&&!html.includes('item-ribbons')&&
    html.includes("delete S.dragonGear['ленты на крылья']")&&
    !require('fs').existsSync('assets/item-ribbons.webp'));
  ok('dragon breastplate is for a dragon, saddle only at dragon level 10',
    html.includes('нагрудник именно для дракона')&&
    html.includes('if(S.dragon.level>=10)addBuy')&&
    html.includes('седло для дракона десятого уровня')&&
    html.includes("'assets/item-saddle.webp?v=batch29',10")&&
    require('fs').existsSync('assets/item-dragon-breastplate.webp')&&
    require('fs').existsSync('assets/item-saddle.webp'));
  // batch: tidy button, full bag labels, no sword on rider picture,
  // ring replace choice, private home and backyard
  ok('bag tidy button lays items in a neat grid, free dragging kept',
    html.includes('id="bagTidyBtn"')&&html.includes('🧺 Упорядочить')&&
    html.includes('function tidyBag')&&html.includes('S.bagScale=scale')&&
    html.includes('pointerdown')&&html.includes('setPointerCapture')&&
    html.includes('things lie scattered inside the bag, Ultima Online style'));
  ok('bag labels fully visible: wrap in cell, no ellipsis, room below picture',
    html.includes('function bagCellDims')&&html.includes('h:sz+Math.round(font*2.4)+12')&&
    html.includes('white-space:normal;overflow:visible')&&
    !html.includes('text-overflow:ellipsis;white-space:nowrap')&&
    html.includes("max-width:'+(dims.w-6)+'px"));
  ok('no sword drawn over rider in equipment window, sword only in its slot',
    !html.includes('weapon:who.sword')&&
    html.includes('no sword (and no armor) drawn over the rider picture')&&
    html.includes("['sword','🗡️','Оружие'")&&html.includes('weapon:S.sword'));
  ok('full ring slots ask which ring to replace, never swap silently',
    html.includes('pendingRingSwap')&&html.includes('data-ring-slot')&&
    html.includes('Какое кольцо снять и заменить?')&&
    html.includes('ringSwapCancel')&&!html.includes('swap the first'));
  ok('home and backyard private in client: no strangers in scene or presence',
    html.includes("const isPrivateLoc=id=>id==='room'||id==='yard'")&&
    html.includes('if(!isPrivateLoc(loc))presenceList.filter')&&
    html.includes('дом и задний двор — только твои'));
  ok('new batch texts translated to English',
    html.includes('"🧺 Упорядочить":"🧺 Tidy up"')&&
    html.includes('"Все три кольца уже надеты. Какое кольцо снять и заменить?":"All three rings are already worn.'));
  const homeA=await client('ДомашнийА'),homeB=await client('ДомашнийБ');
  for(const [c,nick] of [[homeA,'ДомашнийА'],[homeB,'ДомашнийБ']]){
    c.ws.send(JSON.stringify({t:'hello',nick,level:1,dragonColor:'green'}));
    c.ws.send(JSON.stringify({t:'loc',loc:'room'}));}
  await wait(400);
  const homeLocA=[...homeA.msgs].reverse().find(m=>m.t==='loc'&&m.loc==='room');
  const homeLocB=[...homeB.msgs].reverse().find(m=>m.t==='loc'&&m.loc==='room');
  ok('home has no interactive room for anyone',!!homeLocA&&homeLocA.room===null&&!!homeLocB&&homeLocB.room===null);
  homeA.ws.send(JSON.stringify({t:'loc',loc:'yard'}));homeB.ws.send(JSON.stringify({t:'loc',loc:'yard'}));
  await wait(400);
  const yardLocA=[...homeA.msgs].reverse().find(m=>m.t==='loc'&&m.loc==='yard');
  const yardLocB=[...homeB.msgs].reverse().find(m=>m.t==='loc'&&m.loc==='yard');
  ok('backyard has no interactive room for anyone',!!yardLocA&&yardLocA.room===null&&!!yardLocB&&yardLocB.room===null);
  homeA.ws.send(JSON.stringify({t:'loc',loc:'room'}));homeB.ws.send(JSON.stringify({t:'loc',loc:'room'}));
  await wait(300);
  // a dropped coin at home belongs to that home's owner alone:
  // the other rider at "home" never sees it and cannot take it
  let homeCoin=null,homeOwner=null,homeOther=null;
  for(let i=0;i<300&&!homeCoin;i++){
    for(const [c,o] of [[homeA,homeB],[homeB,homeA]]){
      const m=c.msgs.find(x=>x.t==='ambient'&&x.loc==='room'&&x.kind==='coin');
      if(m){homeCoin=m;homeOwner=c;homeOther=o;break;}}
    if(!homeCoin)await wait(50);}
  ok('ambient coin at home appears for its owner',!!homeCoin);
  if(homeCoin){
    await wait(400);
    ok('other rider at home does not see the private coin',
      !homeOther.msgs.some(m=>m.t==='ambient'&&m.id===homeCoin.id));
    homeOther.ws.send(JSON.stringify({t:'ambientGrab',id:homeCoin.id}));await wait(400);
    ok('other rider cannot take the private home coin',
      !homeOther.msgs.some(m=>m.t==='ambientReward'&&m.id===homeCoin.id));
    homeOwner.ws.send(JSON.stringify({t:'ambientGrab',id:homeCoin.id}));
    const homeReward=await waitFor(homeOwner,m=>m.t==='ambientReward'&&m.id===homeCoin.id,3000);
    ok('home owner picks up the private coin',!!homeReward&&homeReward.kind==='coin');
    await wait(300);
    ok('other rider is not told who took the private coin',
      !homeOther.msgs.some(m=>m.t==='ambientTaken'&&m.id===homeCoin.id));
  }
  homeA.ws.close();homeB.ws.close();
  // batch: one shared map for all, creatures attack other riders too,
  // dropped items anyone can pick up, XP bars visible
  ok('XP bars for rider and dragon visible in HUD',
    html.includes('id="riderXpFill"')&&html.includes('id="dragonXpFill"')&&
    html.includes('Опыт всадника')&&html.includes('Опыт дракона')&&
    html.includes("(S.xp||0)/(S.level*60)")&&html.includes("(S.dragon.xp||0)/(S.dragon.level*55)"));
  ok('drop item from bag onto map, anyone picks it up, chat says who dropped',
    html.includes('Выкинуть на карту')&&html.includes('function dropBagItem')&&
    html.includes("sendWS({t:'dropItem',item})")&&html.includes("sendWS({t:'pickupDrop',id:drop.id})")&&
    html.includes('roomDrops.forEach')&&html.includes('выкинул: '));
  const dropA=await client('ВыкинулА'),dropB=await client('ПоднялБ');
  for(const [c,nick] of [[dropA,'ВыкинулА'],[dropB,'ПоднялБ']]){
    c.ws.send(JSON.stringify({t:'hello',nick,level:1,dragonColor:'green'}));
    c.ws.send(JSON.stringify({t:'loc',loc:'forest'}));}
  await wait(500);
  const roomA=[...dropA.msgs].reverse().find(m=>m.t==='room');
  const roomB=[...dropB.msgs].reverse().find(m=>m.t==='room');
  ok('two riders share one interactive map room',!!roomA&&!!roomB&&roomA.room===roomB.room&&
    roomB.players.some(p=>p.nick==='ВыкинулА'));
  const meA=roomA.players.find(p=>p.nick==='ВыкинулА');
  dropB.ws.send(JSON.stringify({t:'pos',x:meA.x+40,y:meA.y}));await wait(200);
  dropA.ws.send(JSON.stringify({t:'dropItem',item:{kind:'ring',ring:{kind:'ember',tier:2}}}));
  const accepted=await waitFor(dropA,m=>m.t==='dropAccepted');
  ok('drop accepted by server',!!accepted&&accepted.item.kind==='ring');
  const dropSeen=await waitFor(dropB,m=>m.t==='room'&&(m.drops||[]).some(d=>d.id===accepted.id));
  ok('other rider sees the dropped item on the map',!!dropSeen);
  const dropChat=await waitFor(dropB,m=>m.t==='chat'&&m.msg.kind==='drop'&&m.msg.nick==='ВыкинулА');
  ok('world chat says who dropped what',!!dropChat&&dropChat.msg.item.ring.kind==='ember'&&dropChat.msg.loc==='forest');
  dropB.ws.send(JSON.stringify({t:'pickupDrop',id:accepted.id}));
  const picked=await waitFor(dropB,m=>m.t==='dropPickup'&&m.id===accepted.id);
  ok('other rider picks the item up',!!picked&&picked.item.ring.tier===2&&picked.by==='ВыкинулА');
  await wait(300);
  const roomAfterPick=[...dropA.msgs].reverse().find(m=>m.t==='room');
  ok('picked item gone from the map for everyone',!!roomAfterPick&&
    !(roomAfterPick.drops||[]).some(d=>d.id===accepted.id));
  // creature attacks a standing other rider: server aggro countdown,
  // battle starts for that rider, neighbour sees the orange circle
  const aggroRoom=[...dropB.msgs].reverse().find(m=>m.t==='room');
  const aggroMob=aggroRoom.mobs.find(m=>!m.inBattle);
  dropB.ws.send(JSON.stringify({t:'pos',x:aggroMob.x,y:aggroMob.y}));
  const counting=await waitFor(dropA,m=>m.t==='room'&&
    m.mobs.some(x=>x.id===aggroMob.id&&x.aggroLeftMs!=null),3000);
  ok('neighbour sees red-ring countdown on the other rider',!!counting);
  const aggroBattle=await waitFor(dropB,m=>m.t==='battleStarted'&&
    m.enemies.some(e=>e.mobId===aggroMob.id),5000);
  ok('creature attacks the standing other rider after two seconds',!!aggroBattle);
  const aggroCircle=await waitFor(dropA,m=>m.t==='room'&&aggroBattle&&
    (m.battles||[]).some(b=>b.id===aggroBattle.battleId),3000);
  ok('neighbour sees orange circle of that battle and can step in',!!aggroCircle);
  ok('battle animation richer: run cycle, sword trail, falling defeated, dragon flap',
    html.includes('run cycle: sway + step squash')&&html.includes('sword trail afterimages')&&
    html.includes('defeated fall over, not vanish')&&html.includes('wing-flap illusion')&&
    html.includes('fire stream trail')&&html.includes('topples over when defeated'));
  ok('map animation richer: walking dust, hopping creatures, orbiting battle swords',
    html.includes('function mapMoving')&&html.includes('dust puffs under walking feet')&&
    html.includes('swords orbit the battle circle')&&html.includes('rider mirrors and runs'));
  ok('no code-drawn roads to exits, picture paths only, exit circles stay',
    !html.includes('sandy trail')&&!html.includes('footprints along the trail')&&
    html.includes('no code-drawn roads')&&html.includes('the exit circle: step in and you leave'));
  ok('phone camera follows the rider, zoomed window, big world stays',
    html.includes('function mapView()')&&html.includes('window.innerWidth>900')&&
    html.includes('const w=1600,h=800')&&html.includes('smooth follow')&&
    html.includes('clicks land in world coordinates through the phone camera')&&
    html.includes('const WORLD_W=3200,WORLD_H=1600'));
  { // solid picture things: pond and trees block, spawn and exits free, all exits reachable
    const i=html.indexOf('const MAP_OBSTACLES='),j=html.indexOf('};',i);
    const obs=eval('('+html.slice(i+20,j+1)+')');
    const byLoc={forest:obs.forest,forest2:obs.forest2,forest3:obs.forest3,cave:obs.cave,sky:obs.sky};
    const kindOf=(loc,i)=>loc==='forest'?(i===0?'pond':'tree'):loc.startsWith('forest')?'tree':loc==='cave'?(i>=12?'pool':i>=8?'crystal':'rock'):(i===5||i===12)?'crystal':'sakura';
    const blocked=(loc,x,y,pad=24)=>byLoc[loc].some((o,i)=>{const k=kindOf(loc,i);
      const e=(k==='pond'||k==='pool'||loc==='cave')?o:[o[0],o[1]+o[3]*0.95,Math.min(58,o[2]*0.24),30]; // trunk/base only; cave rocks solid whole
      const dx=(x-e[0])/(e[2]+pad),dy=(y-e[1])/(e[3]+pad);return dx*dx+dy*dy<1;});
    const exits={forest:[[156,800],[3044,500],[3044,1120],[1600,156]],forest2:[[156,650],[3044,650]],
      forest3:[[156,980]],cave:[[156,470],[3044,620]],sky:[[1600,1444]]};
    const spawns={forest:[1600,800],forest2:[296,650],forest3:[296,980],cave:[330,560],sky:[1600,800]};
    let allReach=true;
    for(const loc of Object.keys(exits)){
      const seen=new Set(),q=[spawns[loc]],key=(x,y)=>Math.floor(x/40)+','+Math.floor(y/40);
      seen.add(key(...spawns[loc]));
      while(q.length){const[x,y]=q.pop();
        for(const[dx,dy]of[[40,0],[-40,0],[0,40],[0,-40]]){const nx=x+dx,ny=y+dy;
          if(nx<24||nx>3176||ny<32||ny>1576||seen.has(key(nx,ny))||blocked(loc,nx,ny))continue;
          seen.add(key(nx,ny));q.push([nx,ny]);}}
      for(const e of exits[loc]){
        let hit=false;
        for(const k of seen){const[cx,cy]=k.split(',').map(Number);
          if(Math.hypot(cx*40+20-e[0],cy*40+20-e[1])<90){hit=true;break;}}
        if(!hit)allReach=false;}}
    ok('pond solid whole, trunks solid, crowns walk-behind, exits reachable',
      blocked('forest',2100,1380)&&!blocked('forest',860,710)&&blocked('forest',860,938)&&
      blocked('cave',760,930)&&blocked('cave',1500,760)&&blocked('cave',1424,360)&&blocked('sky',1200,1080+137)&&
      Object.keys(exits).every(loc=>!blocked(loc,...spawns[loc])&&exits[loc].every(e=>!blocked(loc,...e)))&&
      allReach&&html.includes('function obstacleCollide()')&&html.includes('slide along the shore')&&
      html.includes('function mapProps(locId)')&&html.includes('translucent only behind my own tree')&&
      html.includes('depthQueue.sort')&&html.includes('map-forest-ground')&&
      html.includes('map-cave-ground')&&html.includes('map-sky-ground')&&
      html.includes('DUNGEON_PROPS')&&
      require('fs').readFileSync('server.js','utf8').includes('function inMapSolid'));
  }
  ok('deeper forest and thicket are their own pictures, bird does not shake',
    html.includes("img:'assets/forest-deep.webp'")&&html.includes("img:'assets/forest-thicket.webp'")&&
    !html.includes('brightness(.64)')&&
    html.includes('phase is stable, never from x')&&
    html.includes('bird hovers smoothly, no jitter hop')&&
    !html.includes('Math.sin(sceneT*3.1+e.x)')&&
    html.includes('soft smooth impact shake, capped'));
  ok('beautiful maps: top-down crowns, own deep/thicket grounds, tree fades only for me',
    html.includes('map-forest-deep-ground')&&html.includes('map-forest-thicket-ground')&&
    html.includes('forest2:')&&html.includes('forest3:')&&
    html.includes('no pond deeper in')&&html.includes('crowns from above, only slightly from the side')&&
    html.includes('trunk is its own picture layer')&&!html.includes("rr(c,pr.x-13")&&
    html.includes('A crown fades ONLY when I myself am behind it')&&
    html.includes('hidden behind a tree cannot be clicked')&&
    html.includes('no ring giving it away')&&
    html.includes("['🌲 Обратно в лес',14,88")&&
    html.includes("'map-tree-6'"));
  ok('private cheat codes /speed /money /hp handled locally, never sent to world chat',
    html.includes('function runCheatCommand(v)')&&html.includes("cmd==='speed'")&&
    html.includes("cmd==='money'")&&html.includes("cmd==='hp'")&&
    html.includes('S.cheatSpeed=!S.cheatSpeed')&&html.includes('S.coins=(S.coins||0)+1000')&&
    html.includes('S.hp=maxHp();if(battle)battle.php=maxHp()')&&
    html.includes('if(S.cheatSpeed){ // /speed: no seconds on the road, arrive at once')&&
    html.indexOf('if(runCheatCommand(v))return;')<html.indexOf("sendWS({t:'chat',text:v})")&&
    html.includes('⚡ Speed on: travel takes no seconds.')&&
    html.includes('🪙 +1000 coins.')&&html.includes('❤️ Health fully restored.'));
  ok('online list portrait has no sword sticking out of it',
    html.includes('drawRider(c,52,122,0.52,safeApp(p.app),{},p.armor||{})')&&
    !html.includes('drawRider(c,52,122,0.52,safeApp(p.app),{weapon:'));
  ok('private /rename command renames you, nobody sees the command',
    html.includes("cmd==='rename'")&&html.includes('const nick=arg.slice(0,24).trim()')&&
    html.includes('S.nick=nick')&&html.includes('✏️ Напиши: /rename НовыйНик')&&
    html.includes('/speed, /money, /hp, /rename НовыйНик')&&
    html.indexOf('if(runCheatCommand(v))return;')<html.indexOf("sendWS({t:'chat',text:v})"));
  ok('no big top strip, small online pill, language button at the very bottom',
    html.includes('@media(max-width:900px)')&&html.includes('id="onlinePill"')&&!html.includes('<header>')&&
    html.includes('id="bottomBar"')&&
    html.includes("btn.style.cssText='position:fixed;bottom:10px;right:10px")&&
    !html.includes("position:fixed;top:10px;right:10px"));
  ok('dragon hunger: chat warning, one minute of grace at zero, then home',
    html.includes('const DRAGON_HUNGER_WARN=25,DRAGON_HUNGER_GRACE_MS=60000')&&
    html.includes('function updateDragonHungerNotice()')&&
    html.includes('Дракон сильно проголодался! Покорми его мясом из сумки')&&
    html.includes('Сытость дракона закончилась. У тебя есть минутка')&&
    html.includes('dragonHungerGraceExpired()&&!battle')&&
    !html.includes('S.dragon.hunger<20&&!battle'));
  ok('battle start scrolls the page to the fight by itself',
    html.includes("$('scene').scrollIntoView({behavior:'smooth',block:'center'})")&&
    html.includes('battle started: the page scrolls to the fight by itself'));
  ok('quest explained first, take button only after the task',
    html.indexOf('Сначала послушай, что нужно сделать:')>=0&&
    html.indexOf('Сначала послушай, что нужно сделать:')<html.indexOf('Если готов, нажми «Взять квест».')&&
    html.includes("say('🔮 Маг из шара','Квест взят, '")&&
    !html.includes("say('🔮 Маг из шара','Слушай внимательно, '"));
  ok('drop button only from your own bag, never from a seller',
    html.includes('function itemDetailHTML(it,allowDrop)')&&
    html.includes("allowDrop?'<button id=\"bagDropAction\"")&&
    html.includes('itemDetailHTML(sel,true)')&&
    html.includes('detail.innerHTML=itemDetailHTML(sel)+'));
  ok('market and forest pictures have a city button, healer bottom-left has home button',
    html.includes("['🏘 В город',50,10,()=>goLoc('city')]")&&
    html.includes("['🏘 В город',12,92,()=>goLoc('city')]")&&
    html.includes("['🏠 Твой дом',13,96,()=>goLoc('room')]"));
  ok('phone battle: location label hidden, joystick left, jump and strikes right',
    html.includes('#scene.battleActive #locTitle{display:none}')&&
    html.includes("$('scene').classList.add('battleActive')")&&
    html.includes('class="battlePad"')&&html.includes('class="battleActions"')&&
    html.indexOf('class="battlePad"')<html.indexOf('class="battleActions"')&&
    html.includes('.battlePad [data-k=up]{grid-column:2;grid-row:1}')&&
    html.includes('.battlePad [data-k=left]{grid-column:1;grid-row:2}')&&
    html.includes('.battlePad [data-k=right]{grid-column:3;grid-row:2}')&&
    html.includes('.battlePad [data-k=down]{grid-column:2;grid-row:2}')&&
    html.includes('releasing one thumb never cancels the other'));
  ok('rescue charged into debt: balance minus, chat debt, future money repays',
    html.includes('const rescue=20;S.coins-=rescue;')&&
    !html.includes('const rescue=Math.min(20,S.coins)')&&
    html.includes('function checkDebtChat()')&&
    html.includes('Ты задолжал: 🪙 ')&&html.includes('Счёт ушёл в минус')&&
    html.includes('Долг погашен: денежки появились, и долг забрали')&&
    html.includes("S.coins<0?' · долг'"));
  ok('quantity slider left to right for buying and selling stacks',
    html.includes('class="qtySlider" id="qtyRange" type="range"')&&
    html.includes('Количество · двигай ползунок слева направо')&&
    html.includes("range.addEventListener('input'")&&
    html.includes('Итого 🪙')&&
    html.includes('selSell?(sel.sellKey?sel.count:1)')&&
    html.includes('S[it.sellKey]-=q')&&html.includes('S.coins+=total')&&
    html.includes('qty=>{S.meat+=qty')&&html.includes('qty=>{S.healthJar+=qty')&&
    html.includes('(S.chickens||0)+qty')&&!html.includes("addBuy('meat3'")&&
    html.includes('canCarry(it.weight*q)')&&
    html.includes('"Количество":"Quantity"')&&html.includes('"Итого":"Total"'));
  ok('batch29 layout: chat under the picture, description below, map after',
    html.indexOf('id="scene"')<html.indexOf('id="battleBtns"')&&
    html.indexOf('id="battleBtns"')<html.indexOf('id="chatBox"')&&
    html.indexOf('id="chatBox"')<html.indexOf('id="hintBar"')&&
    html.indexOf('id="hintBar"')<html.indexOf('id="dialogue"')&&
    html.indexOf('id="dialogue"')<html.indexOf('id="mapCard"')&&
    html.indexOf('id="mapCard"')<html.indexOf('<aside')&&
    html.includes('#mapCard{margin-top:6px;padding:10px 12px}'));
  ok('appear by the entrance you came from, beside the exit, not straight back',
    html.includes('const ENTRANCE_SPAWNS={')&&
    html.includes('forest:{city:[296,800],forest2:[2904,500],cave:[2720,1160],sky:[1460,196]}')&&
    html.includes('forest2:{forest:[296,650],forest3:[2880,650]}')&&
    html.includes('cave:{forest:[330,560],dungeon1:[2820,760]}')&&
    html.includes('dungeon2:{dungeon1:[296,940],dungeon3:[2904,940]}')&&
    html.includes('sky:{forest:[1460,1404]}')&&
    html.includes('entranceSpawn(id,from)')&&html.includes('stay on your spot')&&
    html.includes("sendWS({t:'loc',loc:id,from:from||null,x:pos.x,y:pos.y,dragonLevel:S.dragon.level})")&&
    html.includes('arriveLoc(to,from)')&&html.includes('arriveLoc(id,loc)'));
  { // server puts the rider by the entrance they came from, every pair
    const ent=await client('Вход');
    ent.ws.send(JSON.stringify({t:'hello',nick:'Вход',level:3,dragonColor:'green',dragonLevel:10})); // crag entrance pair needs a level 10 dragon
    const pairs=[['forest','city',296,800],['forest','forest2',2904,500],
      ['forest2','forest3',2880,650],['cave','dungeon1',2820,760],
      ['dungeon2','dungeon3',2904,940],['sky','forest',1460,1404],
      ['forest3','forest2',296,800]];
    let allEntrances=true;
    for(const[to,from,x,y]of pairs){
      const mark=ent.msgs.length;
      ent.ws.send(JSON.stringify({t:'loc',loc:to,from}));
      // beside that entrance (a little aside only if a mob camps it)
      let m=null;for(let i=0;i<40&&!m;i++){
        m=ent.msgs.slice(mark).find(mm=>mm.t==='loc'&&mm.loc===to);if(!m)await wait(50);}
      if(!m||Math.hypot(m.x-x,m.y-y)>270)allEntrances=false;
    }
    ok('server entrance spawn by origin for all location pairs',allEntrances);
    ent.ws.close();
  }

  ok('joystick pyramid: up on top, left-down-right under it; forest city button low in the corner',
    html.includes('joystick as a pyramid: up on top, left-down-right in a row under it')&&
    html.includes('grid-template-rows:repeat(2,56px)')&&
    html.indexOf('data-k="down"')<html.indexOf('data-k="right"')&&
    html.includes("['🏘 В город',12,92,()=>goLoc('city')]"));
  ok('shield: armour grows, visible in battle, block not 100%, full-block chance, rarer crits',
    html.includes('a worn shield is armour too')&&
    html.includes('const shieldPart=S.shield?S.shield.tier*durFactor')&&
    html.includes('a worn shield is visible in battle on the arm')&&
    html.includes('pose.shieldTier>0')&&
    html.includes('a full block exists only with a worn shield raised')&&
    html.includes('Math.random()<0.10+shieldTier*0.08')&&
    html.includes('hits still pass through, just smaller: block is not 100%')&&
    html.includes('d*=shieldTier?0.55:0.75')&&
    html.includes('behind a raised shield crits land far rarer')&&
    html.includes('blocking?(shieldTier?0.04:0.08):0.12')&&
    !html.includes('if(b.block>0){d*=0.3;'));
  ok('quest chain with story logic, NPCs by role only, no early sky crag',
    !html.includes('NPC_NAMES')&&
    !['Ратмир','Злата','Снежан','Влас','Милан','Ratmir','Zlata','Snezhana','Vlas','Milana'].some(n=>html.includes(n))&&
    html.includes('🗡 Оружейник')&&html.includes('🛡 Лавка брони')&&
    html.includes('🍖 Лавка с едой')&&!html.includes('Торговка едой')&&html.includes('🐉 Лавка для дракона')&&
    html.includes('🗡 Weaponsmith')&&html.includes('🛡 Armour shop')&&
    html.includes('🍖 Food shop')&&html.includes('🐉 Dragon shop')&&
    html.includes("goal:'gather6',need:6")&&html.includes("goal:'parcel',need:1")&&
    html.includes("goal:'armor',need:1")&&html.includes("goal:'fistWin',need:2")&&
    html.includes("goal:'sword',need:1")&&html.includes("goal:'trophy',need:3")&&
    html.includes("goal:'visitHealer',need:1")&&html.includes("goal:'rareHerb',need:3")&&
    !html.includes("goal:'sky'")&&!html.includes("goal:'skyWin'")&&!html.includes("goal:'caveWin'")&&
    html.includes('the mage takes exactly one of the six gathered things, a random')&&
    html.includes('Это то, что мне надо было, спасибо')&&
    html.includes('Остальное иди продай на рынок в лавку с едой')&&
    html.includes('Привет от мага? Спасибо, милый всадник!')&&
    html.includes('должно хватить. Иди на рынок в лавку брони и купи себе броню')&&
    html.includes('ты смог кулаками победить двух монстров! Наверное, тебе не понравилось')&&
    html.includes('сходи к оружейнику на рынок и купи меч')&&
    html.includes('questVersion!==2')&&
    html.includes('💗 Лекарь'));
  ok('trophies drop not from every creature, rare herbs only in the thicket',
    html.includes('function rollTrophy(mobType)')&&
    html.includes("mobType==='rat')return Math.random()<0.45?'ratTail':null")&&
    html.includes("mobType==='boar')return Math.random()<0.4?'boarTusk':null")&&
    html.includes("mobType==='wolf')return Math.random()<0.4?'wolfFang':null")&&
    html.includes("mobType==='imp')return Math.random()<0.45?'claw':null")&&
    !html.includes("return Math.random()<0.35?'claw':null")&&
    html.includes('function applyTrophy(t)')&&
    html.includes("rareHerb:6")&&html.includes("questProgress('rareHerb'")&&
    html.includes("loadSprite('item-rare-herb')")&&
    html.includes("'item-rat-tail'")&&html.includes("'item-claw'")&&
    html.includes("'boar-tusk'")&&html.includes("'wolf-fang'")&&
    html.includes("'item-parcel'")&&html.includes("'item-rare-herb'"));
  ok('sound toggle by the language button, off means no sounds at all',
    html.includes("const SOUND_KEY='dragonTamagotchiSound'")&&
    html.includes("sbtn.id='soundBtn'")&&
    html.includes("sbtn.textContent=soundOn?'🔊':'🔇'")&&
    html.includes('right:104px')&&
    html.includes('if(!soundOn)return; // sound off: no sounds at all')&&
    html.includes('if(!soundOn||!audioCtx'));
  ok('NPC voices removed, dialogue text only, home music and sound icon stay',
    !html.includes('speechSynthesis')&&!html.includes('voiceNpc')&&
    !html.includes('NPC_VOICES')&&
    html.includes('NPCs do not speak aloud: no voices, text only')&&
    html.includes('calm music at home')&&html.includes('HOME_CHORDS')&&
    html.includes("sbtn.id='soundBtn'"));
  ok('sounds: hits, gathering, travel, fountain, forest, market, calm home music, yard hens',
    html.includes('function sfxHit(kind)')&&html.includes("sfxHit('punch')")&&
    html.includes("sfxHit('sword')")&&html.includes('function sfxGather(kind)')&&
    html.includes('sfxGather(g.kind)')&&html.includes('function sfxTravel()')&&
    html.includes('function sfxFountain()')&&html.includes('sfxFountain();')&&
    html.includes('function ambientStep()')&&
    html.includes('calm music at home')&&html.includes('hens clucking in the yard')&&
    html.includes('light background noise only')&&html.includes('no knocking droplets')&&
    html.includes('like a real fountain: soft splashing water and droplets')&&
    html.includes('market murmur only, quiet: no beeping coin')&&!html.includes('if(r>0.8)sfxCoin()')&&
    html.includes('forest: proper birds, soft leaves, distant growl and hiss')&&
    html.includes('function birdChirp(vol)')&&
    html.includes('never a blaster slide')&&
    html.includes('function distantGrowl()')&&html.includes('function distantHiss()')&&
    html.includes('battle sounds, fun but in measure: no boom-boom')&&
    !html.includes('tone(150,0.16')&&!html.includes('tone(73.4,5')&&
    html.includes('mob appearing: much quieter rustle')&&
    html.includes('const vol=clamp(0.13-dist/9000,0.025,0.11)')&&
    html.includes("drawPictureRect(c,'city-fountain-front',245,256,540,255)")&&
    html.includes('aligned pixel for pixel with its fountain')&&
    html.includes('function sfxCluck()'));
  ok('no refresh-looking reset button wiping the character',
    !html.includes('id="resetBtn"')&&!html.includes("$('resetBtn').onclick")&&
    html.includes('no reset button in the header'));
  ok('dragon gets hungry slower on road, at home, gathering and battle',
    html.includes('S.dragon.hunger=clamp(S.dragon.hunger-0.7,0,100)')&&
    !html.includes('S.dragon.hunger-2.2')&&
    html.includes('tick*0.006')&&html.includes('S.dragon.hunger-0.5')&&
    html.includes('Math.max(1.5,4.5-ringBonus'));
  ok('first quest with no meat: talk to the ball, mage gives meat',
    html.includes('function mageMeatNeeded()')&&html.includes('function mageGivesMeat()')&&
    html.includes("mk('🍖 Попросить мясо у шара',mageGivesMeat")&&
    html.includes('💬 Поговорить с волшебным шаром')&&
    html.includes('if(mageMeatNeeded()){mageGivesMeat();return;}')&&
    html.includes('Поговори с волшебным шаром дома — маг даст мясо для первого квеста'));
  ok('quest reward is just coins, no market instructions in reward',
    html.includes("goal:'feed',need:1,reward:'монеты'")&&
    html.includes("goal:'gather6',need:6,reward:'монеты'")&&
    !html.includes("reward:'монеты, остальное продашь на рынке'")&&
    !html.includes("reward:'монеты и мясо'")&&
    html.includes("if(q.goal==='feed'){S.coins+=25;}"));
  ok('quantity slider only when it can move, big touch target',
    html.includes('qtyMax>1')&&html.includes("'<p class=\"small\">Количество: 1</p>'")&&
    html.includes('touch-action:none')&&html.includes("range.addEventListener('change',onQty)")&&
    !html.includes('min="\'+(qtyMax>0?1:0)+\'"'));
  ok('buy button right beside the price window, sell card under clicked bag grid',
    html.includes("qb.className='primary cellAction'")&&
    html.includes('qb.onclick=()=>{selectedShopKey=mode+it.key;doBuy(it,1);}')&&
    html.includes('const detail=selSell&&sellDetail?sellDetail:buyDetail')&&
    html.includes("b.className='primary shopActionBtn'")&&
    html.indexOf('sell.forEach(it=>sg.appendChild')<html.indexOf('const selBuy='));
  ok('food shop name, smooth city/forest noise, rare natural growl',
    html.includes('🍖 Лавка с едой')&&html.includes('🍖 Food shop')&&
    !html.includes('торговке едой')&&html.includes('function ambientNoise(dur,vol,freq,type)')&&
    html.includes('slow swell, no knock')&&
    html.includes("ambientNoise(3.4,0.010,720,'lowpass')")&&
    html.includes("ambientNoise(4.2,0.008*deep,560,'lowpass')")&&
    html.includes('let nextGrowlAt=0')&&html.includes('nextGrowlAt=now+rnd(55000,110000)')&&
    html.includes('natural low growl, never a motor')&&
    !html.includes("o.type='sawtooth';o.frequency.setValueAtTime(rnd(72,92)")&&
    html.includes('r>0.985)distantGrowl()'));
  ok('trophy loot by creature in client and server, pictures are files',
    html.includes('🐗 бивень кабана')&&html.includes('🐺 клык волка')&&
    html.includes('🐗 boar tusk')&&html.includes('🐺 wolf fang')&&
    html.includes('TROPHY_KEYS')&&
    require('fs').existsSync(__dirname+'/assets/item-boar-tusk.webp')&&
    require('fs').existsSync(__dirname+'/assets/item-wolf-fang.webp'));
  ok('battle shadow under feet, legs top-top on map and battle, smoke dash and jump',
    html.includes('feetPad')&&html.includes('shadow right under the feet, even mid-lunge')&&
    html.includes('standing: legs together')&&html.includes('little legs go top-top')&&
    html.includes('pose.moving?(pose.t||0)*11:null')&&
    html.includes('pose.moving&&dead<=0&&!fly&&!whole?t*10+phase:null')&&
    html.includes('moving:meMoving')&&html.includes('moving:pMoving')&&
    html.includes('a.movingUntil=Date.now()+300')&&
    html.includes('function smokeFx(b,x,y,face,n,scale)')&&
    html.includes('smoke puffs behind the dash')&&
    html.includes('smoke kicked up behind the lunge')&&
    html.includes('smoke behind the dragon dash')&&
    html.includes('jump: smoke bursts from the feet')&&
    html.includes('landing smoke both ways')&&
    html.includes("f.kind==='smoke'"));
  ok('batch19: worn real weight, closed thicket entrance, trunk layer, back fix, recovery, turtle, whole hens',
    html.includes('weight:1.8,equipped:!!S.sword')&&html.includes('weight:2.4,equipped:true')&&
    html.includes('weight:g.weight,equipped:true')&&html.includes('weight:0.05,equipped:true')&&
    html.includes('Надето: в рюкзаке вес не занимает. Если снять, займёт')&&
    html.includes('Worn: takes no bag weight')&&
    html.includes("CLOSED_ENTRANCES={forest3:{x:3044,y:820")&&html.includes('Вход закрыт')&&
    html.includes('Entrance closed')&&html.includes("toast('⛔ Вход закрыт')")&&
    html.includes("loadSprite('map-tree-trunk')")&&html.includes('trunk is its own picture layer')&&
    html.includes('always opaque')&&require('fs').existsSync(__dirname+'/assets/map-tree-trunk.webp')&&
    html.includes('forest2:{forest:[296,650],forest3:[2880,650]}')&&
    html.includes('exitArmed=false;exitBlocked=null;closedInside=false')&&
    !html.includes('stay on your spotmapCam')&&
    html.includes('const RECOVERY_SECONDS=120')&&html.includes('startRecovery()')&&
    html.includes('Восстановление после падения')&&html.includes('recoveryLeft()>0')&&
    html.includes("spikyTurtle:{name:'шипастая черепаха'")&&html.includes('spiky turtle')&&
    require('fs').existsSync(__dirname+'/assets/mob-spikyTurtle.webp')&&
    html.includes('hen whole: gentle bob and peck, legs never torn in halves')&&
    !html.includes('hens step top-top')&&html.includes('?v=batch29'));
  ok('batch19 server: turtle spawns/rewards/hp and trunk collision match client',
    srvSrc.includes("forest2:['boar','wolf','spikyTurtle','golem']")&&
    srvSrc.includes("forest3:['wolf','spikyTurtle','harpy','wolf']")&&
    srvSrc.includes('spikyTurtle:{meat:2,coins:14}')&&srvSrc.includes('spikyTurtle:175')&&
    srvSrc.includes("o[1]+o[3]*0.95,Math.min(58,o[2]*0.24),30"));
  ok('batch20: cave entrance picture, cave passages, rocks solid and opaque, logical exits',
    html.includes("loadSprite('map-cave-entrance')")&&html.includes('cave entrance picture under the character')&&
    require('fs').existsSync(__dirname+'/assets/map-cave-entrance.webp')&&
    html.includes("img:'assets/cave.webp'")&&require('fs').existsSync(__dirname+'/assets/cave.webp')&&
    html.includes("cave:[{to:'forest',x:156,y:470")&&html.includes("{to:'dungeon1',x:3044,y:620")&&
    html.includes('exits at the two ends of the cave passage')&&
    html.includes('const CAVE_WALLS=')&&html.includes('dark cave walls are solid')&&
    html.includes('cave rocks are solid whole: walk around them')&&
    html.includes('rocks never fade')&&
    html.includes("const meBehind=(pr.kind==='tree'||pr.kind==='sakura')")&&
    html.includes('dungeon rocks solid whole too')&&
    html.includes("dungeon1:'map-dungeon-ground'")&&
    html.includes('В пещере каменные ходы, а не тропинки')&&
    html.includes('The cave has stone passages, not paths')&&html.includes('?v=batch29'));
  ok('batch20 server: cave walls/rocks and dungeon props solid, spawns match client',
    srvSrc.includes('const CAVE_WALLS=')&&srvSrc.includes('dark cave walls solid')&&
    srvSrc.includes('cave rocks solid whole: walk around them, never fade')&&
    srvSrc.includes('const DUNGEON_PROPS=')&&srvSrc.includes('dungeon rocks solid whole')&&
    srvSrc.includes('cave:{forest:[330,560],dungeon1:[2820,760]}')&&
    srvSrc.includes('cave:[2720,1160]'));
  ok('batch20: two yard storage chests, unlimited weight, UO-style chest window',
    html.includes("['__chest1__',38,50,()=>openStorage(0)]")&&
    html.includes("['__chest2__',60,50,()=>openStorage(1)]")&&
    html.includes('two chests by the house, off the path, weight unlimited')&&
    html.includes('id="storageOverlay"')&&html.includes('id="storageGrid"')&&
    html.includes('function ensureStorage()')&&html.includes('S.storageChests')&&
    html.includes('weight unlimited in the chest')&&html.includes('Вес в сундуке не ограничен')&&
    html.includes('Weight in the chest is unlimited')&&
    html.includes('function putInStorage')&&html.includes('function takeFromStorage')&&
    html.includes('function tidyStorage')&&html.includes('🧰 Сундук упорядочен')&&
    html.includes("loadSprite('storage-chest-1')")===false&&
    html.includes("'storage-chest-1','storage-chest-2'")&&
    require('fs').existsSync(__dirname+'/assets/storage-chest-1.webp')&&
    require('fs').existsSync(__dirname+'/assets/storage-chest-2.webp'));
  ok('batch21: tavern behind the healer, innkeeper, ale, fun with riders',
    html.includes("tavern:{name:'🍺 Таверна',img:'assets/tavern.webp'")&&
    require('fs').existsSync(__dirname+'/assets/tavern.webp')&&
    require('fs').existsSync(__dirname+'/assets/npc-innkeeper.webp')&&
    require('fs').existsSync(__dirname+'/assets/tavern-ale.webp')&&
    require('fs').existsSync(__dirname+'/assets/tavern-card-back.webp')&&
    html.includes("city:{room:5,tavern:2")&&html.includes("tavern:{city:2}")&&
    html.includes("['🍺 Таверна',32,41,()=>goLoc('tavern')]")&&
    html.includes("['🍺 Хозяин таверны',77,46,()=>openTavern()]")&&
    html.includes('Привет, всадник! Скучаешь?')&&
    html.includes('Угостишься элем или развлечёшься с другими всадниками?')&&
    html.includes('Hello, rider! Bored?')&&html.includes('id="tavernCard"')&&
    html.includes('function drawTavernLayers')&&
    html.includes("'npc-innkeeper'"));
  ok('batch21: dragon cards and arm wrestling, open challenges with stakes',
    html.includes('🐉 Драконьи карты')&&html.includes('💪 Армрестлинг')&&
    html.includes('Принять вызов')&&html.includes('⚔ Бросить вызов')&&
    html.includes('Ставка спишется у обоих только когда вызов примут')&&
    html.includes('tavern-card-back.webp')&&html.includes('tavernArmCanvas')&&
    html.includes('needle never jumps mid-round')&&
    html.includes('typed stake survives lobby list refreshes')&&
    srvSrc.includes('function tavernCreate')&&srvSrc.includes('function tavernJoin')&&
    srvSrc.includes('tavernEscrow')&&srvSrc.includes('tavernSettled'));
  ok('batch22: tavern bot button, innkeeper label above his head, tavern label between healer and market',
    html.includes('🤖 Сыграть с ботом')&&html.includes('function tavernPlayBot')&&
    html.includes("sendWS({t:'tavernBot'")&&html.includes('id=\"tavernBotBtn\"')&&
    html.includes('id=\"tavernBotWaitBtn\"')&&html.includes('Play with a bot')&&
    html.includes("['🍺 Хозяин таверны',77,46,()=>openTavern()]")&&
    html.includes('label above his head, never over the man')&&
    html.includes("['🍺 Таверна',32,41,()=>goLoc('tavern')]")&&
    html.includes('between the healer label and the market label')&&
    srvSrc.includes('function tavernBot')&&srvSrc.includes('function scheduleTavernBot')&&
    srvSrc.includes('🤖 Бот-всадник')&&srvSrc.includes("m.t==='tavernBot'"));
  ok('batch22: people and things themselves are clickable, intuitive without text',
    html.includes('the people and things themselves are clickable')&&
    html.includes("{invisible:true,w:15,h:42,aria:'Страж'}")&&
    html.includes("{invisible:true,w:12,h:28,aria:'Лекарь'}")&&
    html.includes("{invisible:true,w:13,h:30,aria:'Старейшина'}")&&
    html.includes("{invisible:true,w:13,h:38,aria:'Хозяин таверны'}")&&
    html.includes("aria:'Оружейник'}")&&html.includes("aria:'Лавка брони'}")&&
    html.includes("aria:'Лавка с едой'}")&&html.includes("aria:'Лавка для дракона'}")&&
    html.includes("['',64,85,()=>feedDragon(),{invisible:true,w:11,h:14,aria:'Миска'}]")&&
    html.includes("aria:'Волшебный шар'}")&&html.includes("aria:'Холодный магический шкафчик'}")&&
    html.includes("aria:'🧰 Сундук'}")&&html.includes('hotspot.invisible:hover'));
  ok('batch23: bottom bar rider mana dragon hunger chat third window icons, no top strip, glow without square, doors glow',
    html.includes('id="bottomBar"')&&html.includes('id="riderPortraitBtn"')&&
    html.includes('id="dragonPortraitBtn"')&&html.includes('id="riderManaFill"')&&
    html.includes('id="dragonHungerFill"')&&html.includes('function maxMana')&&
    html.includes('mana kept for spells later')&&
    html.indexOf('id="scene"')<html.indexOf('id="chatBox"')&&
    html.indexOf('id="travelCard"')<html.indexOf('id="bottomBar"')&&
    html.indexOf('id="bottomBar"')<html.indexOf('id="bottomIcons"')&&
    html.includes('id="bagIconBtn"')&&html.includes('id="questBtn"')&&
    html.includes('id="riderSheet"')&&html.includes('id="dragonSheet"')&&html.includes('id="questSheet"')&&
    html.includes('id="onlinePill"')&&!html.includes('<header>')&&!html.includes('id="hudNick"')&&
    !html.includes('box-shadow:inset 0 0 0 2px #ffffff88')&&
    html.includes('.hotspot.travel:hover')&&html.includes("aria:'Дверь в город'}")&&
    html.includes("aria:'Проход на рынок'}")&&html.includes("aria:'Проход в таверну'}")&&
    (html.match(/travel:true/g)||[]).length>=20&&
    html.includes('Rider page')&&html.includes('Dragon hunger')&&html.includes('?v=batch29'));
  ok('batch24: picture bottom panel, rider visible, dragon home Zzz, gear slots, fantasy bg, faster arm',
    html.includes('assets/ui-bottom-panel.webp?v=batch29')&&
    html.includes('assets/page-fantasy-bg.webp?v=batch29')&&
    !html.includes("background:url('assets/room.webp")&&
    html.includes('the whole rider in the arch, legs and boots visible')&&
    html.includes('rider must be visible')&&
    html.includes('id="dragonSleep"')&&html.includes('id="dragonClosedEye"')&&
    html.includes('dragonSleeping')&&html.includes('🏠 дома')&&
    html.includes('grid-template-columns:minmax(0,1fr) 300px')&&
    html.includes('id="dragonSlotBreastplate"')&&html.includes('id="dragonSlotSaddle"')&&
    html.includes('function toggleDragonGearSlot')&&
    !html.includes('<b>Твой дракон</b>')&&!html.includes('Во дворе курочек')&&
    !html.includes('data-dg-off')&&
    html.includes('assets/tavern-arm-bg.webp?v=batch29')&&
    html.includes('beautiful tavern table picture behind the spinning arrow')&&
    srvSrc.includes('Math.max(430,760-(g.round-1)*45)')&&
    html.includes('at home')&&html.includes('Breastplate')&&
    html.includes('rgba(255,244,190,0) 80%')&&
    !html.includes('backdrop-filter:brightness(1.08)'));
  ok('batch25: cards 1-7 face down, bag picture, whole portraits, gradient glow, fast arm, strong bot',
    html.includes('assets/ui-bag.webp?v=batch29')&&
    require('fs').existsSync(__dirname+'/assets/ui-bag.webp')&&
    !html.includes('storage-chest-2.webp?v=batch29" alt=""><span class="icoLbl">Сумка')&&
    html.includes('#bottomDragonImg{object-fit:contain')&&
    !html.includes('#bottomDragonImg{object-fit:cover')&&
    html.includes('legs and boots visible, never')&&
    html.includes('radial-gradient(ellipse at center,rgba(255,244,190,.38)')&&
    html.includes('rgba(255,244,190,0) 80%')&&
    html.includes("w:6,h:14,aria:'Проход на рынок'}")&&
    html.includes('market passage glow three times smaller, top point kept')&&
    html.includes('Семь карт: от одного дракона до семи')&&
    html.includes('на первой один дракончик, на второй два, и так до семи')&&html.includes('рубашкой вверх')&&
    html.includes('поровну — обе карты скинуты')&&
    html.includes('Seven cards: from one dragon to seven')&&
    html.includes('both cards are simply discarded')&&html.includes('tavernDragonFlock')&&html.includes('tavernCardNum')&&!html.includes('номинал')&&
    srvSrc.includes('[1,2,3,4,5,6,7].map(power=>')&&
    srvSrc.includes('both riders get exactly the same set: values 1 to 7')&&
    srvSrc.includes("g.game==='cards'?g.round>=7")&&
    srvSrc.includes('equal values: both cards are simply discarded')&&
    srvSrc.includes('clampInt(m.card,0,6)')&&
    srvSrc.includes('Math.max(430,760-(g.round-1)*45)')&&
    srvSrc.includes('Math.max(26,42-(g.round-1)*2)')&&
    srvSrc.includes('Math.random()<0.95')&&
    srvSrc.includes('never peeks at the'));
  ok('batch27: arch portraits back in panel, bottom bar in page, city hotspots restored, cave under rider',
    html.includes('arch windows are part of the bottom panel')&&
    html.includes('assets/ui-portrait-frame.webp?v=batch29')&&
    html.includes('class="portraitFrame"')&&
    !html.includes('separate little windows')&&
    !html.includes('transform:translateY(-6px)')&&
    html.includes('#bottomBar{position:relative;z-index:1;')&&
    html.includes('inside the page: scrolls away with it, never pinned')&&
    !html.includes('#bottomBar{position:sticky')&&
    html.includes("aria:'Тропинка в лес'}],['',13,82,()=>goLoc('room')")&&
    html.includes("['🏠 Твой дом',13,96,()=>goLoc('room')]")&&
    html.includes("['💗 Лекарь',13,46,()=>healer()]")&&
    !html.includes('top point kept,[')&&
    html.includes('.hotspot.invisible:hover,.hotspot.invisible:focus-visible,.hotspot.travel:hover')&&
    html.includes('cave entrance picture under the character: ground layer, never over the rider')&&
    !html.includes('depthQueue.push({y:1330')&&
    html.includes('id="riderPortraitBtn"')&&html.includes('id="dragonPortraitBtn"')&&
    html.includes('id="bottomRiderName"')&&html.includes('id="bottomDragonName"'));
  ok('batch29: screenshot layout, travel and portraits right, chat under picture, phone order',
    html.includes('layout like her screenshot: picture left, travel and portrait windows right, chat under the picture, description below the chat')&&
    html.includes('#layout{grid-template-columns:minmax(0,1fr) 350px;align-items:start}')&&
    html.indexOf('id="chatBox"')<html.indexOf('id="dialogue"')&&
    html.indexOf('<aside')<html.indexOf('id="onlinePill"')&&
    html.indexOf('id="onlinePill"')<html.indexOf('id="travelCard"')&&
    html.indexOf('id="travelCard"')<html.indexOf('id="bottomBar"')&&
    html.includes('#bottomBar{grid-template-columns:1fr 1fr')&&
    html.includes('#layout main{display:contents}')&&
    html.includes('#scene{order:1;min-height:240px}')&&
    html.includes('.side{order:3;')&&html.includes('#chatBox{order:4}')&&
    html.includes('#locList{display:grid;grid-template-columns:1fr 1fr}')&&
    html.includes('"Всадник и дракон":"Rider and dragon"')&&
    html.includes('?v=batch29'));
  ok('batch21: chests by the house off the path, plain Chest labels, drag chest-bag',
    html.includes("['__chest1__',38,50,()=>openStorage(0)]")&&
    html.includes("['__chest2__',60,50,()=>openStorage(1)]")&&
    html.includes("?'🧰 Сундук':h[0]")&&!html.includes('Сундук 1')&&!html.includes('Сундук 2')&&
    html.includes('id="storageBagGrid"')&&!html.includes('storageBagList')&&
    html.includes('dragGhost')&&html.includes('dropTarget')&&
    html.includes('function storageDraggable')&&
    html.includes('Перетаскивай вещи из сумки в сундук и из сундука в сумку, как в Ultima Online'));
  ok('batch21: cave grey walls not walkable, only the drawn passage',
    html.includes('const CAVE_PATH=')&&html.includes('function caveWalkable')&&
    html.includes('grey cave walls are not walkable')&&
    srvSrc.includes('const CAVE_PATH=')&&srvSrc.includes('grey cave walls are not walkable')&&
    srvSrc.includes('creatures live on the pale passage'));
  ok('batch21: no decorative crystals anywhere, gatherable crystal stays',
    !html.includes('map-crystal')&&!srvSrc.includes('map-crystal')&&
    !html.includes("?'crystal':'rock'")&&!html.includes("fillText('💎'")&&
    html.includes("cave:['crystal','mushroom','herb']")===false&&
    srvSrc.includes("cave:['crystal','mushroom','herb']"));
  ok('batch21 server: fewer cave creatures spread out, skeleton guards in dungeon',
    srvSrc.includes("loc==='cave'?10:16")&&
    srvSrc.includes('cave creatures never sit on each other')&&
    srvSrc.includes('const DUNGEON_GUARDS=')&&
    srvSrc.includes('cannot slip through the dungeon without facing them')&&
    srvSrc.includes("dungeon1:[{x:2920,y:900,type:'skeleton'}"));
  { // tavern online: lobby, escrow, cards to settlement, cancel, forfeit
    const tA=dropA,tB=dropB; // already connected riders walk into the tavern
    for(const c of [tA,tB])c.ws.send(JSON.stringify({t:'loc',loc:'tavern'}));
    await waitFor(tA,m=>m.t==='tavernList',8000);
    await waitFor(tB,m=>m.t==='tavernList',8000);
    tA.ws.send(JSON.stringify({t:'tavernCreate',game:'cards',stake:7,coins:100}));
    const lobbySeen=await waitFor(tB,m=>m.t==='tavernList'&&
      m.lobbies.some(l=>l.game==='cards'&&l.stake===7&&l.hostNick==='ВыкинулА'),8000);
    ok('tavern: open challenge with stake visible to other riders',!!lobbySeen);
    const lobbyId=lobbySeen.lobbies.find(l=>l.hostNick==='ВыкинулА').id;
    tB.ws.send(JSON.stringify({t:'tavernJoin',lobbyId,coins:100}));
    const escA=await waitFor(tA,m=>m.t==='tavernEscrow');
    const escB=await waitFor(tB,m=>m.t==='tavernEscrow');
    ok('tavern: stake taken from both when challenge accepted',
      !!escA&&!!escB&&escA.delta===-7&&escB.delta===-7&&escA.escrowId!==escB.escrowId);
    const firstHand=await waitFor(tA,m=>m.t==='tavernGame'&&m.round===1&&m.phase==='pick',6000);
    ok('tavern cards: identical values 1 to 7 in hand',
      !!firstHand&&firstHand.hand.length===7&&
      firstHand.hand.map(c=>c.power).join(',')==='1,2,3,4,5,6,7'&&firstHand.oppCards===7);
    for(let round=0;round<7;round++){
      await waitFor(tA,m=>m.t==='tavernGame'&&m.round===round+1&&m.phase==='pick',6000);
      tA.ws.send(JSON.stringify({t:'tavernAction',card:round}));
      tB.ws.send(JSON.stringify({t:'tavernAction',card:round}));
      await wait(2600);}
    const setA=await waitFor(tA,m=>m.t==='tavernSettled',6000);
    const setB=await waitFor(tB,m=>m.t==='tavernSettled',6000);
    ok('tavern cards: seven equal values discarded, draw returns stakes',
      !!setA&&!!setB&&setA.delta===7&&setB.delta===7&&
      setA.mySticks.length===7&&setA.mySticks.every(x=>x===null));
    // cancel a waiting lobby: no coins move
    const escBefore=tA.msgs.filter(m=>m.t==='tavernEscrow').length;
    tA.ws.send(JSON.stringify({t:'tavernCreate',game:'arm',stake:5,coins:100}));
    await waitFor(tA,m=>m.t==='tavernLobby');
    tA.ws.send(JSON.stringify({t:'tavernCancel'}));
    await wait(400);
    ok('tavern: cancelling a waiting challenge takes no coins',
      tA.msgs.filter(m=>m.t==='tavernEscrow').length===escBefore);
    // arm wrestling started, one leaves: the other takes both stakes
    tA.ws.send(JSON.stringify({t:'tavernCreate',game:'arm',stake:6,coins:100}));
    const armLobby=await waitFor(tB,m=>m.t==='tavernList'&&
      m.lobbies.some(l=>l.game==='arm'&&l.stake===6&&l.hostNick==='ВыкинулА'),8000);
    tB.ws.send(JSON.stringify({t:'tavernJoin',
      lobbyId:armLobby.lobbies.find(l=>l.game==='arm'&&l.stake===6).id,coins:100}));
    await waitFor(tA,m=>m.t==='tavernGame'&&m.game==='arm');
    tB.ws.send(JSON.stringify({t:'tavernLeave'}));
    const forfeit=await waitFor(tA,m=>m.t==='tavernSettled'&&m.result==='forfeitWin');
    ok('tavern arm: leaving mid-game gives both stakes to the opponent',
      !!forfeit&&forfeit.delta===12);
    // play with a bot: same escrow, bot moves by itself, fair settlement
    const escBotBefore=tA.msgs.filter(m=>m.t==='tavernEscrow').length;
    tA.ws.send(JSON.stringify({t:'tavernBot',game:'cards',stake:4,coins:100}));
    const botEsc=await waitFor(tA,m=>m.t==='tavernEscrow'&&m.stake===4,8000);
    ok('tavern bot: stake on the table against the bot rider',
      !!botEsc&&botEsc.delta===-4&&botEsc.oppNick.includes('Бот')&&
      tA.msgs.filter(m=>m.t==='tavernEscrow').length===escBotBefore+1);
    const botGameId=botEsc&&botEsc.gameId;
    for(let round=0;round<7;round++){
      await waitFor(tA,m=>m.t==='tavernGame'&&m.gameId===botGameId&&
        m.round===round+1&&m.phase==='pick',9000);
      tA.ws.send(JSON.stringify({t:'tavernAction',card:round}));
      await wait(500);}
    const botSet=await waitFor(tA,m=>m.t==='tavernSettled'&&m.gameId===botGameId,12000);
    ok('tavern bot cards: bot plays all seven turns and settles fairly',
      !!botSet&&[0,4,8].includes(botSet.delta)&&botSet.oppNick.includes('Бот')&&
      botSet.mySticks.length===7&&botSet.oppSticks.length===7);
    // bot arm wrestling starts; leaving gives the stake to the bot
    tA.ws.send(JSON.stringify({t:'tavernBot',game:'arm',stake:3,coins:100}));
    const botArmEsc=await waitFor(tA,m=>m.t==='tavernEscrow'&&m.stake===3,8000);
    await waitFor(tA,m=>m.t==='tavernGame'&&m.gameId===(botArmEsc&&botArmEsc.gameId)&&m.game==='arm',8000);
    tA.ws.send(JSON.stringify({t:'tavernLeave'}));
    const botArmSet=await waitFor(tA,m=>m.t==='tavernSettled'&&
      m.gameId===(botArmEsc&&botArmEsc.gameId),8000);
    ok('tavern bot arm: game starts, leaving loses the stake to the bot',
      !!botArmEsc&&!!botArmSet&&botArmSet.delta===0&&botArmSet.result==='lose');
    for(const c of [tA,tB])c.ws.send(JSON.stringify({t:'loc',loc:'forest'}));await wait(400);}
  { // cave room: few creatures, all on the passage; dungeon guards posted
    const cC=dropA;
    cC.ws.send(JSON.stringify({t:'loc',loc:'cave'}));
    const caveRoom=await waitFor(cC,m=>m.t==='room'&&m.loc==='cave');
    ok('cave: at most 10 creatures, spread along the passage',
      !!caveRoom&&caveRoom.mobs.length<=10&&caveRoom.mobs.length>=6);
    let minPair=1e9;
    for(let i=0;i<caveRoom.mobs.length;i++)for(let j=i+1;j<caveRoom.mobs.length;j++)
      minPair=Math.min(minPair,Math.hypot(caveRoom.mobs[i].x-caveRoom.mobs[j].x,
        caveRoom.mobs[i].y-caveRoom.mobs[j].y));
    ok('cave: creatures do not sit on each other (min gap '+Math.round(minPair)+')',minPair>120);
    cC.ws.send(JSON.stringify({t:'loc',loc:'dungeon1'}));
    const dungRoom=await waitFor(cC,m=>m.t==='room'&&m.loc==='dungeon1');
    const guards=dungRoom.mobs.filter(m=>m.guard);
    ok('dungeon: two skeleton guards hold the passage onward',
      guards.length===2&&guards.every(g=>g.type==='skeleton'&&g.x>2800));
    cC.ws.send(JSON.stringify({t:'loc',loc:'forest'}));await wait(400);}
  { // travel capped at five seconds, crag locked until dragon level
    // 10 everywhere, eggs feed the dragon for less than meat
    const routesSrc=html.slice(html.indexOf('const ROUTES='),html.indexOf('const ROUTE_HINT='));
    const routeSecs=[...routesSrc.matchAll(/:(\d+)(?=[,}])/g)].map(m=>+m[1]);
    ok('every road between locations takes at most five seconds',
      routeSecs.length>=20&&Math.max(...routeSecs)<=5&&
      html.includes('const TRAVEL_MAX_SECONDS=5')&&
      html.includes('let dur=Math.min(TRAVEL_MAX_SECONDS,secs)')&&
      srvSrc.includes('Math.min(5,+seconds||0)'));
    ok('sky crag locked until dragon level 10, explained RU/EN',
      html.includes('const SKY_DRAGON_LEVEL=10')&&
      html.includes('function skyBlockText()')&&
      html.includes('дракон ещё маленький, его нельзя оседлать')&&
      html.includes('still too small to ride')&&
      html.includes("if(id==='sky'){const skyBlock=skyBlockText();if(skyBlock){toast(skyBlock);return;}}")&&
      html.includes("if(!from)arriveLoc('forest','sky')")&&
      html.includes('🔒 нужен дракон 10 ур.')&&
      html.includes('🔒 ☁️ На утёс · дракон 10 ур.')&&
      srvSrc.includes('const SKY_DRAGON_LEVEL=10')&&
      srvSrc.includes("const skyDenied=m.loc==='sky'&&player.dragonLevel<SKY_DRAGON_LEVEL"));
    const skyKid=await client('Малыш');
    skyKid.ws.send(JSON.stringify({t:'hello',nick:'Малыш',level:1,dragonColor:'green',dragonLevel:9}));
    skyKid.ws.send(JSON.stringify({t:'loc',loc:'sky',from:'forest'}));
    const denied=await waitFor(skyKid,m=>m.t==='loc');
    ok('server puts a level 9 dragon rider back in the forest, not the crag',
      !!denied&&denied.loc==='forest'&&denied.skyDenied===true);
    skyKid.ws.send(JSON.stringify({t:'loc',loc:'sky',from:'forest',dragonLevel:10}));
    const allowed=await waitFor(skyKid,m=>m.t==='loc'&&m.loc==='sky');
    ok('server lets a level 10 dragon rider onto the crag',!!allowed&&!allowed.skyDenied);
    skyKid.ws.close();
    ok('eggs feed the dragon from bag and bowl, less filling than meat',
      html.includes('const MEAT_HUNGER=38,EGG_HUNGER=14')&&
      html.includes('function feedEggFromBag()')&&
      html.includes("action:a[0]==='meat'?()=>feedDragonFromBag():a[0]==='eggs'?()=>feedEggFromBag():null")&&
      html.includes("if(loc==='room'&&!battle){putFoodInBowl('egg');return;}")&&
      html.includes("if(S.eggs>0){putFoodInBowl('egg');return;}")&&
      html.includes('S.eggs--;')&&
      html.includes('S.dragon.hunger=clamp(S.dragon.hunger+EGG_HUNGER,0,100)')&&
      html.includes('сытости меньше, чем от мяса')&&
      html.includes('less filling than meat')&&
      html.includes("drawItemImg(c,'item-egg',616,458,36,false)")&&
      html.includes('bowlFood:[]'));
  }
  await wait(500);
  dropA.ws.send(JSON.stringify({t:'chat',text:'/money'}));
  dropA.ws.send(JSON.stringify({t:'chat',text:'/rename СекретныйНик'}));
  await wait(600);
  ok('server never broadcasts a slash command to world chat',
    !dropA.msgs.some(m=>m.t==='chat'&&m.msg.text==='/money')&&
    !dropB.msgs.some(m=>m.t==='chat'&&m.msg.text==='/money')&&
    !dropA.msgs.some(m=>m.t==='chat'&&(m.msg.text||'').includes('/rename'))&&
    !dropB.msgs.some(m=>m.t==='chat'&&(m.msg.text||'').includes('/rename')));
  dropA.ws.send(JSON.stringify({t:'chat',text:'обычное сообщение после чита'}));
  const afterCheat=await waitFor(dropB,m=>m.t==='chat'&&m.msg.text==='обычное сообщение после чита');
  ok('normal world chat still works after a slash command',!!afterCheat);
  dropB.ws.send(JSON.stringify({t:'battleLeave'}));
  dropA.ws.close();dropB.ws.close();
  clients.forEach(c=>c.ws.close());srv.kill();
  console.log(pass+'/'+(pass+fail)+' PASS');
  process.exit(fail?1:0);
})().catch(e=>{console.error(e);srv.kill();process.exit(1);});
