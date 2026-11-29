# Character asset sources

The four characters are original fictional designs. The source sheets in `references` were generated for this game with OpenAI's built-in image generator. They provide the color textures and silhouette measurements for the rigged 3D assets.

The 468 coordinate triples in `face-landmarks.xyz` were extracted from the MediaPipe canonical face model by the MediaPipe Authors. Each character builder registers and scales these coordinates to the corresponding front and profile reference, then incorporates the facial relief into new geometry. The upstream model is distributed under Apache License 2.0. The complete license accompanies this file. [Upstream canonical model](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model.obj) · [License](LICENSE-face-landmarks.txt)

`references/facial-fit.npz` records face and iris positions measured on each of the four original portraits with MediaPipe Face Landmarker. The character build reads the recorded measurements offline.

The Three.js isosurface table and the meshoptimizer simplifier are read from the installed npm packages during asset generation.
