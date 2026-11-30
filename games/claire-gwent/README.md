# Gwent Against Claire — prototype 0.1

A local browser card game inspired by the original Witcher III minigame. Uses original placeholder unit names and no copied artwork. The rules engine is authoritative; a real OpenAI API model chooses Claire's actions and writes her chat. No scripted AI is used in actual play.

## Run on Windows

1. Install [Node.js LTS for Windows](https://nodejs.org/en/download) version 22 or newer.
2. Open **Windows PowerShell** and paste the following two lines. They download the installer from the development branch and run it for your Windows account.

```powershell
Invoke-WebRequest 'https://raw.githubusercontent.com/IanUlman/codex-toybox/claire-gwent-prototype/games/claire-gwent/Setup.ps1' -UseBasicParsing -OutFile "$env:TEMP\ClaireGwentSetup.ps1" -ErrorAction Stop
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\ClaireGwentSetup.ps1"
```

3. Double-click **Gwent Against Claire** on your desktop. Enter your API key at the masked prompt and answer **Y** to remember it or press Enter to use it just this time. The launcher opens your default browser after the loopback server responds. Keep its terminal open while playing. Opening the shortcut again reuses the running server on the configured port. Refresh the original browser tab to resume that tab's match.
4. Open **Gwent Against Claire Tools** for diagnostics, updating, rollback, or replacing/forgetting the saved key. Restart the server after changing its key. An existing process environment variable `OPENAI_API_KEY` takes precedence over a saved key. Forgetting removes the DPAPI file; manage any independently configured environment variable separately.

The installer places versioned game files under `%LOCALAPPDATA%\Programs\ClaireGwent`. **Tools → U** checks the branch commit before fetching game files, verifies each against its Git blob hash, runs the game tests in staging, then switches the active version. Interrupted downloads and failed tests leave the active version selected. **Tools → B** selects the previous release. An open match continues using its running server until you close it. Export its transcript before restarting.

User data belongs under `%LOCALAPPDATA%\ClaireGwentData`. Remembered keys use Windows current-user DPAPI there. Keep settings in your usual user environment and exported transcripts in Downloads or another personal folder. The installer only manages application files and shortcuts. The data directory is available for future persistent memory. Match state currently lives in RAM.

**Windows verification:** On a Windows desktop, verify the first-run prompt, remembered-key retrieval after restart, replace/forget, both desktop shortcuts, automatic browser opening, and two simultaneous launches. Test an update and rollback with an exported transcript retained. Native DPAPI, Explorer and shortcut behavior require Windows.

Set `OPENAI_MODEL` to override the default `gpt-6.2-sol` if desired. The default requests medium reasoning. Set `OPENAI_REASONING_EFFORT` to `low`, `medium`, `high` or `omit`. GPT-5/6 and o1/o3/o4 model families receive the effort setting; other models omit it. Use `omit` for a variant that rejects reasoning settings. Model availability depends on your API project. Generation allows 8,192 output tokens including reasoning. The OpenAI API account and its usage billing are separate from ChatGPT subscription access. Create/manage keys at https://platform.openai.com/api-keys. Keep the key private; use a dedicated project key and appropriate usage limits. Do not commit keys or place them in frontend code. The local server binds only to loopback. The match data and chat are sent to the API for Claire's decision; the API request uses `store:false`. ChatGPT account memory and prior conversation history are not automatically available to this API opponent. The supplied persona is a starting approximation of Claire.

## Play

Tap or left-click up to two opening cards to mark or unmark them, then confirm. During play, select a card and choose **Play card** or **Choose target**. On desktop you can also drag a unit to its row (spies go to Claire’s side), or a horn to an eligible friendly row. A medic with eligible revives opens the target picker. Right-click, long-press, or focus a card and press **I** for details.

**New match** offers Classic (no extra round draws) or the default Claire Variant (both players draw up to two remaining cards at the start of rounds two and three). **Pass round** ends your participation in this round. **Concede match** asks for confirmation and awards Claire the match. You can still chat and export its transcript afterward.

Optional chat text typed before a move is attached to that move; use Send to chat without taking a turn. Claire replies and plays automatically when it is her turn, including multiple turns after you pass. An interrupted API request can be retried with Continue Claire's turn; the engine does not substitute a scripted move. Two lost rounds end the match; an unresolved tie costs both players a gem. Imperial Supremacy awards a tied round to Nilfgaard against Northern Realms. The winner leads the next round; on ties the previous starter switches. Each player independently selects Northern Realms or Nilfgaard and receives that faction’s shuffled 29-card deck. Claire’s faction and leader can be randomized. Northern Realms Momentum draws one card immediately after a non-terminal round win, subject to deck availability. It applies in Classic and stacks with the two routine Claire Variant draws. Choose your leader and select or randomize Claire’s before starting. Inspect either leader from the player rail. An available activation spends your turn and exhausts the leader for the match. The Lord Marshal clears weather, the Siegemaster grants the siege row a round-long Horn multiplier, and the Court Magister plays a chosen weather card from the remaining deck. A medic cannot revive another medic in this version. The match is held in server memory; starting a new match or restarting the server can lose access to the old session. Reloading the same tab resumes the match while the server is running. Idle matches expire after 24 hours. Each browser tab/device has its own match by default.

## Architecture

- `engine.mjs`: rules, legal action identifiers, state transition and perspective-filtered snapshots.
- `server.mjs`: local HTTP server, match state, structured Responses API calls, validation, persona, chat.
- `public/index.html`: single-page UI; no API secret sent to the browser.
- `engine.test.mjs`: automated rules and invariants tests. Run `node --test engine.test.mjs`.

## Private remote play from desktop or phone

Run Node on an existing, always-on computer. Keep the Node listener on loopback. A private HTTPS reverse proxy such as Tailscale Serve can reach it from your signed-in devices. GitHub Pages can serve static files only.

1. Install Tailscale on the host and playing devices and sign into your tailnet. Restrict access to the host’s HTTPS port to your own identity/devices in the tailnet access policy. Anyone allowed through this proxy can start matches and incur model usage.
2. Enable HTTPS certificates for your tailnet. Run `tailscale serve --bg http://127.0.0.1:8787` on the host. Use the private hostname printed by Serve. Keep Funnel and public port forwarding disabled.
3. Set `PUBLIC_HOST` to that hostname alone (for example `$env:PUBLIC_HOST = 'games.example-tailnet.ts.net'` in PowerShell). Set `OPENAI_API_KEY` in the server process environment using a project key with Responses API access. Set `OPENAI_MODEL` if your project uses another Responses-compatible model with strict JSON Schema support. Restart Node after changing these settings. For unattended operation configure your service manager to restart Node and inject the key from protected host storage.
4. With Tailscale connected, open the HTTPS URL on either device. Confirm redraw, wait for Claire’s greeting, send a standalone chat and play through a round. To remove the private proxy on a dedicated host, run `tailscale serve reset`.

Claire’s private decision call receives her own hand and legal choices. The same call chooses an action, writes public dialogue and updates a server-only strategy tag. Standalone chat uses a public position. Use **Download transcript so far** for a partial record or **Download complete transcript** on the match-result screen. Each timestamped JSON download contains the public event ledger, round scores, conversation, available API usage, and a completion flag. The backend caps calls at 30 per minute across the instance. Configure project billing alerts and check usage in the OpenAI dashboard. The server holds up to 128 matches in memory and returns the latest 30 chat messages. The opaque match ID grants access within the private service. A public multiplayer deployment would require user authentication, per-user match ownership and quotas, and durable storage if matches should survive restarts.

## Verify

From the repository root run `node --test` and `python3 scripts/check.py`. A missing key still permits inspecting the board and selecting a redraw. Completing a real match requires a working model credential. An API failure leaves the pending Claire turn available for retry.

## Diagnose a stalled API call on Windows

Open **Gwent Against Claire Tools** and enter **D**, or double-click **Diagnose.cmd** in the same folder as **Play.cmd**. If you set `OPENAI_MODEL` or your key in a particular PowerShell window, run `.\Diagnose.cmd` from that window so both launchers inherit the same settings. The diagnostic reuses the masked key prompt. It first requests the model list, then makes one small billable Responses API generation with the configured model. A restricted key may allow generation while denying model listing.

Both launchers print JSON diagnostic lines. Match the start, headers and completion/failure by `clientId`. The client ID is sent to OpenAI and can be used for support even when the server receives no request ID. The game labels unified opening and move requests separately from standalone chat.

| Observation | Interpretation and next check |
| --- | --- |
| No HTTP status, with ENOTFOUND / EAI_AGAIN, a certificate code, or UND_ERR_CONNECT_TIMEOUT | Node encountered a DNS, TLS, or connection problem respectively. Check VPN, firewall, DNS and HTTPS proxy settings for Node on this PC. |
| HTTP 401 | Check the project key used in this launcher. |
| Billing/quota, or rate limit | Check the API project’s available credits and limits. A rate-limit response can be retried after waiting. |
| Model access / unknown model, or HTTP 403 | Verify the configured model ID, project access and endpoint permissions. |
| Malformed or unsupported request | Inspect the API code and parameter. If minimal generation passes, compare the failing game request type and its structured-output schema. |
| Deadline exceeded | Connectivity has a 60-second deadline and generation has a 180-second deadline. “Awaiting headers” means no HTTP status arrived before expiry. It cannot isolate network delay from upstream queueing or generation. “Reading body” means headers arrived before the response stalled. Compare the two probe results and elapsed times. |
| Both probes pass but a game call times out | Connectivity and a short generation worked at probe time. Reproduce once in Play.cmd and identify which game request stalled. The game sends a larger position and requests strict structured output. |

For troubleshooting, share the diagnostic lines with the request IDs. They omit the Authorization header, prompt, cards, chat, generated text and raw provider errors.


### Nilfgaard

Suppression may remove two points from an enemy non-hero after weather, bond, morale and Horn resolve. It floors at zero, cannot stack, and ends when the target leaves the board or the round ends. Reviving a suppressor offers a fresh optional target. Requisition moves an opposing discarded unit into your hand with its original abilities. Privileged Information provides a private snapshot available in your leader inspection and draws one card when possible. Calculated Destruction removes the strongest eligible non-hero units tied in one enemy row scoring ten or more.
