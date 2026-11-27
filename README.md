# Light Is Like Water

A single-player 3D adventure set in a Madrid apartment. Explore as Toto and Joel, discover a brass switch that spills golden light, and sail through eight connected chapters.

## Play

Open **[Light Is Like Water.html](<./Light Is Like Water.html>)** in a modern desktop browser and watch the voiced opening, then select **Enter the apartment** to begin Chapter I. Returning players can choose their language on the welcome card. The standalone edition embeds the game, illustrations, character models and audio clips. Guest play requires no installation, server or account. File-based save storage depends on the browser and the file location.

For the web edition, use Node.js 24 and npm. Dependencies are already installed in this workspace. On a new checkout, run the following commands from the project root.

```sh
npm install
npm run dev
```

Open **http://localhost:5173**. Vite proxies API requests to the Express service on port 4000. Use `npm run dev:client` or `npm run dev:server` to run them separately.

| Command | Result |
| --- | --- |
| `npm test` | Gameplay, controls, asset, renderer and API tests |
| `npm run build` | Production client in `client/dist` |
| `npm start` | Serve the built game and API on port 4000 |
| `npm run build:offline` | Rebuild the standalone HTML file |

## First voyage

The welcome card offers English, Malayalam and Spanish for the interface, chapter transitions, objectives and subtitles. Malayalam voices are on by default. Choose **Settings → Spoken dialogue** for the English dub. Your language choices are saved on this device.

The hosted game offers installation on the first loading screen over HTTPS or localhost. Choose **Install game** or **Continue in browser**. The browser remembers the choice on this device. In the production build, installing or launching the installed game downloads the game assets in the background for offline play. Keep it open online until the download finishes. Guest saves stay on the same browser origin. The single-file HTML edition works separately.

On a first visit, the loading screen shows the apartment’s asset count as it becomes available. The VEYLUVO STUDIOS signature then opens four interactive scenes with Toto and Joel. Sound is on by default. The opening plays automatically. If the browser requires a gesture for audio, the next tap or keypress starts sound at the current point in the scene. Saved mute and volume settings still apply. **Escape** or the pause button suspends the scene and its voices. **Next line** or **→** advances dialogue. Tap the golden light to stir its particles. At the title, press a key or tap to enter the original Chapter I entry screen. **Skip intro** takes you to the same screen. Returning players can continue their saved journey or choose **Replay opening** from the welcome card or main menu. Replay returns to the menu and preserves the checkpoint.

The opening uses the apartment, rigged cast, boat and water renderer from the game. Its English and Malayalam performances are bundled in `client/public/voices/opening-*.mp3`. Text, timing and facial cues live in `client/src/game/opening/`. The studio logo plays its own three-note glass signature from `client/public/audio/studio-signature.wav`. The piano, rain, water accents and final string harmonies are synthesized locally. Dialogue uses the audio context unlocked on entry, with native media playback as a fallback. If a voice fails, subtitles keep time using that recording’s duration. If loading the apartment takes more than 18 seconds, the opening can proceed with the existing chapter artwork while loading continues.

The sketchbook beside the living-room lamp, vase on the bedroom desk and kettle on the kitchen dresser can be carried by either brother. Approach one and press **E** or tap the interaction prompt, walk, and interact again to set it down. Loose objects collide with floors and furniture, respond to contact and rise with the liquid light in their room. Walk into a dining chair to push it. Its weight, friction, collisions and buoyancy govern its motion. Each chapter loads its own arrangement. Story objectives take priority when they share a spot with a loose object. [Interior artwork and furnishings](docs/artwork.md)

Choose **Enter the apartment** to watch the family arrive in Madrid. Each chapter opens with a skippable, voiced scene. **Pause → Replay chapter scene** revisits it at any checkpoint. Chapter I begins in the living room. Walk toward the floating golden marker and interact when the prompt appears. Inspect the family photograph, open the bedroom door, recover Joel’s garden shell, visit the kitchen and investigate the switch.

After inspecting the framed photograph, open the **Journal** to see the family together in their old courtyard. In Chapter V, look below the surface to watch golden carp flex their tails as they turn around the furniture. [In-game close-ups of the boat, carp, Toto and family photograph](docs/detail-preview.webp)

In Chapter II, use the switch to release the light. Stand beside it and adjust the tide with the on-screen buttons or the keyboard. Interact once the requested level is reached. Furniture rises with the water and each room fills at a different rate.

In Chapter IV, approach the little boat and interact to board. Hold **W** to pull both oars, **S** to back water, and **A/D** to turn. Steering alone rows the two blades in opposite directions to pivot. Release the controls to glide. The touch stick uses the same directions. **Q** swaps the brothers at the oars. [In-game rowing view](docs/rowing.webp)

| Action | Default input |
| --- | --- |
| Walk / run | WASD / hold Shift |
| Orbit / zoom | Drag the scene / scroll |
| Jump / interact | Space / E |
| Switch brother | Q |
| Board or leave the boat | B, beside the boat |
| Row / steer | W and S / A and D |
| Lower or raise the light | − and =, or [ and ] |
| Pause | Escape |

Touch devices show a movement stick, run, jump and interaction controls. Drag outside the stick to orbit. **Controls** supports rebinding movement and character actions. Settings include audio, quality, resolution scale, camera sensitivity, fullscreen and language selection.

## Chapters

| Chapter | Activity | Keepsake |
| --- | --- | --- |
| I · A New Home | Explore the three-room apartment and open the bedroom | Garden shell |
| II · The First Discovery | Release, raise and drain the liquid light | Lantern ember |
| III · The Golden Flood | Lift furniture and rescue the atlas | Watermarked atlas |
| IV · The Little Boat | Board, steer around the settee and reach two moorings | Brass oarlock |
| V · The Underwater Apartment | Follow fish and open a concealed pantry panel with Joel | Golden scale |
| VI · The Great Expedition | Navigate with a compass and align the sextant | Pocket compass |
| VII · The Night of Light | Raise the highest tide and sail to the balcony | Evening star |
| VIII · The Golden Memory | Drain the tide, reunite with the family and seal the box | Brothers’ keepsake |

Completing the final chapter unlocks a family cinematic, the memory collection and free exploration. Unlocked chapters can be replayed from the atlas. **Pause → New game** requires confirmation before replacing progress.

## Rendering and assets

The engine uses React Three Fiber and Three.js. The renderer checks the browser’s secure context, asks for a WebGPU adapter, and awaits initialization. If that path fails, it initializes Three’s WebGL 2 backend. Use `?renderer=webgl` to select WebGL explicitly. A browser needs a working WebGL 2 or WebGPU implementation.

The tide uses Three Shading Language to generate backend-specific WGSL and GLSL programs. Three connected room surfaces have animated wet edges, caustics, window reflections, and wakes. Their height drives furniture buoyancy, camera height and boat motion. Fish, instanced particles, atmospheric fog and lighting change with the chapter. High quality adds a bloom pass. Auto quality reduces render resolution after sustained slow frames.

Static interior meshes are merged by material. The four GLB characters are shaped from individual front and profile silhouettes and fitted facial landmarks. Front, side and back references supply UV-mapped clothing, skin and hair. Each model includes a 2K base-color map, normal and roughness maps, a 21-joint skeleton, six movement clips and blinking eyelids. The eyes track nearby speakers. Articulated lips, cheeks and brows follow each voice clip. A two-bone leg solve creates a stance and swing cycle for each character. Distance traveled drives the stride, foot contact shadows and stereo footsteps. Both brothers accelerate, brake, turn and land with weight. Hair roots stay anchored as the tips trail movement and lift near the water surface. The boys have individually fitted rowing poses with their shoes on the floorboards. Their parents walk between household stations, reach for objects and turn toward the boys in the opening and closing chapters. Meshoptimizer reduces the exported geometry to approximately 31–36 thousand triangles per character. Scroll in and drag to orbit for a closer view of either brother. The main menu loops the supplied “Ambient Cinematic” MP3. Select **Enable sound** if your browser requires a gesture. Gameplay has a separate synthesized score, recorded footsteps, door and paddle effects, and original switch, boarding and landing cues. [Audio sources](docs/audio.md)

[Preview Toto and Joel speaking in Chapter II](docs/playable-cast.webp).

The offline dependency cache supplied React, Vite, Tailwind, Three, Fiber, Drei, Zustand, Framer Motion, GSAP, Lucide and the backend packages. Howler and React Router are optional npm dependencies. Vite uses them when installed. The included offline build uses HTMLAudio for sampled effects and a small hash-history adapter for navigation.

## Accounts and cloud saves

On a new installation, copy **.env.example** to **.env**, set **MONGODB_URI** to a reachable MongoDB instance, and set **JWT_SECRET** to a private random secret of at least 32 characters. Generate a secret locally with `openssl rand -hex 32`. Restart the API after changing configuration.

This workspace uses a local, authenticated MongoDB instance on loopback port 27441. It stores its data under `~/.local/share/light-is-like-water/db`. After reboot, start the database before running the game server:

```sh
runtime_dir="$HOME/.local/share/light-is-like-water"
"$runtime_dir/mongod" --bind_ip 127.0.0.1 --port 27441 --dbpath "$runtime_dir/db" --auth --nounixsocket --logpath "$runtime_dir/mongo.log" --fork
```

The account dialog supports registration and login. Passwords are hashed with bcrypt. Authenticated requests use a seven-day, issuer- and audience-scoped JWT. The server scopes records to the authenticated user. Guest progress, settings and chapter checkpoints persist locally during service outages. Signing in reconciles device and cloud progress and combines collected treasures.

| Endpoint | Purpose |
| --- | --- |
| GET /api/health | API and cloud-save availability |
| POST /api/auth/register | Create a user from username, email and password |
| POST /api/auth/login | Obtain a session token |
| GET /api/player | Read the authenticated player’s checkpoint and settings |
| PUT /api/player | Validate and save progress, achievements and settings |

Mongoose stores users, progress and settings in separate collections. A newer checkpoint takes precedence over a stale write. Guest play uses local storage even when MongoDB is unavailable.

## Source layout

- `client/src/components` contains menus, journal, settings, sextant and ending.
- `client/src/game/engine` mounts the scene and advances the game simulation.
- `client/src/game/environments`, `characters`, `effects` and `renderer` contain the 3D world.
- `client/src/game/mechanics`, `controls` and `audio` implement movement, interactions and sound.
- `shared/game-data` defines chapter objectives, landmarks, save normalization and progression.
- `server` provides Express routes, authentication and Mongoose models.
- `python scripts/characters.py` rebuilds the four character GLBs. It requires Python with NumPy, SciPy and Pillow, and the installed npm dependencies. Pass a character name to rebuild one model. [Character sources and license](scripts/cast/NOTICE.md)
- [Artwork notes](docs/artwork.md) identify the illustration assets and generation prompts.

## Verification

The automated playthrough drives the movement axes through the actual collision layout, boards and steers the boat, runs the chapter objectives, collects all eight treasures and reloads saved checkpoints. Additional tests exercise skeletal animation, controls, bad saves, renderer negotiation, WGSL/GLSL generation and API authorization. API route tests use in-memory model doubles. The sextant test checks its angle predicate and completion transition.

During development, Vite transformed the client in middleware mode and rendered the menu markup. Both production distributions built successfully. Mesa’s software OpenGL ES implementation compiled, linked and drew the generated liquid-light shader offscreen.

Chromium playtests covered WebGL rendering, offline Malayalam audio and captions, sketchbook pickup and release with keyboard and emulated touch, pressure against a movable chair, all four speakers’ live facial movements, both parents’ walking routines, scene replay and skipping, and transitions between the menu and game. The welcome flow was checked against local MongoDB for registration, sign-in and language persistence. Mobile control checks used touch emulation. Hardware WebGPU and physical-device performance remain unverified.
# lightislikewater
