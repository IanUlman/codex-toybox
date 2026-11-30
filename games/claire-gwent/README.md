# Gwent Against Claire — prototype 0.1

A local browser card game inspired by the original Witcher III minigame. Uses original placeholder unit names and no copied artwork. The rules engine is authoritative; a real OpenAI API model chooses Claire's actions and writes her chat. No scripted AI is used in actual play.

## Run on Windows

Install Node.js 22+ if needed. Extract this folder, open PowerShell in it, then run:

```powershell
$env:OPENAI_API_KEY = 'YOUR_API_KEY'
node server.mjs
```

Open http://127.0.0.1:8787/ in a browser. Set `OPENAI_MODEL` to override the default `gpt-6.2-sol` if desired. The OpenAI API account and its usage billing are separate from ChatGPT subscription access. Create/manage keys at https://platform.openai.com/api-keys. Keep the key private; use a dedicated project key and appropriate usage limits. Do not commit keys or place them in frontend code. The local server binds only to loopback. The match data and chat are sent to the API for Claire's decision; the API request uses `store:false`. ChatGPT account memory and prior conversation history are not automatically available to this API opponent. The supplied persona is a starting approximation of Claire.

## Play

Select up to two cards to redraw and confirm. Claire chooses her redraw and the game begins. Select a card and choose its legal action, or pass. Optional chat text typed before a move is attached to that move; use Send to chat without taking a turn. Claire replies and plays automatically when it is her turn, including multiple turns after you pass. An interrupted API request can be retried with Continue Claire's turn; the engine does not substitute a scripted move. Two lost rounds end the match; a drawn round costs both players a gem. The winner leads the next round; on ties the previous starter switches. Each player has the same 29-card deck composition, independently shuffled. Card art, faction powers, leaders, deck construction and chain-medics are deferred. A medic cannot revive another medic in this version. The match is held in server memory; starting a new match or restarting the server can lose access to the old session. The current UI is a responsive single-page prototype, not a deployed or phone-tested application.

## Architecture

- `engine.mjs`: rules, legal action identifiers, state transition and perspective-filtered snapshots.
- `server.mjs`: local HTTP server, match state, structured Responses API calls, validation, persona, chat.
- `public/index.html`: single-page UI; no API secret sent to the browser.
- `engine.test.mjs`: automated rules and invariants tests. Run `node --test engine.test.mjs`.

## Codex integration next steps

Use a new branch in `IanUlman/codex-toybox`. Add this game in `games/claire-gwent/` without changing the existing tactics game. Separate the static frontend from the server for eventual mobile deployment. GitHub Pages cannot run the Node backend; a hosted backend would need authentication, rate limits, encrypted transport, and persistent session state. Do not deploy or spend money without explicit approval. Verify browser interaction, live API compatibility, invalid-response handling, scoring edge cases, and statistical first-player/deck balance before a release. Add reconnect support and full match log/export, including terminal states. Consider a custom ChatGPT MCP app adapter if account permissions eventually allow model-initiated write actions; the rules engine is transport-independent.
