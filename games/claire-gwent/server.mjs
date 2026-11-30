import {imperialUnits,imperialSpecialArt} from './imperial.mjs';
import {leaders,factions} from './factions.mjs';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {createGame,mulligan,act,nextRound,concede,view,scores} from './engine.mjs';
import {ask, publicSpeech, record, outcome,salience} from './claire.mjs';
import {model} from './openai.mjs';
const key=process.env.OPENAI_API_KEY;
const games=new Map();
const idleLifetime = 24 * 60 * 60 * 1000;
let modelRequests = [];
function reserveModelRequest() {
  const now = Date.now();
  modelRequests = modelRequests.filter(time => time > now - 60_000);
  if (modelRequests.length >= 30) throw Error('Claire needs a break. Retry in one minute.');
  modelRequests.push(now);
}
const dir=new URL('./public/',import.meta.url);
function say(g, who, value) {
  const text = String(value ?? '').trim().slice(0,1000).replace(/sk-[A-Za-z0-9_-]{12,}/g, '[redacted]');
  if (!text) return;
  record(g, 'dialogue', {actor: who === 'you' ? 'Ian' : 'Claire', text});
  g.chat.push({who,text});
  if(g.chat.length > 30) g.chat.shift();
}
function move(g, side, id) {
  const index = g.history.length;
  const totals=()=>({you:scores(g,'you').total,claire:scores(g,'claire').total});
  const before=totals();
  act(g, side, id);
  const label = g.history[index].split(': ').slice(1).join(': ');
  record(g, 'move', {actor: side === 'you' ? 'Ian' : 'Claire', label, salience:salience(before,totals(),label,{...outcome(g),leader:id.startsWith('leader')}), ...outcome(g)});
}
function redraw(g, side, ids) {
  mulligan(g, side, ids);
  record(g, 'redraw', {actor: side === 'you' ? 'Ian' : 'Claire', count: ids.length, ...outcome(g)});
}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>20000)throw Error('Request too large');}return JSON.parse(s||'{}');}
function roundResults(g) {
  return g.events.filter(e => e.kind === 'round-result');
}
function snapshot(g){return {...view(g,'you'),rounds:roundResults(g),apiConfigured:!!key,model};}
const assets = new Map([['/','index.html'],['/table.css','table.css'],['/table.js','table.js'],
  ['/claire.webp','claire.webp'],['/folio.webp','folio.webp'],['/valley.webp','valley.webp']]);
for(const {art} of [...Object.values(leaders),...imperialUnits,...Object.values(imperialSpecialArt).map(art=>({art}))])assets.set('/'+art,art);
const types = {html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',webp:'image/webp'};

const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(req.method==='GET'&&url.pathname==='/api/catalog')return reply(res,200,{leaders,factions});if(req.method==='GET'&&url.pathname==='/health')return reply(res,200,{app:'claire-gwent'});if(req.method==='GET' && assets.has(url.pathname)){
  const file=assets.get(url.pathname);
  const bytes=await readFile(new URL(file,dir));
  res.writeHead(200,{'Content-Type':types[file.split('.').pop()]});return res.end(bytes);
}if(req.method!=='POST'||!url.pathname.startsWith('/api/'))return reply(res,404,{error:'Not found'});const host=req.headers.host;
if(!['127.0.0.1','localhost',process.env.PUBLIC_HOST].filter(Boolean).includes(host?.split(':')[0]) ||
   (req.headers.origin && new URL(req.headers.origin).host!==host) ||
   req.headers['content-type']?.split(';')[0]!=='application/json')
  return reply(res,403,{error:'Same-origin JSON required.'});
const data=await body(req);const now=Date.now();
for(const [id,match] of games){
  if(!match.busy && now-match.lastAccess>idleLifetime)games.delete(id);
}
if(url.pathname==='/api/new'){
  if(games.size>=128)return reply(res,429,{error:'Match limit reached. Try again after idle matches expire.'});
  const g=createGame(Math.random,data.mode,data.leaders,data.factions);record(g,'start',{...outcome(g),mode:g.mode,faction:factions[g.players.you.faction],factions:{you:g.players.you.faction,claire:g.players.claire.faction},leaders:Object.fromEntries(Object.entries(g.players).map(([side,p])=>[side,p.leader]))});g.lastAccess=now;games.set(g.id,g);return reply(res,200,snapshot(g));}const g=games.get(data.id);if(!g)return reply(res,404,{error:'Game expired. Start another.'});g.lastAccess=now;if(url.pathname==='/api/transcript'){
  if(g.busy || (data.version !== undefined && data.version !== g.version))return reply(res,409,{error:'The table is changing. Export again after this turn.'});
  return reply(res,200,{game:'Gwent Against Claire',complete:g.phase==='finished',mode:g.mode,version:g.version,
    exportedAt:new Date().toISOString(),status:outcome(g),rounds:roundResults(g),events:g.events});
}if(url.pathname==='/api/state')return reply(res,200,snapshot(g));if(g.busy)return reply(res,409,{error:'Another request is running.'});if(data.version!==g.version)return reply(res,409,{error:'Stale position',state:snapshot(g)});g.busy=true;const beforePhase=g.phase;try{switch(url.pathname){case '/api/mulligan':redraw(g,'you',data.ids);break;
case '/api/claire': {
  const opening = g.phase === 'mulligan' && g.players.you.mulliganDone && !g.players.claire.mulliganDone;
  if (!opening && !(g.phase === 'play' && g.turn === 'claire')) throw Error('Not Claire’s turn');
  reserveModelRequest();
  const decision = await ask(g, opening ? 'mulligan' : 'move');
  const draft = structuredClone(g);
  if (opening) redraw(draft, 'claire', decision.redraw);
  else move(draft, 'claire', decision.move_id);
  const privateNames=[...g.players.claire.hand,...g.players.claire.intel,...view(g,'claire').legal.filter(a=>a.leader==='magister' && a.target).map(a=>({name:a.target}))];
  const speech = publicSpeech(decision, privateNames, draft);
  draft.plan = decision.plan;
  say(draft, 'claire', speech);
  Object.assign(g, draft);
  break;
}
case '/api/play':move(g,'you',data.move);say(g,'you',data.chat);break;
case '/api/next':{
  const draws=nextRound(g);
  record(g,'round-start',{...outcome(g),draws});break;
}
case '/api/concede':
  concede(g);record(g,'concession',{actor:'Ian'});record(g,'match-result',outcome(g));break;
case '/api/concession-reply':{
  if(!g.conceded || g.acknowledged)throw Error('No pending concession');
  reserveModelRequest();
  const answer=await ask(g,'chat');
  say(g,'claire',publicSpeech(answer));g.acknowledged=true;g.version++;break;
}
case '/api/chat': {
  const message=String(data.chat??'').trim().slice(0,1000);
  if(!message)throw Error('Enter a message');
  const draft=structuredClone(g);
  say(draft,'you',message);
  reserveModelRequest();
  const answer=await ask(draft,'chat',g);
  const speech=publicSpeech(answer);
  say(g,'you',message);say(g,'claire',speech);g.version++;break;
}
default:throw Error('Unknown action');}
if(!g.conceded && beforePhase==='play' && g.roundResult){
  record(g,'round-result',{...g.roundResult});
  if(g.roundResult.bonus)record(g,'faction-draw',g.roundResult.bonus);
  if(g.phase==='finished')record(g,'match-result',outcome(g));
}
return reply(res,200,snapshot(g));}catch(e){return reply(res,400,{error:e.message,state:snapshot(g)});}finally{g.busy=false;}}catch(e){return reply(res,400,{error:e.message});}});
server.listen(Number(process.env.PORT||8787),'127.0.0.1',()=>console.log('Gwent Against Claire: http://127.0.0.1:'+server.address().port));
