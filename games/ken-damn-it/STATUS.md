# KEN DAMN IT! — First playable

The big-cup challenge is playable from the Toybox launcher. Start a static server from the repository root with `python3 -m http.server 8765 --bind 127.0.0.1` and open [the game](http://127.0.0.1:8765/games/ken-damn-it/). All runtime assets are local. There is no build or installation step. The relative paths also support GitHub Pages at `/codex-toybox/games/ken-damn-it/` after integration and publication.

## Play

Q/A control height, W/S control tilt and E/D control spin. All three pairs accelerate independently and support simultaneous touch. R or Reset starts a new attempt. The first movement starts the timer. Keep the ball in the red-banded cup for three seconds. Play continues after scoring. Best hold, lifetime catches and mute preference use browser storage when available. Attempts are session-local.

## Simulation

- The grip drives a rigid kendama at 240 Hz. The clock processes input between rendered frames. Collision substeps interpolate the grip pose and limit travel to 16% of the ball radius per substep. Long stalls beyond 250 ms drop excess time. Hidden tabs and the help dialog pause play.
- A 74 g ball has linear and angular momentum. A 255 mm swivelling cord pulls outward-moving endpoints together at full extension. Slack exerts no force. Contact impulses include the moving surface velocity, restitution, friction and rolling resistance.
- The turned profiles and spherical bowl interiors feed both collision and WebGL meshes. Only stable, load-bearing contact inside the big cup qualifies. The counter needs 720 consecutive ticks and never changes motion. Tuning values and dimensions are in `physics.mjs`.
- The fixed camera compresses extreme swings near the edges. The room and title are original SVG art. The wood grain, lacquer, lighting and sound are generated locally.

## Verification

Run these from the repository root. Only the optional browser checks need Python Playwright and Chromium.

| Check | Result in Toybox Cloud |
| --- | --- |
| `python3 scripts/check.py` | Passed with three catalog entries |
| `node games/ken-damn-it/tests/physics.test.mjs` | All eight tests passed, including 300,000 seeded mixed-input steps |
| `python3 games/ken-damn-it/tests/browser.py` | Passed in headless Chromium 156 under the Pages subpath |

The reference replay starts hanging at rest and uses ordinary controls only. In five simulated seconds it achieved 933 consecutive qualifying ticks (3.8875 seconds) and exactly one catch. Further tilt dislodged the ball. The final state was identical at simulated render rates of 30, 60, 90 and 120 FPS. Three nearby timing variations also won. Other tests cover cushioning, rebound rejection, independent axes, clean restarts and support by the non-scoring cups. Replay inputs live only in the tests.

The browser suite drove the launcher, keyboard, deterministic key-event replay, scoring, spill, reset, storage, return link, three simultaneous touches, individual release and cancellation. It checked seven touch viewports from 320×568 to 1024×768. Desktop, portrait, landscape, flight and catch screenshots were visually inspected. Set `KEN_SCREENSHOTS` to a directory to save captures. Short SwiftShader runs averaged about 31–32 FPS at 844×390 and 1280×720. These are software rendering measurements.

## Limitations and next playtest

- WebGL 2 is required. The bore is visual and the collision shell is spherical. Spike insertion and additional challenges are future work. The cord uses a length constraint and drawn slack curve, so it can cross the wood instead of wrapping around it.
- Chromium emulation cannot establish physical touch latency, sustained phone frame rate, iOS Safari compatibility or human difficulty. Web Audio activation and generated samples were checked programmatically. Speaker balance still needs listening tests.
- Next, run blind attempts on iPhone and Android in landscape. Check three-finger ergonomics, visibility at the top of a launch, perceived depth and time to first catch before changing the tuning.
