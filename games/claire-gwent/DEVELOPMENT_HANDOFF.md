# Gwent Against Claire · Development handoff

**Starting point, 1 December 2026.** Ian plays a local browser card game inspired by The Witcher III’s Gwent against Claire, an OpenAI-controlled opponent who can also hold a conversation. Both factions, six leaders, the Windows installation flow and the finished Nilfgaard artwork are integrated. The last production baseline is commit `67231307145f9f782ac98050cce044e5ee877e4c`.

## Start a new session here

The development remote is **IanUlman/codex-toybox**, branch **claire-gwent-prototype**. The application is **games/claire-gwent/**, and its art archive is **art-studies/claire-gwent/**. The same repository also contains **games/claire-tactics/**, a separate tactical RPG with a different turn-exchange design. Keep Gwent work scoped to its own paths and development branch. A dedicated Codex project is an organizational change; the Windows updater still follows this GitHub repository, branch and game directory.

From a checkout, verify the remote and fetch the Gwent ref explicitly. Some workspaces have a main-only fetch refspec.

```sh
git remote -v
git fetch origin refs/heads/claire-gwent-prototype:refs/remotes/origin/claire-gwent-prototype
git switch claire-gwent-prototype
git status -sb
git log -1 --oneline
node --test
python3 scripts/check.py
```

Use Node.js 22 or newer. From this file’s directory, run `node server.mjs` and open the loopback URL printed in the terminal (default port 8787). A funded API project and a server-side key are required for a live opponent. Tests can run offline with fixtures. The last production pass reported 23 passing tests. Compare test counts with the current checkout as development proceeds. [Repository instructions](../../AGENTS.md) · [Installation, credentials, play and hosting](README.md)

## Architecture and ownership

| Component | Responsibility |
|---|---|
| [engine.mjs](engine.mjs) | Owns shuffled card instances, legal actions, targets, turn and phase transitions, strength calculation, gem loss and results. Its side-specific view defines the information boundary. |
| [factions.mjs](factions.mjs), [imperial.mjs](imperial.mjs) | Public faction and leader definitions, leader selection, imperial roster, copies and artwork mapping. Northern cards are defined in the engine. Use these files for exact counts and strengths. |
| [server.mjs](server.mjs) | Serves allowlisted static assets and same-origin JSON endpoints. Owns matches in memory, checks versions and busy state, calls the engine, and exports the public event ledger. Idle matches expire after 24 hours. |
| [claire.mjs](claire.mjs) | Builds Claire’s perspective, chronological public events, private plan, legal move projections and conversational salience. Constructs the structured response and filters public speech. |
| [openai.mjs](openai.mjs), [diagnose.mjs](diagnose.mjs) | Responses API requests, reasoning compatibility, timeout/error classification and sanitized diagnostics. |
| [public/index.html](public/index.html), [public/table.js](public/table.js), [public/table.css](public/table.css) | Selection, board rendering, play and inspection controls, chat, dialogs, animation, transcript downloads and responsive layout. |
| [Setup.ps1](Setup.ps1), [Launcher.ps1](Launcher.ps1), [Play.cmd](Play.cmd), [Diagnose.cmd](Diagnose.cmd) | Per-user Windows installation, updates, rollback, DPAPI credential handling, readiness checks, duplicate-server avoidance and diagnostics. |

A UI gesture submits a legal move ID and position version. The server checks the current position and the engine resolves the move. For Claire, the server requests a decision, resolves it on a draft, filters dialogue against the resolved public position, then publishes the result. The same engine simulates legal moves to calculate immediate score changes for the model. Keep simulations isolated from live state and keep future hidden draws out of projections.

**What each participant knows.** In engine data, `you` always means Ian and `claire` means Claire. A spy’s owner plays it even though it lands on the opposing board. Public facts include board cards, scores, leaders, discard piles, counts, passes and outcomes. Each player sees their own hand. Spymaster intelligence is a private snapshot acquired at activation. Claire can use her snapshot in later strategic decisions. Her hand, intel and strategic plan must stay out of Ian’s UI, public speech, terminal diagnostics and exported transcripts. Standalone chat uses public context. Reloading a tab resumes its match while the server is alive; restarting the server clears matches. Persistent cross-match memory has not been implemented.

## Approved match rules

Each side independently selects Northern Realms or Nilfgaard and a matching leader. Ian may choose or randomize Claire’s selection. Mirror matches are supported. Deck construction is deferred. Each shuffled starter deck has 29 cards, including 22 units and seven specials. Draw ten, then exchange up to two during the opening mulligan. The three rows are melee, ranged and siege. Passing lasts for the round; the other side can continue until it passes. Both passes settle the round. Losing costs one of two gems. An ordinary tie costs each side a gem and can end the match in a draw. The winner starts the following round; following a tie, switch the previous starter. Concession is confirmed separately from passing, immediately ends the match, and allows a response and further chat.

- **Claire Variant**, the default, gives each side up to two normal draws at the start of rounds two and three. **Classic** omits these draws.
- **Northern Realms — Momentum.** Immediately after a non-terminal round win, draw one if available, before routine next-round draws. An unresolved tie awards no Momentum. Public history records the count.
- **Nilfgaard — Imperial Supremacy.** Exactly one side with Supremacy wins an equal-score round. In a Nilfgaard mirror both sides use ordinary tie rules.
- **Strength order.** Heroes retain printed strength. For other units, weather sets base strength to one, matching Tight Bond copies multiply, other morale units in the row add strength, and the Horn category doubles. Suppression subtracts two last and floors at zero. It is optional, affects one opposing non-hero, never stacks and ends on leaving play or round cleanup.
- **Card interactions.** Spies give opposing melee points and draw up to two. Decoy retrieves a friendly non-hero unit, including an opposing spy on your board. Medics revive eligible discarded non-hero, non-medic units and resolve their play ability again; a revived suppressor can choose a fresh target. Preserve unique card instances through transfers. Scorch destroys all tied highest effective non-hero units across the board. Frost, Fog and Rain affect their respective rows on both sides. Clear Skies clears all weather. The two decks use faction-specific art for shared specials.

Leaders are public and separate from all card zones. Each active ability consumes one legal turn, once per match. Validate every target in the engine, disable unusable abilities and keep spent leaders inspectable.

| Faction / leader | Ability |
|---|---|
| Northern · Lord Marshal | **Rally the Troops** clears all active weather. |
| Northern · Siegemaster | **Overwhelming Firepower** doubles friendly non-hero siege strength for this round, including later arrivals. Shares the Horn multiplier. |
| Northern · Court Magister | **Command the Elements** plays a chosen Frost, Fog or Rain still in the owner’s deck. Only the chosen card becomes public. |
| Imperial · Chancellor | **Requisition** transfers an opposing discarded non-hero unit into hand, retaining identity and abilities. |
| Imperial · Spymaster | **Privileged Information** privately samples up to three current opposing hand cards and draws one from the owner’s deck if available. Subsequent hidden draws and changes remain private. |
| Imperial · Black General | **Calculated Destruction** targets an enemy row worth at least ten with an eligible unit and destroys every non-hero tied for highest eligible effective strength there. |

## Claire, operations and interface

Use **gpt-6.2-sol with medium reasoning** by default. Live play established acceptable speed, cost and competence. `OPENAI_MODEL` and `OPENAI_REASONING_EFFORT` allow compatible overrides. The documented generation budget is 8,192 tokens including reasoning. Keep `store:false`. The real model chooses redraws and legal strategic actions; one decision call returns both move and optional dialogue. Standalone conversation needs no move. A failed API call leaves a retryable turn. There is no scripted opponent fallback.

Claire is a participant. Strategic guidance covers card advantage, passing, multi-round economy, spies, revives, weather, leaders and playing around the opponent’s ready ability. Dialogue should acknowledge who actually acted and whether a round or the entire match ended. Answer direct messages, allow tangents, and use dry humor, warmth or teasing. Routine moves may be silent. Public score swings, reversals, weather, destruction, leaders and conclusions provide opportunities for roughly five to ten unsolicited remarks over an ordinary match. This is flexible guidance. Avoid repetitive action narration, editorial metaphors and rhetorical challenges.

A prior playtest stalled because harmless dialogue failed validation. Preserve independent engine validation and legal move completion even when public speech is suppressed. Empty dialogue is valid. Use word boundaries, allow references to publicly visible copies, and check private names against what the model actually saw. Log only rejection category. API diagnostics can report request type, model, elapsed time, HTTP status, request ID and sanitized network cause. Diagnose connectivity, authentication, billing, model access, malformed requests and generation timeouts separately.

The approved table uses walnut, brass, parchment and deep blue. Keep the entire desktop battlefield visible, preserve card aspect ratios and overlap crowded hands. Click/tap marks redraws or selects a play; right-click, long press or keyboard **I** inspects. Desktop drag-to-row is optional. Preserve explicit target pickers for complex actions, public discard inspection, hand/deck counts, prominent totals and gems, faction rails and ready/exhausted leader states. Animations follow resolved state, respect reduced motion and never gate input. Chat distinguishes thinking from silence. Export the complete public chronology with timing, API usage and terminal results. Export before replacing or restarting a match.

Windows users install without Git or manual extraction. The launcher securely prompts for a key, checks its shape, optionally remembers it using current-user DPAPI and opens the browser after readiness. Environment keys take precedence. Versioned application files live under %LOCALAPPDATA%\Programs\ClaireGwent; user data and encrypted credentials live separately under %LOCALAPPDATA%\ClaireGwentData. Updates check the branch revision, verify downloaded Git blobs and run staged tests before switching versions. Preserve rollback, replace/forget-key controls and user-owned exports. Local loopback is the shipping configuration. Remote play requires an authenticated secure backend or protected transport; external deployment and paid infrastructure have not been approved.

## Art direction and working references

**Use actual approved illustrations as references.** Universal anchors are Archer, Duelist, Royal Champion, Longbowman, Trebuchet and Clear Skies. Use confident variable-weight contours, broadly connected flat color masses, angular hard shadows, natural varied skin, grouped hair and selective detail. Maintain expressive, moderately stylized, anatomically plausible faces, hands and poses. Foreground, subject and background should read as an inhabited world. Keep neutral stone, linen and clouds recognizably neutral. Gold and warmth belong to specific materials or light sources. Plan the roster before generation to vary silhouette, age, angle, gesture, setting, time and narrative. Check art at full size, hand size and in shallow lanes with badges and nameplates. Check leaders in the rail and inspection dialog.

- **Northern Realms.** Cobalt and desaturated northern blues, brass, parchment, cool steel and purposeful accents. Character staging follows F’s composition and G’s facial appeal, presence and atmospheric color. Siege subjects follow A’s Trebuchet: a clear silhouette, grounded weight and fewer planes. Give weather a visible effect on a recognizable place. Heroes have distinctive gold frames. [Production guide](../../art-studies/claire-gwent/production/style-guide.md) · [Illustration masters](../../art-studies/claire-gwent/production/illustrations) · [Collection](../../art-studies/claire-gwent/production/contact-sheet.jpg) · [Frame proof](../../art-studies/claire-gwent/production/card-scale-proof.png)
- **Nilfgaard.** Italian Renaissance and Iberian court dress, Holy Roman military equipment, fitted coats, structured gowns and formal collars. Obsidian armor, slate and charcoal cloth, ochre wool, antique-gold cloaks, champagne silk, brass and ivory. Wine and red serve as secondary accents. The gold sun on black has a solid disc, eight detached triangular rays and four longer axial rays. Use it in shields, fan ribs, insignia, wax, architecture and property marks. [Faction guide and production examples](../../art-studies/claire-gwent/nilfgaard/style-guide.md) · [Sun master](../../art-studies/claire-gwent/imperial-sun/imperial-sun.svg) · [Collection](../../art-studies/claire-gwent/nilfgaard/contact-sheet.jpg) · [Native-scale proof](../../art-studies/claire-gwent/nilfgaard/card-scale.png) · [Desktop](../../art-studies/claire-gwent/nilfgaard/battlefield.jpg) · [Phone](../../art-studies/claire-gwent/nilfgaard/mobile.jpg)
- **Runtime asset map.** Northern cards use [folio.webp](public/folio.webp), indexed by the names array and sprite coordinates in table.js. Preserve auxiliary tiles when updating the atlas. Northern leader portraits use leader-0 through leader-2 WebPs. Imperial units, specials and leaders use separate imperial-*-*.webp files in [public](public); consult imperial.mjs and factions.mjs for exact mappings. The static server allowlist must serve any new assets. The board background is valley.webp. Claire’s [PixAI portrait](public/claire.webp) deliberately keeps its softer style, blonde ponytail, glasses, blue eyes and expression. Preserve its crop and aspect ratio.

### Why the art changed

1. Applying graphic filters to Western fantasy realism left the original anatomy, poses and composition intact. Starting new compositions worked better. The early pronounced Trebuchet and later Graphic Print A established silhouette economy. Chromatic C established deliberate hue separation. Global saturation and amber grading made skin look yellow.
2. The from-scratch D/E “Silhouette by Design” pass overcorrected into geometric anatomy, caricature and poster symbols. F/G restored believable physical presence. Soejima informed contours and facial planes, Nishimura gesture and anatomy, and Mayer chromatic staging. These are principles for original drawing. A finished environmental illustration was preferable to an isolated character concept. [Seven-card consolidation archive](../../art-studies/claire-gwent/style-consolidation)
3. Early Nilfgaard mixed Mediterranean architecture with East Asian costume and topknots. Dense trim and highlights made it busier than Northern Realms; eagles and floral badges weakened heraldry. The corrective study introduced imperial dress and the sun. Its fan-bearing Attaché showed how culture could be expressed through a gesture. [Corrective comparison](../../art-studies/claire-gwent/imperial-sun/comparison.jpg)
4. The corrective set still leaned heavily on wine cloth and busy armor. Black, Gold and Ivory restored broad planes and made gold a dyed textile as well as a fitting. The refined Attaché, Legionary, Sorceress and Ballista were carried into production. The close-cropped Chancellor with a heavy chain lost composure and environmental context. The final returns to the earlier wide seated pose and document exchange with revised cloth colors. [Refinement and assessments](../../art-studies/claire-gwent/imperial-gold/README.md) · [Final Chancellor](public/imperial-6-2.webp)

## Open review items and validation

- **Balance is a playtest question.** Northern’s 22 units total 111 printed strength, Imperial’s 118. Excluding spies gives 103 and 100 respectively. Nilfgaard’s third spy can buy two draws at the cost of giving away eight points, and Supremacy can let it stop at parity. Watch this against Northern Momentum and three-copy Vanguard bond in both variants. Preserve the decks until playtest evidence supports a change.
- **Conversation pacing.** An earlier match produced only two remarks in 23 plays. Salience guidance has since changed. Assess spontaneity, attribution, silence and post-match behavior over live matches. Mock API tests verify contracts and privacy; they cannot establish conversational quality.
- **Local art concerns.** Imperial Ballista’s cord connection remains ambiguous. Heavy Scorpion’s distant blue harbor banners resemble Northern heraldry. The Chancellor’s face and seal are subtle at rail size; preserve the approved wide composition. Some small props communicate best in inspection. These are candidates for local review, not a new deck-wide redesign.
- **Future scope.** Persistent cross-match memory, player-built decks, additional factions and external hosting remain separate decisions. The current migration asks for continuity of development. New repository names, installer URLs, updater branch targets and deployment changes require an actual migration decision.
- **Regression checks.** Use engine.test.mjs, factions.test.mjs and nilfgaard.test.mjs for legal moves, card conservation, ties, modifiers, transfers and snapshot privacy. Use claire.test.mjs, openai.test.mjs and server.test.mjs for move/dialogue isolation, terminal context, diagnostics, retry behavior and transcript boundaries. Browser-check desktop 1366 × 768 and phone 390 × 844, including crowded rows, targets and focus return. A funded live match and native Windows launcher/update/rollback checks cover behavior those tests cannot exercise.
