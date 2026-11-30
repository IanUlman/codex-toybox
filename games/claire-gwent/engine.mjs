import {imperialUnits,imperialSpecialArt} from './imperial.mjs';
import {factions, leaders, selectLeader} from './factions.mjs';
import { randomUUID } from 'node:crypto';
export const ROWS=['melee','ranged','siege'];
const unit=(name,row,power,ability='')=>({name,row,power,ability,kind:'unit'});
const special=(name,ability,row=null)=>({name,ability,row,power:0,kind:'special'});
const roster=[unit('Vanguard','melee',4,'bond'),unit('Vanguard','melee',4,'bond'),unit('Vanguard','melee',4,'bond'),unit('Shieldbearer','melee',5),unit('Duelist','melee',6),unit('Royal Champion','melee',9,'hero'),unit('Infiltrator','melee',3,'spy'),unit('Envoy','melee',5,'spy'),unit('Archer','ranged',4,'bond'),unit('Archer','ranged',4,'bond'),unit('Longbowman','ranged',5),unit('Ranger','ranged',6),unit('Field Surgeon','ranged',3,'medic'),unit('Banner Bearer','ranged',4,'morale'),unit('Huntress','ranged',8,'hero'),unit('Ballista','siege',6),unit('Trebuchet','siege',7),unit('Onager','siege',6),unit('Engineer','siege',4,'medic'),unit('Siege Captain','siege',5,'morale'),unit('Swordsman','melee',4),unit('Crossbowman','ranged',5),special('Decoy','decoy'),special('Command Horn','horn'),special('Scorch','scorch'),special('Frost','weather','melee'),special('Fog','weather','ranged'),special('Rain','weather','siege'),special('Clear Skies','clear')];
const enemy=p=>p==='you'?'claire':'you';
function shuffle(a,rng=Math.random){for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const board=()=>Object.fromEntries(ROWS.map(r=>[r,[]]));
function player(side,rng,choice,faction='northern'){
  if(faction==='random')faction=rng()<0.5?'northern':'nilfgaard';
  if(!Object.hasOwn(factions,faction))throw Error('Unknown faction');
  const specials=roster.filter(c=>c.kind==='special').map(c=>({...c,art:imperialSpecialArt[c.name]}));
  const cards=faction==='northern'?roster:[...imperialUnits,...specials];
  const deck=shuffle(cards.map((c,i)=>({...c,id:side+'-'+i})),rng);
  return {faction,leader:selectLeader(choice??factions[faction].leaders[0],faction,rng),intel:[],exhausted:false,siegeBoost:false,hand:deck.splice(0,10),deck,discard:[],board:board(),horns:{},passed:false,gems:2};
}
export function createGame(rng=Math.random,mode='variant',choices={},sides={}){
  if(!['classic','variant'].includes(mode))throw Error('Unknown draw mode');
  const starter=rng()<.5?'you':'claire';
  const players={you:player('you',rng,choices.you,sides.you),claire:player('claire',rng,choices.claire??'random',sides.claire)};
  const history=Object.entries(players).map(([side,p])=>side+' · '+factions[p.faction].name+' · '+factions[p.faction].description);
  return {id:randomUUID(),mode,version:0,round:1,phase:'mulligan',turn:starter,starter,players,weather:{},suppressed:[],events:[],history,chat:[],result:null,roundResult:null};
}
export function mulligan(g,side,ids){if(g.phase!=='mulligan'||g.players[side].mulliganDone)throw Error('Mulligan unavailable');const p=g.players[side];if(!Array.isArray(ids)||ids.length>2||new Set(ids).size!==ids.length||ids.some(id=>!p.hand.some(c=>c.id===id)))throw Error('Invalid redraw');const removed=ids.map(id=>p.hand.splice(p.hand.findIndex(c=>c.id===id),1)[0]);p.hand.push(...p.deck.splice(0,removed.length));p.deck.push(...removed);shuffle(p.deck);p.mulliganDone=true;g.history.push(`${side} redraws ${ids.length} card(s).`);g.version++;if(Object.values(g.players).every(x=>x.mulliganDone))g.phase='play';}
export function strengths(g,side,row){const p=g.players[side],cards=p.board[row];return cards.map(c=>{if(c.kind!=='unit')return 0;if(c.ability==='hero')return c.power;let n=g.weather[row]?1:c.power;if(c.ability==='bond')n*=cards.filter(x=>x.name===c.name&&x.ability==='bond').length;n+=cards.filter(x=>x.id!==c.id&&x.ability==='morale').length;if(p.horns[row] || (row==='siege' && p.siegeBoost))n*=2;return Math.max(0,n-(g.suppressed.includes(c.id)?2:0));});}
export function scores(g,side){const rows=Object.fromEntries(ROWS.map(r=>[r,strengths(g,side,r).reduce((a,b)=>a+b,0)]));return {...rows,total:Object.values(rows).reduce((a,b)=>a+b,0)};}
function reviveTargets(p){return p.discard.filter(c=>c.kind==='unit'&&c.ability!=='hero'&&c.ability!=='medic');} // no chained medics in v1
function leaderActions(g,p){
  const opp=g.players[enemy(g.turn)];
  if(p.exhausted)return [];
  const ability=leaders[p.leader].ability;
  function action(target,details){
    return {id:'leader'+(target?':'+target:''),leader:p.leader,target,label:ability+(details?' — '+details:target?' — play '+target:'')};
  }
  if(p.leader==='chancellor')return opp.discard.filter(c=>c.kind==='unit'&&c.ability!=='hero').map(c=>action(c.id,c.name));
  if(p.leader==='spymaster')return opp.hand.length||p.deck.length?[action(null)]:[];
  if(p.leader==='general')return ROWS.filter(row=>scores(g,enemy(g.turn))[row]>=10 && opp.board[row].some(c=>c.kind==='unit'&&c.ability!=='hero')).map(row=>action(row,row));
  if(p.leader==='marshal')return Object.keys(g.weather).length?[action(null)]:[];
  if(p.leader==='siegemaster')return p.horns.siege?[]:[action(null)];
  return ['Frost','Fog','Rain'].filter(name=>p.deck.some(c=>c.name===name)).map(action);
}
function clearWeather(g){
  for(const cards of Object.values(g.weather))for(const {playedBy,...card} of cards)
    g.players[playedBy].discard.push(card);
  g.weather={};
}
function activate(g,side,action){
  const p=g.players[side];
  const other=enemy(side),opp=g.players[other];
  if(p.leader==='chancellor')p.hand.push(opp.discard.splice(opp.discard.findIndex(c=>c.id===action.target),1)[0]);
  if(p.leader==='spymaster'){
    p.intel=shuffle([...opp.hand]).slice(0,3).map(({name,power,row,ability})=>({name,power,row,ability}));
    p.hand.push(...p.deck.splice(0,1));
  }
  if(p.leader==='general'){
    const row=action.target,values=strengths(g,other,row);
    const eligible=opp.board[row].filter(c=>c.kind==='unit'&&c.ability!=='hero');
    const highest=Math.max(...eligible.map(c=>values[opp.board[row].indexOf(c)]));
    opp.board[row]=opp.board[row].filter((c,i)=>{
      if(!eligible.includes(c)||values[i]!==highest)return true;
      opp.discard.push(c);return false;
    });
  }
  p.exhausted=true;
  if(p.leader==='marshal')clearWeather(g);
  if(p.leader==='siegemaster')p.siegeBoost=true;
  if(p.leader==='magister'){
    const index=p.deck.findIndex(c=>c.name===action.target);
    place(g,side,p.deck.splice(index,1)[0]);
  }
}
export function legal(g,side){if(g.phase!=='play'||g.turn!==side||g.players[side].passed)return [];const p=g.players[side];let a=[{id:'pass',label:'Pass for this round'},...leaderActions(g,p)];for(const c of p.hand){const add=(target,label)=>a.push({id:c.id+(target?':'+target:''),card:c.id,target,label});if(c.kind==='unit'){
  const targets=Object.values(g.players[enemy(side)].board).flat().filter(t=>t.kind==='unit'&&t.ability!=='hero'&&!g.suppressed.includes(t.id));
  if(c.ability==='medic'&&reviveTargets(p).length){
    for(const t of reviveTargets(p)){
      add(t.id,c.name+': revive '+t.name);
      if(t.ability==='suppression')for(const victim of targets)add(t.id+'~'+victim.id,c.name+': revive '+t.name+' and suppress '+victim.name);
    }
  }else{
    add(null,'Play '+c.name+' ('+c.power+')');
    if(c.ability==='suppression')for(const victim of targets)add(victim.id,c.name+': suppress '+victim.name);
  }
}else if(c.ability==='decoy'){for(const r of ROWS)for(const t of p.board[r])if(t.kind==='unit'&&t.ability!=='hero')add(t.id,`Decoy: retrieve ${t.name}`);}else if(c.ability==='horn'){for(const r of ROWS)if(!p.horns[r] && !(r==='siege' && p.siegeBoost))add(r,`Horn: ${r}`);}else add(null,`Play ${c.name}`);}return a;}
function place(g,side,c,target){const p=g.players[side],opp=g.players[enemy(side)];if(c.kind==='unit'){const dest=c.ability==='spy'?opp:p;dest.board[c.row].push(c);if(c.ability==='suppression'&&target)g.suppressed.push(target);if(c.ability==='spy')p.hand.push(...p.deck.splice(0,2));if(c.ability==='medic'&&target){const [revive,victim]=target.split('~');const t=p.discard.splice(p.discard.findIndex(x=>x.id===revive),1)[0];place(g,side,t,victim);}return;}
if(c.ability==='decoy'){for(const r of ROWS){const i=p.board[r].findIndex(x=>x.id===target);if(i>=0){p.hand.push(p.board[r][i]);p.board[r][i]=c;return;}}}if(c.ability==='horn'){p.horns[target]=c;return;}if(c.ability==='weather'){(g.weather[c.row]??=[]).push({...c,playedBy:side});return;}if(c.ability==='clear'){clearWeather(g);}if(c.ability==='scorch'){const entries=[];for(const s of ['you','claire'])for(const r of ROWS){const values=strengths(g,s,r);g.players[s].board[r].forEach((card,i)=>{if(card.kind==='unit'&&card.ability!=='hero')entries.push({s,r,card,value:values[i]});});}const max=Math.max(-Infinity,...entries.map(x=>x.value));for(const x of entries.filter(x=>x.value===max)){const owner=g.players[x.s];owner.board[x.r]=owner.board[x.r].filter(t=>t.id!==x.card.id);owner.discard.push(x.card);}}p.discard.push(c);}
function finish(g){const you=scores(g,'you').total,claire=scores(g,'claire').total;const supremacies=Object.keys(g.players).filter(s=>factions[g.players[s].faction].winsTies);const winner=you===claire?(supremacies.length===1?supremacies[0]:'draw'):you>claire?'you':'claire';if(you===claire&&winner!=='draw')g.history.push(winner+' wins the tie by Imperial Supremacy.');if(winner!=='you')g.players.you.gems--;if(winner!=='claire')g.players.claire.gems--;g.roundResult={you,claire,winner,...(you===claire && winner!=='draw'?{decidedBy:'Imperial Supremacy'}:{})};g.history.push(`Round ${g.round}: ${you}–${claire}; ${winner}.`);if(g.players.you.gems===0||g.players.claire.gems===0){g.phase='finished';g.result=g.players.you.gems===g.players.claire.gems?'draw':g.players.you.gems>g.players.claire.gems?'you':'claire';}else {
  g.phase='roundEnd';
  if(winner!=='draw' && factions[g.players[winner].faction].winDraw){
    const p=g.players[winner], faction=factions[p.faction];
    const drawn=p.deck.splice(0,faction.winDraw);
    p.hand.push(...drawn);
    g.roundResult.bonus={side:winner,ability:faction.passive,count:drawn.length};
    g.history.push(winner+' · '+faction.passive+': drew '+drawn.length+' card(s).');
  }
}}
export function act(g,side,id){const a=legal(g,side).find(x=>x.id===id);if(!a)throw Error('Illegal or stale move');const p=g.players[side],opp=g.players[enemy(side)];if(id==='pass')p.passed=true;else if(a.leader)activate(g,side,a);else{const c=p.hand.splice(p.hand.findIndex(x=>x.id===a.card),1)[0];place(g,side,c,a.target);}g.suppressed=g.suppressed.filter(id=>Object.values(g.players).some(p=>Object.values(p.board).flat().some(c=>c.id===id)));g.history.push(`${side}: ${a.label}`);g.version++;if(p.passed&&opp.passed)finish(g);else g.turn=opp.passed?side:enemy(side);}
export function nextRound(g){if(g.phase!=='roundEnd')throw Error('No round to advance');for(const p of Object.values(g.players)){for(const r of ROWS)p.discard.push(...p.board[r]);p.discard.push(...Object.values(p.horns));p.board=board();p.horns={};p.siegeBoost=false;p.passed=false;}clearWeather(g);g.suppressed=[];g.starter=g.roundResult.winner==='draw'?enemy(g.starter):g.roundResult.winner;g.turn=g.starter;g.round++;g.roundResult=null;g.phase='play';g.version++;
  const draws={};
  if(g.mode==='variant' && [2,3].includes(g.round)){
    for(const [side,p] of Object.entries(g.players)){
      const cards=p.deck.splice(0,2);
      p.hand.push(...cards);
      draws[side]=cards.length;
      g.history.push(side+' draws '+cards.length+' for round '+g.round+'.');
    }
  }
  return draws;
}
export function concede(g){
  if(g.phase==='finished')throw Error('Match already finished');
  g.phase='finished';g.result='claire';g.conceded=true;g.version++;
  g.history.push('Ian concedes the match. Claire wins.');
}
export function view(g,side){const playerView=s=>{const p=g.players[s];return {faction:factions[p.faction],leader:{id:p.leader,...leaders[p.leader],exhausted:p.exhausted},siegeBoost:p.siegeBoost,gems:p.gems,passed:p.passed,handCount:p.hand.length,deckCount:p.deck.length,...(s===side?{hand:p.hand,intel:p.intel,mulliganDone:!!p.mulliganDone}:{}),discard:p.discard,board:Object.fromEntries(ROWS.map(r=>[r,p.board[r].map((c,i)=>({...c,suppressed:g.suppressed.includes(c.id),effective:strengths(g,s,r)[i]}))])),horns:Object.keys(p.horns),scores:scores(g,s)};};return {id:g.id,mode:g.mode,conceded:!!g.conceded,version:g.version,round:g.round,phase:g.phase,turn:g.turn,starter:g.starter,weather:Object.keys(g.weather),players:{you:playerView('you'),claire:playerView('claire')},legal:legal(g,side),history:g.history.slice(-24),chat:g.chat.slice(-30),result:g.result,roundResult:g.roundResult};}
