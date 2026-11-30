import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

test('failed model calls preserve the pending chat and turn for retry', async t => {
  const server = spawn(process.execPath, [fileURLToPath(new URL('server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: '0', OPENAI_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(() => server.kill());
  const [banner] = await once(server.stdout, 'data');
  const base = banner.toString().trim().split(' ').at(-1);
  const health = await fetch(base + '/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {app:'claire-gwent'});
  const post = (route, data, headers) => fetch(base + '/api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  });
  const initial = await (await post('new', {})).json();
  const session = { id: initial.id, version: initial.version };
  assert.equal(initial.players.claire.hand, undefined);
  const chat = await post('chat', { ...session, chat: 'Hello' });
  assert.equal(chat.status, 400);
  assert.deepEqual((await chat.json()).state, initial);
  const redraw = await (await post('mulligan', { ...session, ids: [] })).json();
  assert.equal((await post('claire', session)).status, 409);
  const turn = await post('claire', { ...session, version: redraw.version });
  assert.equal(turn.status, 400);
  assert.deepEqual((await turn.json()).state, redraw);
  assert.equal((await post('new', {}, { Origin: 'https://unrelated.example' })).status, 403);
});

test('a unified opening publishes one move and dialogue and exports only public fields', async t => {
  const fixture = `
    globalThis.fetch = async (_url, options) => {
      const request = JSON.parse(options.body);
      const input = JSON.parse(request.input);
      const opening = input.mode === 'mulligan';
      return Response.json({output:[{content:[{type:'output_text', text:JSON.stringify({
        ...(opening ? {redraw:[], chat:'I shall keep these.'} : {move_id:'pass', chat:'Private fixture you-12'}), plan:'protect_synergy'
      })}]}], usage:{input_tokens:100,output_tokens:20,total_tokens:120}});
    };`;
  const server = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(fixture),
    fileURLToPath(new URL('server.mjs', import.meta.url))], {
    env:{...process.env, PORT:'0', OPENAI_API_KEY:'test-credential'}, stdio:['ignore','pipe','pipe']
  });
  t.after(() => server.kill());
  let diagnostics = '';
  server.stderr.on('data', bytes => diagnostics += bytes);
  const [banner] = await once(server.stdout,'data');
  const base = banner.toString().trim().split(' ').at(-1);
  const post = async (route, body) => {
    const response = await fetch(base + '/api/' + route, {method:'POST',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
    assert.equal(response.status,200);
    return response.json();
  };
  const initial = await post('new',{});
  const human = await post('mulligan',{id:initial.id,version:0,ids:[]});
  const state = await post('claire',{id:initial.id,version:human.version});
  assert.equal(state.players.claire.hand,undefined);
  assert.equal(state.chat.at(-1).text,'I shall keep these.');
  const transcript = await post('transcript',{id:initial.id});
  assert.deepEqual(transcript.events.map(e => e.kind),['start','redraw','api','redraw','dialogue']);
  const usage = transcript.events[2];
  assert.equal(usage.usage.total_tokens,120);
  assert.ok(usage.elapsedMs >= 0);
  assert.equal(transcript.events[3].actor,'Claire');
  for (const publicText of [JSON.stringify(transcript), diagnostics]) {
    assert.ok(!publicText.includes(initial.id));
    assert.doesNotMatch(publicText,/protect_synergy|test-credential|"(?:deck|hand|redraw)"\s*:/);
  }
  assert.ok(!JSON.stringify(state).includes('protect_synergy'));
  let pending = state;
  if (state.turn === 'you') pending = await post('play',{id:initial.id,version:state.version,move:'pass'});
  const played = await post('claire',{id:initial.id,version:pending.version});
  assert.equal(played.version, pending.version + 1);
  assert.equal(played.players.claire.passed, true);
  assert.deepEqual(played.chat, pending.chat);
  const exported = await post('transcript',{id:initial.id});
  assert.equal(exported.events.filter(e=>e.kind==='move').at(-1).label, 'Pass for this round');
  assert.equal(exported.events.filter(e => e.kind === 'api').length, 2);
  assert.doesNotMatch(JSON.stringify(exported) + diagnostics, /Private fixture/);

  assert.equal(exported.complete,false);
  let final = played;
  while(final.phase !== 'finished'){
    const route = final.phase === 'roundEnd' ? 'next' : final.turn === 'you' ? 'play' : 'claire';
    final = await post(route,{id:initial.id,version:final.version,move:'pass'});
  }
  const complete = await post('transcript',{id:initial.id,version:final.version});
  assert.equal(complete.complete,true);
  assert.deepEqual(complete.rounds.map(r=>r.round),[1,2]);
  assert.equal(complete.events.at(-1).kind,'match-result');
  assert.equal(complete.events.at(-1).matchWinner,'draw');
  assert.equal(complete.events.filter(e=>e.kind==='move').length,4);

  assert.deepEqual(complete.events.find(e=>e.kind==='round-start').draws,{you:2,claire:2});
  // The fixture passes, so Ian can always take these turns in either opening order.
  let match=await post('new',{leaders:{you:'siegemaster',claire:'marshal'}});
  const step=async(route,body={})=>{match=await post(route,{id:match.id,version:match.version,...body});};
  await step('mulligan',{ids:[]});await step('claire');
  if(match.turn==='claire')await step('claire');
  await step('play',{move:'leader'});
  if(match.turn==='claire')await step('claire');
  const unit=match.players.you.hand.find(c=>c.kind==='unit' && c.ability!=='spy');
  await step('play',{move:match.legal.find(a=>a.card===unit.id).id});
  await step('play',{move:'pass'});
  const journal=(await post('transcript',{id:match.id})).events;
  assert.ok(journal.some(e=>e.kind==='move' && e.actor==='Ian' && e.label==='Overwhelming Firepower'));
  const bonus=journal.find(e=>e.kind==='faction-draw');
  assert.equal(bonus.side,'you');assert.equal(bonus.count,1);assert.equal(bonus.ability,'Momentum');
  assert.deepEqual(Object.keys(bonus).sort(),['ability','at','count','kind','round','side']);
  let imperial=await post('new',{factions:{you:'nilfgaard',claire:'nilfgaard'},leaders:{you:'spymaster',claire:'general'}});
  const imperialStep=async(route,body={})=>{imperial=await post(route,{id:imperial.id,version:imperial.version,...body});};
  await imperialStep('mulligan',{ids:[]});await imperialStep('claire');
  if(imperial.turn==='claire')await imperialStep('claire');
  await imperialStep('play',{move:'leader'});
  assert.equal(imperial.players.you.intel.length,3);assert.equal(imperial.players.claire.intel,undefined);
  const imperialLog=await post('transcript',{id:imperial.id});
  assert.deepEqual(imperialLog.events[0].factions,{you:'nilfgaard',claire:'nilfgaard'});
  assert.ok(imperialLog.events.find(e=>e.kind==='move' && e.label==='Privileged Information').salience.signals.includes('leader activation'));
  assert.doesNotMatch(JSON.stringify(imperialLog),/"intel"|"hand"|"deck"/);
  const classic=await post('new',{mode:'classic',leaders:{you:'siegemaster',claire:'magister'}});
  const ended=await post('concede',{id:classic.id,version:0});
  assert.equal(ended.phase,'finished');
  assert.equal(ended.result,'claire');
  assert.deepEqual(ended.legal,[]);
  const log=await post('transcript',{id:classic.id});
  assert.equal(log.mode,'classic');
  assert.deepEqual(log.events[0].leaders,{you:'siegemaster',claire:'magister'});
  assert.equal(log.events[0].faction.passive,'Momentum');
  assert.deepEqual(log.events.map(e=>e.kind),['start','concession','match-result']);
  const response=await post('concession-reply',{id:classic.id,version:ended.version});
  const conversation=await post('chat',{id:classic.id,version:response.version,chat:'Good game.'});
  assert.equal(conversation.phase,'finished');
  assert.ok(conversation.history.includes('Ian concedes the match. Claire wins.'));

});
