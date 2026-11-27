# Artwork

The built-in image generator produced two original source illustrations. The following prompts describe their final compositions. The project packages the title art as WebP and the atlas as eight individually cropped WebP cards.

**Title illustration** — [Golden voyage](../client/public/art/golden-voyage.webp)

> Cinematic fantasy game title-screen key art in a wide landscape. A richly detailed Madrid apartment becomes a golden indoor sea. Two young brothers in vintage navy clothes and an ochre scarf sit in a little wooden rowing boat on the right. Golden fish, airborne dust, a floating chair, dark walnut bookcases, green curtains and tall French windows surround them. Keep the left side shadowed for the interface. Use finely painted, grainy European fantasy oil illustration, honey-gold sunlight and black jade shadows. Omit text, logos and borders.

**Chapter atlas** — [First chapter illustration](../client/public/art/chapter-0.webp), with subsequent files numbered through `chapter-7.webp`.

> Eight edge-to-edge paintings in four equal columns and two rows. Top row, from left: old Madrid rooftops at sunset, an enchanted brass switch, a living room flooded with golden water, a moored wooden rowboat. Bottom row: an underwater hallway with golden fish, a compass and sextant on a map, a night flood beneath the stars, a scrapbook of flowers and shells. Use detailed painterly fantasy environments, antique teal shadows and luminous brass-gold subjects. Center each subject and omit lettering, labels and gutters.

The playable apartment, props, characters, boat, fish, light and particles are generated or rendered as three-dimensional geometry. The illustrations appear in the title interface, chapter cards and story dialogs.

## Character art

Five further assets were created using the built-in image generator. Four three-view turnarounds supply the volume measurements and surface colors. A registered face atlas supplies additional detail for camera close-ups.

- [Toto](../scripts/cast/references/toto.webp) wears a navy work jacket, ochre neckerchief, knee trousers and lace-up shoes. His design calls for chestnut hair, freckles and an alert expression.
- [Joel](../scripts/cast/references/joel.webp) wears a moss knit cardigan, rust neckerchief and corduroy shorts. His design calls for loose curls, a rounder face and a curious expression.
- [Mother](../scripts/cast/references/mother.webp) wears a terracotta blouse and olive-brown skirt. Her hair is pinned into a low bun.
- [Father](../scripts/cast/references/father.webp) wears a charcoal blazer, pale shirt and olive tie. He has side-parted hair and a narrow moustache.
- [Face detail atlas](../scripts/cast/references/face-detail.webp) restores the aligned four-face reference with the same identities, expressions and crops, adding photographic skin, eyebrow, iris and hair detail.

The turnaround prompts requested front, left-facing profile and back orthographic views at equal scale, a low A pose, neutral diffuse lighting, detailed fabric construction and a solid magenta key background. The generated GLBs contain fused surfaces, UV charts, normal and roughness maps, skeletal animations and eyelid morphs. See the [character source notice](../scripts/cast/NOTICE.md) for the facial landmark attribution.

Each character's head carries shaped ear cartilage and tapered hair strands. The strand colors and ear shading come from the individual turnaround. An original generated courtyard photograph brings the four cast references together for the framed print and the Journal.

## Fish and keepsakes

An original generated side study of a golden carp supplies the scale colors, gill markings and fin rays. A fitted three-dimensional body carries the color and relief maps. The paired fins, raised eyes and flexible tail give the fish a silhouette as it turns. The compass dial, sextant, fluted shell and rowboat fittings were authored for the game. [In-game close-ups](detail-preview.webp)

## Apartment

All three rooms share metre-scaled PBR surfaces. The playable rooms use photographed plaster, parquet, wood, stone and cloth, fitted furniture meshes, glazed landscape prints, folded curtains, a window-light projection and an indoor environment map for reflections.

- Window scenery is a crop from Zarateman’s 2021 view of Madrid, dedicated to the public domain under CC0. [Original rooftop photograph](https://commons.wikimedia.org/wiki/File:Madrid_-_Sky_Bar_360%C2%BA_(Hotel_Riu_Plaza_Espa%C3%B1a),_vistas_19.jpg)
- The framed prints reproduce public-domain paintings by Antonio Joli and Pieter de Hooch. [Calle de Alcalá](https://commons.wikimedia.org/wiki/File:Madrid_-_Calle_de_Alcal%C3%A1_in_18th-century_by_Antonio_Joli.jpg) · [The Courtyard of a House in Delft](https://commons.wikimedia.org/wiki/File:The_Courtyard_of_a_House_in_Delft.jpg)
- The woven pattern in the living room comes from the Cleveland Museum of Art’s CC0 photograph of its *Spanish Carpet with a Turkish Pattern*, accession 1952.511. The game crops the museum background and fits the textile to the floor. [Museum collection record](https://www.clevelandart.org/art/1952.511)
- Surface scans and the reflection environment are CC0 assets from Poly Haven. [Plaster](https://polyhaven.com/a/painted_plaster_wall) · [Parquet](https://polyhaven.com/a/herringbone_parquet) · [Table wood](https://polyhaven.com/a/wood_table_001) · [Woven cloth](https://polyhaven.com/a/poly_wool_herringbone) · [Tile](https://polyhaven.com/a/interior_tiles) · [Jacquard](https://polyhaven.com/a/quatrefoil_jacquard_fabric) · [Marble](https://polyhaven.com/a/marble_01) · [Interior light](https://polyhaven.com/a/brown_photostudio_02)
- Poly Haven’s CC0 furnishings were repacked with local textures. The potted plant was simplified for real-time rendering. [Sofa](https://polyhaven.com/a/sofa_02) · [Chair](https://polyhaven.com/a/dining_chair_02) · [Plant](https://polyhaven.com/a/potted_plant_01) · [Kettle](https://polyhaven.com/a/vintage_electric_kettle) · [Vase](https://polyhaven.com/a/ceramic_vase_02) · [Lamp](https://polyhaven.com/a/vintage_oil_lamp) · [Daybed](https://polyhaven.com/a/vintage_day_bed) · [Pillows](https://polyhaven.com/a/throw_pillows_01) · [Drawers](https://polyhaven.com/a/vintage_wooden_drawer_01) · [Dining table](https://polyhaven.com/a/dining_table) · [Side table](https://polyhaven.com/a/side_table_01) · [Sketchbook](https://polyhaven.com/a/binder_notebook) · [Mantel clock](https://polyhaven.com/a/mantel_clock_01) · [Brass pot](https://polyhaven.com/a/brass_pot_02)
