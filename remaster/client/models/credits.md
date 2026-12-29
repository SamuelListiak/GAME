# Garage and street tree

The two scenery models use [Poly Haven's CC0 assets](https://polyhaven.com/license). All maps are embedded in the GLBs and load from the game server.

| Model | Source maps |
| --- | --- |
| `service-bay.glb` | [Garage Floor](https://polyhaven.com/a/garage_floor), [Corrugated Iron 02](https://polyhaven.com/a/corrugated_iron_02), [Asphalt 03](https://polyhaven.com/a/asphalt_03) |
| `street-tree.glb` | Bark and leaf textures from [Tree Small 02](https://polyhaven.com/a/tree_small_02) |

The bay uses metre-scale UVs, baked vertex shading and packed occlusion, roughness and metallic maps. The `Envelope` mesh contains the roof, fascia and walls. Only this part of the building casts a sun shadow.

The tree uses tapered branches and an alpha-masked leaf atlas. `Trunk` and `Crown` share materials with `DistantTrunk` and `DistantCrown`. Both versions use the same origin at the base of the trunk.
