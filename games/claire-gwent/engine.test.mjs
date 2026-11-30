import {test} from 'node:test';import assert from 'node:assert/strict';import {createGame,mulligan,view,legal,act,nextRound,scores} from './engine.mjs';
function ready(){let g=createGame();mulligan(g,'you',[]);mulligan(g,'claire',[]);return g;}
test('hidden hand and deck, only legal actions',()=>{const g=ready();assert.equal(view(g,'you').players.claire.hand,undefined);assert.equal(view(g,'claire').players.you.hand,undefined);assert.equal(view(g,'you').players.you.deck,undefined);assert.throws(()=>act(g,g.turn,'invented'));});
test('passing and tie loss; terminal board remains accessible',()=>{const g=ready();act(g,g.turn,'pass');act(g,g.turn,'pass');assert.equal(g.phase,'roundEnd');assert.equal(g.players.you.gems,1);nextRound(g);act(g,g.turn,'pass');act(g,g.turn,'pass');assert.equal(g.phase,'finished');assert.equal(g.result,'draw');});
test('mulligan validates and preserves hand count',()=>{const g=createGame();const id=g.players.you.hand[0].id;assert.throws(()=>mulligan(g,'you',[id,id]));mulligan(g,'you',[id]);assert.equal(g.players.you.hand.length,10);assert.ok(!g.players.you.hand.some(c=>c.id===id));});
test('spy, weather, heroes, bonds, and scorch',()=>{const g=ready();g.turn='you';const p=g.players.you,q=g.players.claire;const get=(side,ability,name)=>{const a=g.players[side];const all=[...a.hand,...a.deck];const c=all.find(c=>c.ability===ability&&(!name||c.name===name));a.hand=a.hand.filter(x=>x.id!==c.id);a.deck=a.deck.filter(x=>x.id!==c.id);a.hand.push(c);return c;};const spy=get('you','spy');let count=p.hand.length;act(g,'you',spy.id);assert.equal(p.hand.length,count+1);assert.equal(q.board.melee[0].id,spy.id);const h=get('claire','hero','Royal Champion');act(g,'claire',h.id);const frost=get('you','weather','Frost');act(g,'you',frost.id);assert.equal(scores(g,'claire').melee,10);const scorch=get('claire','scorch');act(g,'claire',scorch.id);assert.equal(scores(g,'claire').melee,9);});
test('random legal action simulation completes and preserves unique cards',()=>{for(let i=0;i<150;i++){const g=ready();for(let step=0;step<150&&g.phase!=='finished';step++){if(g.phase==='roundEnd'){nextRound(g);continue;}const l=legal(g,g.turn);assert.ok(l.length);act(g,g.turn,l[Math.floor(Math.random()*l.length)].id);const cards=[];for(const p of Object.values(g.players))cards.push(...p.hand,...p.deck,...p.discard,...Object.values(p.board).flat(),...Object.values(p.horns));cards.push(...Object.values(g.weather).flat());assert.equal(cards.length,58);assert.equal(new Set(cards.map(c=>c.id)).size,58);}assert.equal(g.phase,'finished');}});

test('weather, bond, morale and horn stack in order while heroes stay immune', () => {
  const game = ready();
  const player = game.players.you;
  const cards = [...player.hand, ...player.deck];
  const archers = cards.filter(card => card.name === 'Archer');
  const banner = cards.find(card => card.name === 'Banner Bearer');
  const hero = cards.find(card => card.name === 'Huntress');
  player.board.ranged = [...archers, banner, hero];
  player.horns.ranged = true;
  game.weather.ranged = [{}];
  // Two archers at (1 × 2 + 1) × 2, one banner at 1 × 2, and an immune hero.
  assert.equal(scores(game, 'you').ranged, 22);
});

test('Classic and Claire Variant draw from each actual deck once at each round boundary', () => {
  assert.equal(createGame().mode,'variant');
  for(const mode of ['classic','variant']){
    const g=createGame(Math.random,mode);
    g.players.you.deck.splice(1);
    for(const round of [2,3]){
      g.phase='roundEnd';
      g.roundResult={winner:'you'};
      const before=Object.values(g.players).map(p=>p.hand.length);
      const drawn=nextRound(g);
      assert.equal(g.round,round);
      const counts=mode==='classic'?[0,0]:[round===2?1:0,2];
      assert.deepEqual(Object.values(g.players).map((p,i)=>p.hand.length-before[i]),counts);
      assert.deepEqual(drawn,mode==='classic'?{}:{you:counts[0],claire:counts[1]});
      assert.throws(()=>nextRound(g));
      assert.equal(view(g,'claire').mode,mode);
    }
  }
});
