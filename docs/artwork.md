# Artwork

The game adapts Gabriel García Márquez’s short story “Light Is Like Water.”

The built-in image generator produced two original source illustrations. The following prompts describe their final compositions. The project packages the title art as WebP and the atlas as eight individually cropped WebP cards.

**Title illustration** — [Golden voyage](../client/public/art/golden-voyage.webp)

> Cinematic fantasy game title-screen key art in a wide landscape. A richly detailed Madrid apartment becomes a golden indoor sea. Two young brothers in vintage navy clothes and an ochre scarf sit in a little wooden rowing boat on the right. Golden fish, airborne dust, a floating chair, dark walnut bookcases, green curtains and tall French windows surround them. Keep the left side shadowed for the interface. Use finely painted, grainy European fantasy oil illustration, honey-gold sunlight and black jade shadows. Omit text, logos and borders.

The landing page loops eight seconds of motion derived from the title illustration. The boat, passengers and oar share one rocking motion. Separate masks animate the two boys’ curls, the scarf and the reflections on the water. The original WebP also serves as the poster and reduced-motion artwork. To regenerate the silent MP4, run `python3 scripts/landing_voyage/render.py` with Pillow, NumPy, SciPy and an FFmpeg build that includes libx264. [Landing loop](../client/public/art/golden-voyage-motion.mp4)

**Chapter atlas** — [First chapter illustration](../client/public/art/chapter-0.webp), with subsequent files numbered through `chapter-7.webp`.

> Eight edge-to-edge paintings in four equal columns and two rows. Top row, from left: old Madrid rooftops at sunset, an enchanted brass switch, a living room flooded with golden water, a moored wooden rowboat. Bottom row: an underwater hallway with golden fish, a compass and sextant on a map, a night flood beneath the stars, a scrapbook of flowers and shells. Use detailed painterly fantasy environments, antique teal shadows and luminous brass-gold subjects. Center each subject and omit lettering, labels and gutters.

The playable apartment, props, characters, boat, fish, light and particles are generated or rendered as three-dimensional geometry. The illustrations appear in the title interface, chapter cards and story dialogs.

## Character art

Four original three-view turnarounds supply the volume measurements and surface colors. Three close-up sheets supply front, side and rear detail. The rear sheet follows crops of the original turnarounds so each hairstyle meets its own nape and collar. All seven references were made for the game using the built-in image generator.

- [Toto](../scripts/cast/references/toto.webp) wears a navy work jacket, ochre neckerchief, knee trousers and lace-up shoes. His design calls for chestnut hair, freckles and an alert expression.
- [Joel](../scripts/cast/references/joel.webp) wears a moss knit cardigan, rust neckerchief and corduroy shorts. His design calls for loose curls, a rounder face and a curious expression.
- [Mother](../scripts/cast/references/mother.webp) wears a terracotta blouse and olive-brown skirt. Her hair is pinned into a low bun.
- [Father](../scripts/cast/references/father.webp) wears a charcoal blazer, pale shirt and olive tie. He has side-parted hair and a narrow moustache.
- [Face detail atlas](../scripts/cast/references/face-detail.webp) restores the aligned four-face reference with the same identities, expressions and crops, adding photographic skin, eyebrow, iris and hair detail.
- The profile and rear atlases guide the cheek, outer ear, hairline and nape. The eye surfaces use iris and eyelid measurements from the frontal portraits and move independently under the lids. [Side reference](../scripts/cast/references/profile-detail.webp) · [Rear reference](../scripts/cast/references/rear-detail.webp) · [Eight-angle in-game cast review](character-profiles.webp)

The cast uses Babylon.js’s PBR specular anti-aliasing kernel on skin, ears, eyelids, corneas and hair. It adjusts the roughness of highlights when surface normals vary sharply across a pixel. Vercel’s vGPU Three.js bridge connects the WGSL kernel to the game’s existing material graph. WebGL 2 uses Babylon.js’s GLSL implementation. Both paths share the same skinned models, texture maps and apartment lights. [Babylon.js shader source](https://github.com/BabylonJS/Babylon.js/blob/master/packages/dev/core/src/ShadersWGSL/ShadersInclude/pbrHelperFunctions.fx) · [vGPU](https://vgpu.sh/about) · [Distribution notices](../client/public/licenses/character-rendering.txt)

Each mouth opens along the lip line measured on that character’s portrait. The upper and lower rims of the recessed mouth follow the same speech poses as the skin, keeping the teeth and tongue behind the lips in profile. The eyes blink independently during dialogue.

The turnaround prompts requested front, left-facing profile and back orthographic views at equal scale, a low A pose, neutral diffuse lighting, detailed fabric construction and a solid magenta key background. The generated GLBs contain fused surfaces, UV charts, normal and roughness maps, skeletal animations and eyelid morphs. See the [character source notice](../scripts/cast/NOTICE.md) for the facial landmark attribution.

Each head has a fitted cranial vault, cheekbones and jaw angle. The temple hairline follows the side reference. Each head also has sculpted ears, overlapping locks fitted to the scalp, and narrower wisps that branch from the locks. The groom follows the actor’s part, temples and nape. The locks sample the hair color beneath them and flex toward the tips. Each pair of shoes has fitted leather uppers, stitched welts, soles, eyelets and tied laces. The forefoot bends with the toes as the heel lifts. The palm and five fingers form a continuous surface on each hand. Separate curl shapes follow the left and right arms through the six motion clips. See the [Chapter I camera orbit](chapter-one-character-orbit.webp) and [footwear comparison](chapter-one-footwear.webp). An original generated courtyard photograph brings the four cast references together for the framed print and the Journal.

## Fish and keepsakes

An original generated side study of a golden carp supplies the scale colors, gill markings and fin rays. A fitted three-dimensional body carries the color and relief maps. The paired fins, raised eyes and flexible tail give the fish a silhouette as it turns. The compass dial, sextant, fluted shell and rowboat fittings were authored for the game. [In-game close-ups](detail-preview.webp)

## Apartment

All three rooms share metre-scaled PBR surfaces. The playable rooms use photographed plaster, parquet, wood, stone and cloth, fitted furniture meshes, glazed landscape prints, folded curtains, a window-light projection and an indoor environment map for reflections.

- Window scenery is a crop from Zarateman’s 2021 view of Madrid, dedicated to the public domain under CC0. [Original rooftop photograph](https://commons.wikimedia.org/wiki/File:Madrid_-_Sky_Bar_360%C2%BA_(Hotel_Riu_Plaza_Espa%C3%B1a),_vistas_19.jpg)
- The framed prints reproduce public-domain paintings by Antonio Joli and Pieter de Hooch. [Calle de Alcalá](https://commons.wikimedia.org/wiki/File:Madrid_-_Calle_de_Alcal%C3%A1_in_18th-century_by_Antonio_Joli.jpg) · [The Courtyard of a House in Delft](https://commons.wikimedia.org/wiki/File:The_Courtyard_of_a_House_in_Delft.jpg)
- The woven pattern in the living room comes from the Cleveland Museum of Art’s CC0 photograph of its *Spanish Carpet with a Turkish Pattern*, accession 1952.511. The game crops the museum background and fits the textile to the floor. [Museum collection record](https://www.clevelandart.org/art/1952.511)
- Surface scans and the reflection environment are CC0 assets from Poly Haven. [Plaster](https://polyhaven.com/a/painted_plaster_wall) · [Parquet](https://polyhaven.com/a/herringbone_parquet) · [Table wood](https://polyhaven.com/a/wood_table_001) · [Woven cloth](https://polyhaven.com/a/poly_wool_herringbone) · [Tile](https://polyhaven.com/a/interior_tiles) · [Jacquard](https://polyhaven.com/a/quatrefoil_jacquard_fabric) · [Marble](https://polyhaven.com/a/marble_01) · [Interior light](https://polyhaven.com/a/brown_photostudio_02)
- Poly Haven’s CC0 furnishings were repacked with local textures. The potted plant was simplified for real-time rendering. [Sofa](https://polyhaven.com/a/sofa_02) · [Chair](https://polyhaven.com/a/dining_chair_02) · [Plant](https://polyhaven.com/a/potted_plant_01) · [Kettle](https://polyhaven.com/a/vintage_electric_kettle) · [Vase](https://polyhaven.com/a/ceramic_vase_02) · [Lamp](https://polyhaven.com/a/vintage_oil_lamp) · [Daybed](https://polyhaven.com/a/vintage_day_bed) · [Pillows](https://polyhaven.com/a/throw_pillows_01) · [Drawers](https://polyhaven.com/a/vintage_wooden_drawer_01) · [Dining table](https://polyhaven.com/a/dining_table) · [Side table](https://polyhaven.com/a/side_table_01) · [Sketchbook](https://polyhaven.com/a/binder_notebook) · [Mantel clock](https://polyhaven.com/a/mantel_clock_01) · [Brass pot](https://polyhaven.com/a/brass_pot_02)

## Developer card illustration

The in-game studio postcard uses an original ImageGen illustration, exported as a 1080 × 608 WebP. [Studio postcard](../client/public/art/studio-postcard.webp)

> A charming hand-painted storybook illustration for the studio card of Light Is Like Water. A tiny folded paper boat bobs in a ribbon of warm golden water beside an open artist's sketchbook on the wooden windowsill of a cozy Kerala hillside studio. Through the rain-flecked window are coconut palms and the lush blue-green hills of Kallar in Kasaragod. A small amber desk lamp lights the paper, giving the boat a soft shadow. Painterly gouache, tactile paper grain, deep teal shadows, muted brass highlights; intimate and playful. Compose as a wide landscape postcard, with the paper boat at the visual center so it remains visible in a wide mobile-card crop. Full bleed, no lettering, logos, borders or UI.

## Living-room television

The default Malayalam bulletin cuts between a studio camera, field reports and a return to the presenter for the forecast. Its layout uses a corner station mark, headline strap and scrolling Malayalam news crawl. The game uses original programmes and locally rendered broadcast artwork. The remote’s guide also offers the broadcasters’ own online pages. References for the different channel formats were [Twentyfour](https://www.youtube.com/channel/UCup3etEdjyF1L3sRbU-rKLw), [Kochu TV](https://www.sunnetwork.in/tv-channel-details.aspx?Channelid=40&channelname=Kochu+Tv&type=4) and [Kairali](https://kairalitv.in/).

- The ImageGen prompt for the [studio camera](../client/public/interior/tv-newsroom.webp) requested a straight-on, chest-up photograph of a fictional Kerala presenter in a plum blazer and ivory blouse, looking into the lens of a restrained red and graphite newsroom. Matching edits of the same shot supplied a softly open speaking mouth and a closed-eye blink. Both are packed in the [facial pose texture](../client/public/interior/tv-anchor-poses.webp).
- The [kite report](../client/public/interior/tv-kites.webp) depicts families flying paper kites on a Kerala beach in afternoon daylight. It accompanies the library book-fair report.
- The nature programme moves from a [canoe at sunrise](../client/public/interior/tv-canoe.webp) on the Kuttanad backwaters to a [kingfisher and houseboat](../client/public/interior/tv-backwater.webp) among misty palms. Both documentary-style shots are original generated artwork.
