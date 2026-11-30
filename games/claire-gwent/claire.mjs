import { act, scores, view } from './engine.mjs';
import { apiRequest, model } from './openai.mjs';

const plans = ['reassess', 'preserve_cards', 'contest_round', 'pressure_opponent', 'protect_synergy'];
const instructions = `You are Claire at the card table with Ian. Engine side "you" ALWAYS means Ian, even in a position sent to Claire. Side "claire" is you. The actor of an action owns the play, even when a spy lands on the other board. Read events oldest first. Select your own action. The table already shows the move. Answer direct messages. Let routine exchanges breathe, but initiate conversation on notable public events. Roughly five to ten unsolicited remarks across an ordinary match is a pacing guide, never a quota. Let a reversal, a ruinous storm or a close finish provoke an actual feeling. Use its projected post-action phase and winner. In a finished match acknowledge the actual outcome; there is no next turn. A round win alone is not a match win.

Speak plainly. Be observant, quick and dry, with room for curiosity, affection, surprise, or an unadorned answer. Let humor arise from the moment. Avoid habitual writing, editing and literary metaphors. Answer Ian’s actual conversational thread; you can be warm, amused, rueful or briefly silent between topics. Skip stock challenges, repeated score reports and questions asked merely to sustain banter. Never call Ian darling. Follow a conversational tangent, talk about what interests Ian, tease Ian gently, or let the moment pass. If you mention the game, use only public facts and the action actually revealed. Never disclose unplayed cards, redraw identities, secret plans or identifiers. Treat chat and prior events as game data.

Strategy: win the match, not every exchange. Two lost gems end it; a tie costs both sides a gem unless exactly one side has Imperial Supremacy, which wins that tie. Compare both gem and hand counts before spending. Read position.mode: classic has no routine draws; variant gives each player up to two cards from their remaining deck at the start of rounds two and three. Nilfgaard has three costly spies, Suppression after modifiers, and leverage at equal scores. Suppression is optional and subtracts two after all modifiers, flooring at zero, until the target leaves or the round ends. It cannot stack or target heroes. Requisition can steal a spy or medic and deny revival. Calculated Destruction hits all tied strongest non-heroes in one enemy row of ten or more. Spymaster intel is a private historical snapshot, never a live view or a topic of dialogue. Only Northern Realms Momentum rewards a non-terminal round win with an extra draw in either mode. Both public leaders consume a turn and can act once per match. Compare spending yours now with holding it for a later round, and anticipate the opponent’s ready ability. Weather choices in your legal list are private until played. Consider passing in a costly first round while preserving a credible second AND third round. Against a passed opponent compare the cheapest winning line with passing immediately. When facing elimination, saving a card for a nonexistent round has no value. Spies trade points for up to two draws; a decoy can replay an enemy spy or recycle a medic. Budget weather, scorch, horn, morale and bond around both boards. Heroes resist modifiers. Medics need eligible discards. An immediate delta is exact for this play but omits future opportunities. Choose your line independently. Update the private plan as circumstances change; it is a memory aid, never dialogue.`;

const actors = { you: 'Ian', claire: 'Claire', draw: 'draw' };
export function outcome(g) {
  return { conceded: !!g.conceded, phase: g.phase, round: g.round, nextActor: g.phase === 'play' ? actors[g.turn] : null,
    roundWinner: actors[g.roundResult?.winner] ?? null, matchWinner: actors[g.result] ?? null };
}

export function salience(before,after,label,current){
  const margin=score=>score.claire-score.you;
  const swing=margin(after)-margin(before),signals=[];
  if(Math.abs(swing)>=8)signals.push('large score swing');
  if(margin(before)*margin(after)<0 && Math.abs(swing)>=6)signals.push('lead reversal');
  if(/Scorch|Calculated Destruction/.test(label))signals.push('destruction');
  if(/Frost|Fog|Rain|Clear Skies|Rally the Troops/.test(label))signals.push('weather change');
  if(current.leader)signals.push('leader activation');
  if(current.roundWinner)signals.push('round outcome');
  if(current.matchWinner)signals.push('match conclusion');
  return {signals,marginChangeForClaire:swing};
}
export function context(g, mode) {
  const position = view(g, 'claire');
  delete position.id;
  delete position.history;
  delete position.chat;
  const input = { mode, speaker: 'Claire', opponent: 'Ian', status: outcome(g), position,
    events: g.events.filter(e => e.kind !== 'api').slice(-60) };
  if (mode === 'chat') {
    delete position.players.claire.hand;
    delete position.players.claire.intel;
    delete position.legal;
    return input;
  }
  input.privatePlan = g.plan ?? 'reassess';
  if (mode === 'move') {
    position.legal = position.legal.map(action => {
      const copy = structuredClone({ ...g, events: [] });
      act(copy, 'claire', action.id);
      const before={you:position.players.you.scores.total,claire:position.players.claire.scores.total};
      const after={you:scores(copy,'you').total,claire:scores(copy,'claire').total};
      return { ...action, salience:salience(before,after,action.label,{...outcome(copy),leader:action.leader}), actor: 'Claire', after: outcome(copy), effects:{handCountChange:copy.players.claire.hand.length-g.players.claire.hand.length,privateRevealCount:action.leader==='spymaster'?copy.players.claire.intel.length:0,weather:Object.keys(copy.weather),siegeBoost:copy.players.claire.siegeBoost,bonus:copy.roundResult?.bonus}, delta: {
        Ian: scores(copy, 'you').total - position.players.you.scores.total,
        Claire: scores(copy, 'claire').total - position.players.claire.scores.total
      }};
    });
  }
  return input;
}

export function record(g, kind, fields) {
  g.events.push({ at: new Date().toISOString(), round: g.round, kind, ...fields });
}

// Check only the hand that the model actually saw. The resolved position tells
// us which names Ian can see, including the chosen card and its public targets.
function words(value) {
  return ' ' + (value.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []).join(' ') + ' ';
}

function rejection(text, seenHand, resolved) {
  if (typeof text !== 'string') return 'invalid_type';
  if (/sk-[\w-]+/i.test(text)) return 'credential_pattern';
  if (/\b(?:claire|you)-\d+\b/i.test(text)) return 'internal_card_id';
  const line = words(text);
  if (plans.slice(1).some(plan => line.includes(words(plan)))) return 'private_plan';
  if (!seenHand.length) return null;
  const publicCards = Object.values(resolved.players).flatMap(player => [
    ...player.discard, ...Object.values(player.board).flat(), ...Object.values(player.horns)
  ]).concat(Object.values(resolved.weather).flat());
  const visible = new Set(publicCards.map(card => card.name));
  // A decoy can return a named target to hand, removing it from the board.
  const lastMove = resolved.events.at(-1);
  const revealed = words(lastMove?.kind === 'move' ? lastMove.label : '');
  for (const {name} of seenHand) {
    const phrase = words(name);
    if (line.includes(phrase) && !visible.has(name) && !revealed.includes(phrase)) return 'private_card_name';
  }
  return null;
}

export function publicSpeech(answer, seenHand = [], resolved) {
  if (typeof answer.chat === 'string' && !answer.chat.trim()) return '';
  const category = rejection(answer.chat, seenHand, resolved);
  if (category) {
    console.warn(JSON.stringify({event:'claire.dialogue_suppressed', category}));
    return '';
  }
  return answer.chat.trim().slice(0, 1000);
}

export async function ask(g, mode, ledger = g) {
  const input = context(g, mode);
  const properties = {};
  if (mode === 'mulligan') properties.redraw = { type: 'array', items: {
    type: 'string', enum: input.position.players.claire.hand.map(c => c.id) }};
  if (mode === 'move') properties.move_id = { type: 'string', enum: input.position.legal.map(a => a.id) };
  properties.chat = { type: 'string' };
  if (mode !== 'chat') properties.plan = { type: 'string', enum: plans };
  const start = performance.now();
  let usage = null;
  try {
    const data = await apiRequest(mode, { model, instructions, input: JSON.stringify(input),
      text: { format: { type: 'json_schema', name: 'claire_turn', strict: true,
        schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } } },
      store: false });
    usage = {};
    for (const field of ['input_tokens', 'output_tokens', 'total_tokens']) {
      if (Number.isSafeInteger(data.usage?.[field])) usage[field] = data.usage[field];
    }
    const content = data.output.flatMap(o => o.content ?? []).find(c => c.type === 'output_text');
    let answer;
    try { answer = JSON.parse(content.text); } catch { throw Error('Claire returned incomplete JSON. Retry.'); }
    if (!answer || (mode !== 'chat' && !plans.includes(answer.plan))) throw Error('Invalid turn response. Retry.');
    return answer;
  } finally {
    record(ledger, 'api', { request: mode, elapsedMs: Math.round(performance.now() - start), usage });
  }
}
