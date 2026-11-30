import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, act, view } from './engine.mjs';
import { context, publicSpeech, record } from './claire.mjs';
import { generationSettings } from './openai.mjs';

function siegeGame() {
  const g = createGame(() => 0.999);
  g.phase = 'play';
  g.turn = 'claire';
  const c = g.players.claire;
  const index = c.deck.findIndex(card => card.name === 'Trebuchet');
  c.hand.push(...c.deck.splice(index, 1));
  g.plan = 'protect_synergy';
  return g;
}

test('Trebuchet projection credits Claire and preserves both hands and the real position', () => {
  const game = siegeGame();
  const before = structuredClone(game);
  const input = context(game, 'move');
  const action = input.position.legal.find(a => a.label.includes('Trebuchet'));
  assert.equal(action.actor, 'Claire');
  assert.deepEqual(action.delta, { Ian: 0, Claire: 7 });
  assert.equal(action.after.nextActor, 'Ian');
  assert.deepEqual(game, before);
  assert.equal(input.position.players.you.hand, undefined);
  assert.equal(input.position.players.claire.deck, undefined);
  assert.equal(input.privatePlan, game.plan);
  assert.throws(() => publicSpeech(game, {chat:'My Trebuchet is still in hand.'}));
  assert.equal(publicSpeech(game, {chat:'My Trebuchet has arrived.'}, action.label), 'My Trebuchet has arrived.');
});

test('final pass and subsequent public conversation identify the completed loss', () => {
  const game = siegeGame();
  game.players.claire.gems = 1;
  game.players.you.passed = true;
  game.players.you.board.melee.push(game.players.you.hand.shift());
  record(game, 'move', {actor:'Ian', label:'Pass for this round'});
  const projected = context(game, 'move').position.legal.find(a => a.id === 'pass');
  assert.equal(projected.after.matchWinner, 'Ian');
  act(game, 'claire', 'pass');
  record(game, 'move', {actor:'Claire', label:'Pass for this round'});
  const publicChat = context(game, 'chat');
  assert.deepEqual(publicChat.status, projected.after);
  assert.equal(publicChat.status.phase, 'finished');
  assert.equal(publicChat.status.nextActor, null);
  assert.deepEqual(publicChat.events.map(e => e.actor), ['Ian','Claire']);
  assert.equal(publicChat.position.players.claire.hand, undefined);
  assert.equal(publicChat.position.players.you.hand, undefined);
  assert.equal(publicChat.privatePlan, undefined);
  assert.equal(publicChat.position.id, undefined);
  assert.equal(view(game,'you').plan, undefined);
});

test('reasoning settings follow the model and allow an explicit opt-out', () => {
  assert.deepEqual(generationSettings('gpt-6.2-sol', 'medium').reasoning, {effort:'medium'});
  assert.equal(generationSettings('gpt-6.2-sol', 'omit').reasoning, undefined);
  assert.equal(generationSettings('gpt-4.1-mini', 'medium').reasoning, undefined);
});
