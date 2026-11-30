import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,mulligan,act,nextRound,scores,view,legal} from './engine.mjs';
import {context} from './claire.mjs';

function table(you='marshal',claire='marshal',mode='classic'){
  const g=createGame(()=>0.4,mode,{you,claire});
  mulligan(g,'you',[]);mulligan(g,'claire',[]);
  return g;
}
function take(p,name){
  for(const zone of [p.deck,p.hand]){
    const i=zone.findIndex(c=>c.name===name);
    if(i>=0)return zone.splice(i,1)[0];
  }
  throw Error('Fixture card missing');
}
test('Momentum precedes routine draws; empty decks, ties and match endings',()=>{
  for(const mode of ['classic','variant'])for(const n of [0,1,2,4]){
    const g=table('marshal','marshal',mode),p=g.players.you;
    p.board.melee.push(take(p,'Duelist'));p.deck.length=n;
    const names=p.deck.map(c=>c.name), before=p.hand.length;
    act(g,'you','pass');act(g,'claire','pass');
    assert.deepEqual(g.roundResult.bonus,{side:'you',ability:'Momentum',count:Math.min(n,1)});
    assert.equal(p.hand.length,before+Math.min(n,1));
    for(const name of names)assert.ok(!g.history.at(-1).includes(name));
    nextRound(g);
    assert.equal(p.hand.length,before+Math.min(n,mode==='variant'?3:1));
    act(g,g.turn,'pass');act(g,g.turn,'pass');
    assert.equal(g.phase,'finished');assert.equal(g.roundResult.bonus,undefined);
  }
  const g=table();act(g,'you','pass');act(g,'claire','pass');assert.equal(g.roundResult.bonus,undefined);
  nextRound(g);g.players.you.board.melee.push(take(g.players.you,'Duelist'));
  act(g,g.turn,'pass');act(g,g.turn,'pass');assert.equal(g.result,'you');assert.equal(g.roundResult.bonus,undefined);
});
test('Magister privately chooses weather; Marshal clears it to the owning discard',()=>{
  assert.throws(()=>table('unknown'));
  const g=table('magister','marshal'), p=g.players.you;
  for(const name of ['Frost','Fog','Rain'])p.deck.push(take(p,name));
  const moves=legal(g,'you').filter(a=>a.leader);
  assert.deepEqual(moves.map(a=>a.target),['Frost','Fog','Rain']);
  assert.equal(view(g,'claire').players.you.deck,undefined);
  assert.deepEqual(view(g,'claire').legal,[]);
  assert.throws(()=>act(g,'claire','leader'));assert.throws(()=>act(g,'you','leader:Archer'));
  const before=p.deck.length;act(g,'you','leader:Fog');
  assert.equal(p.deck.length,before-1);assert.ok(g.weather.ranged);assert.equal(g.turn,'claire');
  const choice=context(g,'move').position.legal.find(a=>a.leader);
  assert.deepEqual(choice.effects.weather,[]);
  act(g,'claire','leader');assert.deepEqual(g.weather,{});assert.equal(p.discard.at(-1).name,'Fog');
  assert.throws(()=>act(g,'you','leader:Frost'));assert.ok(view(g,'you').players.claire.leader.exhausted);
  const empty=table('magister');empty.players.you.deck=[];assert.throws(()=>act(empty,'you','leader:Frost'));
  const clear=table();assert.throws(()=>act(clear,'you','leader'));
});
test('Siege command shares Horn category, affects future units and expires at cleanup',()=>{
  const g=table('siegemaster'),p=g.players.you;
  p.board.siege.push(take(p,'Ballista'));const horn=take(p,'Command Horn');p.hand.push(horn);
  p.horns.siege=horn;assert.throws(()=>act(g,'you','leader'));delete p.horns.siege;
  act(g,'you','leader');assert.equal(scores(g,'you').siege,12);act(g,'claire','pass');
  assert.throws(()=>act(g,'you',horn.id+':siege'));
  const c=take(p,'Onager');p.hand.push(c);act(g,'you',c.id);assert.equal(scores(g,'you').siege,24);
  act(g,'you','pass');assert.throws(()=>act(g,'you','leader'));nextRound(g);
  assert.equal(p.siegeBoost,false);assert.equal(p.exhausted,true);
});
