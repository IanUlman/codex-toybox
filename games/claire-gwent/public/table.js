'use strict';
const $ = id => document.getElementById(id);
const rows = ['melee','ranged','siege'];
const rowIcons = {melee:'⚔',ranged:'➶',siege:'♜'};
const names = ['Vanguard','Shieldbearer','Duelist','Royal Champion','Infiltrator','Envoy',
  'Archer','Longbowman','Ranger','Field Surgeon','Banner Bearer','Huntress','Ballista',
  'Trebuchet','Onager','Engineer','Siege Captain','Swordsman','Crossbowman','Decoy',
  'Command Horn','Scorch','Frost','Fog','Rain','Clear Skies'];
const abilities = {
  suppression:['↓','Suppression','May reduce one opposing non-hero unit by two after all modifiers, minimum zero, until it leaves or the round ends. Does not stack.'],
  hero:['★','Hero','Immune to weather, horn, morale and Scorch. Cannot be retrieved or revived.'],
  spy:['◉','Spy','Enters Ian’s or Claire’s opposing melee row. The player who plays it draws up to two cards.'],
  medic:['✚','Medic','Revive one discarded non-hero, non-medic unit if available. Its play ability resolves again.'],
  bond:['∞','Tight bond','Multiply base strength by the number of matching bonded units in the same row.'],
  morale:['⚑','Morale','Each other non-hero unit in this row gains one strength.'],
  decoy:['↩','Decoy','Exchange this zero-strength decoy for a non-hero unit on your battlefield. The unit returns to your hand.'],
  horn:['♪','Command Horn','Double all non-hero strength in one friendly row. Only one horn per row.'],
  scorch:['♨','Scorch','Discard every unit tied for the highest effective non-hero strength on either side.'],
  weather:['☁','Weather','Set every non-hero unit’s base strength in the indicated row to one on both sides, before other modifiers.'],
  clear:['☀','Clear skies','Remove all weather from every row on both sides.']
};
let state, busy=false, pending='', error='', tab='conversation', opener=null;
let selected=null, dragging=null;
const redraw=new Set();
function el(tag,text,cls){
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
function art(c){
  const i=names.indexOf(c.name), n=el('span',null,'art');
  n.dataset.subject = c.name;
  if(c.art){n.classList.add('individualArt');n.style.setProperty('--portrait','url('+c.art+')');}
  n.style.setProperty('--x',(i%6)*20+'%');
  n.style.setProperty('--y',Math.floor(i/6)*25+'%');
  return n;
}
function face(c,interactive=true){
  const ability=abilities[c.ability], n=el(interactive?'button':'div',null,'card '+(c.ability==='hero'?'hero':''));
  n.append(art(c),el('span',c.kind==='special'?'✦':c.effective??c.power,'strength'),
    el('span',c.name,'cardName'));
  if(c.suppressed)n.append(el('span','↓2','suppressed'));
  if(c.row)n.append(el('span',rowIcons[c.row],'rowIcon'));
  if(ability)n.append(el('span',ability[0],'ability'));
  const label=[c.name,c.kind==='unit'?'strength '+(c.effective??c.power):'Special',c.row,ability?.[1],c.suppressed?'Suppressed':''].filter(Boolean).join(', ');
  n.setAttribute('aria-label',label);
  if(interactive){n.dataset.card=c.id;n.title=label;bindCard(n,c);}
  return n;
}
function button(parent,label,fn,primary=false){
  const b=el('button',label,primary?'primary':'');
  b.onclick=fn;b.disabled=busy;parent.append(b);return b;
}
function legalFor(c){return state.legal.filter(a=>a.card===c.id);}
function rowFor(c,a){
  if(c.ability==='horn')return 'you-'+a.target;
  if(c.kind==='unit')return (c.ability==='spy'?'claire-':'you-')+c.row;
  if(c.ability==='weather')return 'you-'+c.row;
  return null;
}
function highlight(c){
  const valid=new Set(c?legalFor(c).map(a=>rowFor(c,a)):[]);
  document.querySelectorAll('[data-row]').forEach(n=>n.classList.toggle('validRow',valid.has(n.dataset.row)));
}
function bindCard(n,c){
  const inHand=state.players.you.hand.some(x=>x.id===c.id);
  n.title+=' · Right-click or hold for details';
  let timer,origin,suppress=false;
  const cancel=()=>{clearTimeout(timer);origin=null;};
  n.oncontextmenu=e=>{e.preventDefault();cancel();suppress=true;inspect(c);};
  n.onpointerdown=e=>{
    suppress=false;
    if(e.pointerType==='mouse')return;
    origin=[e.clientX,e.clientY];
    timer=setTimeout(()=>{suppress=true;inspect(c);},500);
  };
  n.onpointermove=e=>{if(origin && Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>8)cancel();};
  n.onpointerup=n.onpointercancel=n.onpointerleave=cancel;
  n.onkeydown=e=>{if(e.key.toLowerCase()==='i'){e.preventDefault();inspect(c);}};
  n.onclick=()=>{
    if(suppress){suppress=false;return;}
    if(!inHand){inspect(c);return;}
    if(busy)return;
    if(state.phase==='mulligan'&&!state.players.you.mulliganDone){
      if(redraw.has(c.id))redraw.delete(c.id);else if(redraw.size<2)redraw.add(c.id);
    }else if(state.phase==='play'&&state.turn==='you')selected=selected===c.id?null:c.id;
    else {inspect(c);return;}
    render();document.querySelector('#hand [data-card="'+c.id+'"]')?.focus({preventScroll:true});
  };
  n.draggable=inHand&&!busy&&matchMedia('(any-pointer:fine)').matches&&legalFor(c).some(a=>rowFor(c,a));
  n.ondragstart=e=>{dragging=c;highlight(c);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',c.id);};
  n.ondragend=()=>{dragging=null;highlight(state.players.you.hand.find(x=>x.id===selected));};
}
function inspect(c,choose=false){
  opener=c.id;
  const panel=$('inspection'), preview=face(c,false);
  preview.classList.add('preview');
  const ability=abilities[c.ability];
  panel.replaceChildren(preview,el('h2',c.name),el('p',[c.row||'Special',ability?.[1]||'Unit'].join(' · '),'meta'),
    el('p',ability?.[2]||'Adds its printed strength to its row.'));
  if(choose){
    const options=el('div',null,'inspectActions');panel.append(options);
    const targets=[...state.players.you.discard,...Object.values(state.players.you.board).flat(),...Object.values(state.players.claire.board).flat()];
    for(const a of legalFor(c)){
      const target=targets.find(t=>t.id===a.target);
      const b=button(options,target&&c.ability!=='suppression'?(c.ability==='medic'?'Revive ':'Retrieve ')+target.name:a.label,()=>{
        $('inspect').close();play(a.id);
      },true);
      if(target){
        const thumb=art(target);thumb.classList.add('targetThumb');b.prepend(thumb);
        b.append(el('small',target.row+' · '+(target.effective??target.power)+' strength'));
      }
    }
  }
  if(!$('inspect').open)$('inspect').showModal();
}
function choosePlay(c){
  const options=legalFor(c);
  if(options.some(a=>a.target))inspect(c,true);
  else if(options.length===1)play(options[0].id);
}
function showDiscard(owner,cards){
  $('pileTitle').textContent=owner+' · Discard pile';
  const list=$('discardList');
  list.replaceChildren();
  if(!cards.length)list.append(el('li','No discarded cards.'));
  for(const c of [...cards].reverse()){
    const entry=el('li');
    const thumb=art(c);thumb.classList.add('targetThumb');
    entry.append(thumb,el('strong',c.name),el('small',[
      c.row, c.kind==='unit'?c.power+' strength':'Special', abilities[c.ability]?.[1]
    ].filter(Boolean).join(' · ')));
    list.append(entry);
  }
  $('pileDialog').showModal();
}
function leaderPortrait(leader){
  const img=el('img',null,'leaderPortrait');
  img.src=leader.art;img.alt='';
  return img;
}
function showLeader(id){
  const {leader,faction}=state.players[id], panel=$('leaderDetails');
  const title=el('h2',leader.name);title.id='leaderTitle';
  panel.replaceChildren(leaderPortrait(leader),title,el('p',faction.name+' · '+(leader.exhausted?'Exhausted':'Ready'),'meta'),
    el('h3',leader.ability),el('p',leader.description),el('p',faction.passive+' · '+faction.description,'meta'));
  if(id==='you'){
    const options=state.legal.filter(a=>a.leader);
    if(!options.length || busy){
      const unavailable=button(panel,leader.exhausted?'Already activated':'Activation unavailable',()=>{});
      unavailable.disabled=true;
    }else for(const action of options)button(panel,action.target?action.label:'Activate leader',()=>{
      $('leaderDialog').close();play(action.id);
    },true);
  }
  if(id==='you' && leader.id==='spymaster' && leader.exhausted){
    panel.append(el('h3','Private intelligence at activation'));
    panel.append(el('p',state.players.you.intel.map(c=>c.name).join(' · ')||'No cards seen.'));
  }
  $('leaderDialog').showModal();
}
function side(id){
  const p=state.players[id], active=state.phase==='play'&&state.turn===id;
  const section=el('section',null,'side'+(active?' active':''));
  section.dataset.faction=p.faction.name;
  const head=el('div',null,'boardhead');
  const wins=state.rounds.filter(r=>r.winner===id).length;
  const score=el('strong',p.scores.total,'score');score.dataset.score=id;
  score.setAttribute('aria-label','Total strength '+p.scores.total);
  const gems=el('span','◆'.repeat(p.gems)+'◇'.repeat(2-p.gems),'gems');
  gems.title=p.gems+' gems remaining';gems.setAttribute('aria-label',gems.title);
  const owner=id==='you'?'Ian':'Claire';
  const deck=el('span',null,'pile');
  deck.append(el('span',null,'art back'),el('span','Deck '+p.deckCount));
  const discard=el('button',null,'pile discard');
  const top=p.discard.at(-1);
  const tile=top?art(top):el('span',null,'emptyPile');
  tile.classList.add('pileTile');
  discard.append(tile,el('span','Discard '+p.discard.length));
  discard.setAttribute('aria-label',owner+' discard pile, '+p.discard.length+' cards. Inspect');
  discard.setAttribute('aria-haspopup','dialog');
  discard.onclick=()=>showDiscard(owner,p.discard);
  head.append(el('h3',owner),gems,el('small',wins+(wins===1?' win':' wins'),'wins'),
    el('strong','Hand '+p.handCount,'handStat'),deck,discard,
    el('span',p.passed?'Passed':active?(id==='you'?'Your turn':'Claire’s turn'):'','badge'),score);
  const command=el('button',null,'leaderRail');
  command.dataset.leader=id;
  command.classList.toggle('spent',p.leader.exhausted);
  command.setAttribute('aria-label',owner+' · '+p.faction.name+' · '+p.leader.name+' · '+(p.leader.exhausted?(id==='you'&&p.leader.id==='spymaster'?'Exhausted · Intel':'Exhausted'):'Ready'));
  command.append(leaderPortrait(p.leader),el('span',p.leader.name.replace('The ','')),el('small',p.leader.exhausted?(id==='you'&&p.leader.id==='spymaster'?'Exhausted · Intel':'Exhausted'):'Ready'));
  command.onclick=()=>showLeader(id);
  command.title=command.getAttribute('aria-label');
  const identity=head.querySelector('h3');identity.append(el('small',p.faction.name,'factionName'));
  head.insertBefore(command,identity.nextSibling);
  section.append(head);
  for(const row of id==='you'?rows:[...rows].reverse()){
    const wet=state.weather.includes(row),horn=p.horns.includes(row)||(row==='siege'&&p.siegeBoost);
    const line=el('div',null,'row'+(wet?' weather':'')+(horn?' horn':''));
    line.dataset.row=id+'-'+row;
    function dropOptions(){return dragging&&!busy?legalFor(dragging).filter(a=>rowFor(dragging,a)===line.dataset.row):[];}
    line.ondragover=e=>{if(dropOptions().length){e.preventDefault();e.dataTransfer.dropEffect='move';}};
    line.ondrop=e=>{
      const options=dropOptions();
      if(!options.length)return;
      e.preventDefault();const c=dragging;dragging=null;
      if(options.some(a=>a.target))inspect(c,true);
      else play(options[0].id);
    };
    const title=el('div',rowIcons[row]+' '+row,'rowlabel');
    title.append(el('small',[wet?'Weather':'',horn?(row==='siege'&&p.siegeBoost?'Leader ×2':'Horn ×2'):''].filter(Boolean).join(' · ')));
    const lane=el('div',null,'lane');
    lane.style.setProperty('--n',Math.max(1,p.board[row].length));
    lane.append(...p.board[row].map(c=>face(c)));
    line.append(title,lane,el('strong',p.scores[row],'subtotal'));section.append(line);
  }
  return section;
}
function render(){
  $('error').textContent=error;$('new').disabled=busy;$('export').disabled=!state||busy;
  if(!state)return;
  $('concede').disabled=busy||state.phase==='finished';
  $('mode').textContent=state.mode==='classic'?'Classic':'Claire Variant';
  $('round').textContent='Round '+(['I','II','III'][state.round-1]||state.round);
  $('board').replaceChildren(side('claire'),side('you'));
  if(state.phase==='mulligan'&&!state.players.you.mulliganDone){
    const opening=el('div',null,'opening');
    opening.append(el('span',null,'art openingBack'),el('div','Choose your opening hand'),
      el('small',redraw.size+' of 2 exchanges marked'));
    $('board').append(opening);
  }
  const hand=state.players.you.hand;
  $('handCount').textContent=hand.length+' cards';$('hand').style.setProperty('--n',Math.max(1,hand.length));
  $('hand').replaceChildren(...hand.map(c=>{
    const n=face(c);
    n.classList.toggle('selected',c.id===selected);n.setAttribute('aria-pressed',String(c.id===selected||redraw.has(c.id)));
    if(redraw.has(c.id)){n.classList.add('chosen');n.setAttribute('aria-label',n.title+', marked for redraw');}
    return n;
  }));
  const card=hand.find(c=>c.id===selected);highlight(card);
  const actions=$('actions');actions.replaceChildren();
  let status='';
  if(state.phase==='mulligan'){
    status=state.players.you.mulliganDone?'Waiting for Claire’s opening hand.':'Opening draw · Tap up to two cards to exchange.';
    if(!state.players.you.mulliganDone)button(actions,'Confirm redraw ('+redraw.size+'/2)',()=>run('/api/mulligan',{ids:[...redraw]}),true);
    else if(!busy)button(actions,'Ask Claire to redraw',()=>run('/api/claire'));
  }else if(state.phase==='play'){
    status=state.turn==='you'?'Your turn · Select a card or drag it to its row.':'Claire’s turn.';
    if(state.turn==='you'){
      if(card){
        const options=legalFor(card);
        status=card.name+(options.length?' selected.':' · No legal target.');
        if(options.length)button(actions,options.some(a=>a.target)?'Choose target':'Play card',()=>choosePlay(card),true);
      }
      button(actions,'Pass round',()=>play('pass'));
    }
    else if(!busy)button(actions,'Continue Claire’s turn',()=>run('/api/claire'));
  }else{
    const r=state.roundResult;
    status=state.conceded?'Ian conceded · Claire wins.':'Round '+state.round+' · Ian '+r.you+' — Claire '+r.claire+' · '+winner(r.winner);
    if(state.phase==='finished')button(actions,'Match result',conclusion,true);
    else button(actions,'Next round',()=>run('/api/next'),true);
  }
  $('status').textContent=status+(state.apiConfigured?'':' · API key missing.');
  $('thinking').textContent=['/api/claire','/api/chat','/api/concession-reply'].includes(pending)?'Claire is thinking…':'';
  const messages=$('messages');
  const stick=messages.scrollHeight-messages.scrollTop-messages.clientHeight<25;
  messages.replaceChildren(...state.chat.map(m=>{
    const n=el('div',null,'msg '+m.who);
    n.append(el('b',m.who==='you'?'Ian':'Claire'),el('p',m.text));return n;
  }));
  if(stick)messages.scrollTop=messages.scrollHeight;
  $('log').replaceChildren(...[...state.history].reverse().map(t=>el('p',t)));
  $('send').disabled=busy;
  $('export').textContent=state.phase==='finished'?'Download complete transcript':'Download transcript so far';
}
function winner(id){return id==='draw'?'Draw':id==='you'?'Ian wins':'Claire wins';}
function conclusion(){
  $('verdict').textContent=winner(state.result)+' · Match complete';
  $('results').textContent=(state.conceded?'Ian conceded the match.\n':'')+state.rounds.map(r=>'Round '+r.round+'   ·   Ian '+r.you+' — '+r.claire+' Claire   ·   '+winner(r.winner)).join('\n');
  if(!$('ending').open)$('ending').showModal();
}
function selectTab(value){
  tab=value;
  for(const id of ['conversation','chronicle'])$(id).setAttribute('aria-pressed',String(id===tab));
  $('messages').hidden=tab!=='conversation';$('log').hidden=tab==='conversation';
}
$('conversation').onclick=()=>selectTab('conversation');$('chronicle').onclick=()=>selectTab('chronicle');
document.querySelectorAll('dialog .close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('inspect').onclose=()=>document.querySelector('[data-card="'+opener+'"]')?.focus({preventScroll:true});
function locations(){
  return new Map([...document.querySelectorAll('[data-card]')].map(n=>[n.dataset.card,{rect:n.getBoundingClientRect(),node:n}]));
}
function animateDiff(previous,old){
  if(!previous||previous.id!==state.id||previous.version===state.version||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const current=locations();
  function ghost(source,rect,frames){
    const n=source.cloneNode(true);n.removeAttribute('data-card');n.removeAttribute('id');n.inert=true;n.classList.add('ghost');
    Object.assign(n.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px'});
    document.body.append(n);
    n.animate(frames,{duration:440,easing:'ease-out'}).finished.finally(()=>n.remove());
  }
  for(const [id,{node,rect}] of current){
    const from=old.get(id);
    if(from && Math.abs(from.rect.y-rect.y)<8){
      if(node.querySelector('.strength').textContent!==from.node.querySelector('.strength').textContent)flash(node,'#ffe7a5');
      continue;
    }
    const spy=node.title.includes('Spy');
    const revived=Object.values(previous.players).some(p=>p.discard.some(c=>c.id===id));
    const drawn=!from && node.parentNode.id==='hand';
    const offset=spy?(node.closest('.side')?.querySelector('h3').textContent==='Ian'?-1:1)*$('board').offsetHeight*.5:revived?65:32;
    ghost(node,rect,[{transform:'translate('+ (from?from.rect.x-rect.x:drawn?60:0)+'px,'+(from?from.rect.y-rect.y:offset)+'px) scale(.75) rotate('+(drawn?12:0)+'deg)',opacity:.25},{transform:'none',opacity:1}]);
  }
  for(const [id,{node,rect}] of old)if(!current.has(id))ghost(node,rect,[{opacity:.85},{opacity:0,transform:'translateY(18px) scale(.65)'}]);
  function flash(n,color){
    if(!n)return;
    const pane=el('div');
    ghost(pane,n.getBoundingClientRect(),[{boxShadow:'inset 0 0 28px '+color},{boxShadow:'inset 0 0 0 transparent'}]);
  }
  for(const id of ['you','claire']){
    const rail=document.querySelector('[data-leader="'+id+'"]');
    if(state.players[id].leader.exhausted!==previous.players[id].leader.exhausted)flash(rail,'#ffe09c');
    if(previous.phase==='play' && state.phase==='roundEnd' && state.roundResult?.bonus?.side===id && state.roundResult.bonus.count)
      flash(rail.closest('.boardhead').querySelector('.handStat'),'#a3e6df');
    if(id==='claire' && state.players.claire.deckCount<previous.players.claire.deckCount){
      flash(document.querySelector('.side .back'),'#ead198');
    }
    if(previous.players[id].scores.total!==state.players[id].scores.total)flash(document.querySelector('[data-score="'+id+'"]'),'#f6c460');
    for(const r of rows){
      const n=document.querySelector('[data-row="'+id+'-'+r+'"]');
      if(state.weather.includes(r)!==previous.weather.includes(r))flash(n,'#a9def1');
      if(state.players[id].horns.includes(r)!==previous.players[id].horns.includes(r))flash(n,'#e3a940');
    }
  }
  if(state.history.at(-1)?.includes('Play Scorch') && (state.turn!==previous.turn || state.players.you.handCount!==previous.players.you.handCount || state.players.claire.handCount!==previous.players.claire.handCount))flash($('board'),'#f76b22');
  if(previous.round!==state.round||previous.phase==='play'&&state.roundResult)flash($('round'),'#f8d292');
}
async function request(path,data){
  pending=path;render();
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const value=await response.json();
  if(!response.ok){if(value.state)state=value.state;throw Error(value.error||'Request failed');}
  const previous=state,old=locations();
  state=value;sessionStorage.setItem('claireMatch',state.id);
  render();animateDiff(previous,old);
  if(state.phase==='finished'&&previous?.phase!=='finished')conclusion();
}
async function run(path,extra={},auto=true){
  if(busy)return;
  busy=true;error='';
  try{
    await request(path,{id:state?.id,version:state?.version,...extra});
    if(path!=='/api/chat')selected=null;
    if(path==='/api/concede' && state.apiConfigured)await request('/api/concession-reply',{id:state.id,version:state.version});
    if(extra.chat&&$('chat').value===extra.chat)$('chat').value='';
    if(['/api/mulligan','/api/new'].includes(path))redraw.clear();
    if(auto&&state.apiConfigured&&path!=='/api/chat'){
      while(state.phase==='mulligan'&&state.players.you.mulliganDone||state.phase==='play'&&state.turn==='claire'){
        await request('/api/claire',{id:state.id,version:state.version});
      }
    }
  }catch(e){error=e.message;}finally{busy=false;pending='';render();}
}
function play(move){run('/api/play',{move,chat:$('chat').value});}
async function download(){
  try{
    const response=await fetch('/api/transcript',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:state.id,version:state.version})});
    const data=await response.json();if(!response.ok)throw Error(data.error);
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='claire-'+(data.complete?'complete':'in-progress')+'-'+data.exportedAt.replace(/[:.]/g,'-')+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }catch(e){error=e.message;$('ending').close();render();}
}
$('export').onclick=download;$('finalExport').onclick=download;
$('new').onclick=()=>$('setup').showModal();
$('start').onclick=()=>{$('setup').close();run('/api/new',{mode:$('drawMode').value,factions:{you:$('yourFaction').value,claire:$('theirFaction').value},leaders:{you:document.querySelector('[name=commander]:checked').value,claire:$('opponentLeader').value}});};
$('concede').onclick=()=>{if(confirm('Concede this match to Claire? This ends the entire match.'))run('/api/concede');};
$('chatForm').onsubmit=e=>{e.preventDefault();if($('chat').value.trim())run('/api/chat',{chat:$('chat').value},false);};
selectTab('conversation');
async function initialize(){
  const catalog=await (await fetch('/api/catalog')).json();
  for(const field of ['yourFaction','theirFaction']){
    for(const [key,faction] of Object.entries(catalog.factions))$(field).add(new Option(faction.name,key));
    $(field).value='northern';
  }
  $('theirFaction').add(new Option('Random faction','random'));
  function yours(){
    const faction=catalog.factions[$('yourFaction').value];
    $('factionRule').textContent=faction.passive+' — '+faction.description;
    $('leaderChoices').replaceChildren();
    for(const id of faction.leaders){
      const leader=catalog.leaders[id],label=el('label',null,'leaderChoice');
      const radio=el('input');radio.type='radio';radio.name='commander';radio.value=id;radio.checked=id===faction.leaders[0];
      label.append(radio,leaderPortrait(leader),el('strong',leader.name),el('b',leader.ability),el('span',leader.description));
      $('leaderChoices').append(label);
    }
  }
  function theirs(){
    const faction=catalog.factions[$('theirFaction').value];
    $('opponentLeader').replaceChildren(new Option('Random leader','random'));
    for(const id of faction?.leaders??[])$('opponentLeader').add(new Option(catalog.leaders[id].name,id));
    $('theirRule').textContent=faction?faction.passive+' — '+faction.description:'Claire’s faction and leader will be drawn at match start.';
  }
  $('yourFaction').onchange=yours;$('theirFaction').onchange=theirs;
  $('opponentLeader').onchange=()=>{const faction=catalog.factions[$('theirFaction').value];$('theirRule').textContent=[faction?.description,catalog.leaders[$('opponentLeader').value]?.description].filter(Boolean).join(' ');};
  yours();theirs();
  const saved=sessionStorage.getItem('claireMatch');
  if(saved)await run('/api/state',{id:saved});
  if(!state)$('setup').showModal();
}
initialize().catch(()=>{$('error').textContent='Could not load the leader roster. Reload to retry.';});
