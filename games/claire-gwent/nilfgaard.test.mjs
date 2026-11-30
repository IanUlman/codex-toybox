import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,act,view,legal,nextRound,scores} from './engine.mjs';
import {context,publicSpeech} from './claire.mjs';

function table(you='spymaster',claire='general'){
  const g=createGame(Math.random,'classic',{you,claire},{you:'nilfgaard',claire:'nilfgaard'});
  g.phase='play';g.turn='you';return g;
}
function take(p,name){
  for(const zone of [p.hand,p.deck]){
    const i=zone.findIndex(c=>c.name===name);
    if(i>=0)return zone.splice(i,1)[0];
  }
  throw Error('Missing fixture '+name);
}
test('every matchup, draw variant and compatible leader conserves cards to match completion',()=>{
  for(const you of ['northern','nilfgaard'])for(const claire of ['northern','nilfgaard'])
  for(const mode of ['classic','variant'])for(const leader of (you==='northern'?['marshal','siegemaster','magister']:['general','chancellor','spymaster'])){
    const g=createGame(Math.random,mode,{you:leader},{you,claire});
    g.phase='play';act(g,g.turn,'pass');act(g,g.turn,'pass');
    const winner=you===claire?'draw':you==='nilfgaard'?'you':'claire';
    assert.equal(g.roundResult.winner,winner);assert.equal(g.roundResult.bonus,undefined);
    nextRound(g);assert.equal(g.players.you.hand.length,mode==='classic'?10:12);
    act(g,g.turn,'pass');act(g,g.turn,'pass');assert.equal(g.result,winner);
    for(const p of Object.values(g.players))assert.equal(p.deck.length+p.hand.length,29);
  }
});
test('Suppression is optional, applies last, excludes heroes and expires on retrieval',()=>{
  const g=table(),p=g.players.you,q=g.players.claire;
  const unit=take(p,'Interrogator'),second=take(p,'Intelligence Officer'),victim=take(q,'Black Guard'),hero=take(q,'Imperial Champion'),decoy=take(q,'Decoy');
  p.hand.push(unit,second);q.hand.push(decoy);q.board.melee.push(victim,hero);q.horns.melee=true;
  const actions=legal(g,'you').filter(a=>a.card===unit.id);
  assert.deepEqual(actions.map(a=>a.target),[null,victim.id]);act(g,'you',actions[1].id);
  assert.equal(scores(g,'claire').melee,21);
  g.weather.melee=[{}];assert.equal(scores(g,'claire').melee,9);
  g.turn='you';assert.equal(legal(g,'you').filter(a=>a.card===second.id).length,1);
  g.turn='claire';act(g,'claire',decoy.id+':'+victim.id);assert.deepEqual(g.suppressed,[]);
});
test('Chancellor retains card identity across factions and recovered spy changes sides normally',()=>{
  const g=createGame(Math.random,'classic',{you:'chancellor',claire:'marshal'},{you:'nilfgaard',claire:'northern'});
  g.phase='play';g.turn='you';const p=g.players.you,q=g.players.claire;
  const spy=take(q,'Envoy'),hero=take(q,'Royal Champion');q.discard.push(spy,hero);
  assert.throws(()=>act(g,'you','leader:'+hero.id));act(g,'you','leader:'+spy.id);
  assert.equal(p.hand.at(-1),spy);assert.deepEqual(q.discard,[hero]);act(g,'claire','pass');act(g,'you',spy.id);
  assert.equal(q.board.melee[0],spy);
});
test('Black General uses effective row score and destroys all tied non-hero maxima in that row',()=>{
  const g=table('general'),q=g.players.claire;
  q.board.ranged.push(take(q,'Court Sorceress'));assert.throws(()=>act(g,'you','leader:ranged'));
  const a=take(q,'Auxiliary Archer'),b=take(q,'Standard Bearer');
  q.board.ranged.push(a,b);g.suppressed.push(a.id); // 3 vs 4
  act(g,'you','leader:ranged');assert.deepEqual(q.discard,[b]);
  const h=table('general'),r=h.players.claire;
  r.board.melee.push(take(r,'Imperial Legionary'),take(r,'Imperial Legionary'),take(r,'Imperial Champion'));
  act(h,'you','leader:melee');assert.equal(r.discard.length,2);assert.equal(r.board.melee[0].ability,'hero');
});
test('Spymaster knowledge is a private frozen observation and projections never preview identities',()=>{
  const g=table('general','spymaster');g.turn='claire';
  assert.deepEqual(context(g,'move').position.players.claire.intel,[]);
  assert.equal(g.players.claire.exhausted,false);
  const n=g.players.claire.hand.length;act(g,'claire','leader');
  const known=structuredClone(g.players.claire.intel);
  assert.equal(known.length,3);assert.equal(g.players.claire.hand.length,n+1);
  const publicView=view(g,'you');assert.equal(publicView.players.claire.intel,undefined);
  assert.equal(context(g,'chat').position.players.claire.intel,undefined);
  g.players.you.hand.splice(0,10,...g.players.you.deck.splice(0,2));
  assert.deepEqual(context(g,'move').position.players.claire.intel,known);
  assert.equal(publicSpeech({chat:known[0].name},known,g),'');
  assert.equal(g.history.at(-1),'claire: Privileged Information');
});
test('Requisitioned suppressor can be revived and optionally retargeted by a Northern medic',()=>{
  const g=createGame(Math.random,'classic',{}, {you:'northern',claire:'nilfgaard'});
  g.phase='play';g.turn='you';const p=g.players.you,q=g.players.claire;
  const t=take(q,'Interrogator'),enemy=take(q,'Black Guard'),medic=take(p,'Field Surgeon');
  p.discard.push(t);q.board.melee.push(enemy);p.hand.push(medic);
  assert.ok(legal(g,'you').some(a=>a.target===t.id));
  act(g,'you',medic.id+':'+t.id+'~'+enemy.id);
  assert.equal(scores(g,'claire').melee,5);assert.equal(p.board.melee[0].id,t.id);
  act(g,'claire','pass');act(g,'you','pass');nextRound(g);assert.deepEqual(g.suppressed,[]);
});
