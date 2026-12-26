# Performance profile · 26 December 2026

Found the source, route tests, Node 24, Three.js and Playwright Chromium with SwiftShader. No project.yaml, prior trace, hardware GPU or target machine was available. The requested 60 FPS allows 16.67 ms per frame. Memory, load time and draw calls have no assigned budget. Headroom for those metrics is not assessed.

## Measurements

CPU timings in milliseconds. Terrain runs advanced 3,200 times in 0.25 m increments, marking two track cells every third update. The test ran the real landscape update with canvas text stubbed and no drawing. Boundary rows were measured separately from ordinary and track updates. Reproduce with `node tests/performance/profile.js terrain`.

| CPU work | Baseline median / p95 | After median / p95 |
|---|---:|---:|
| Winter tile boundary | 19.085 / 22.820 | 1.318 / 2.158 |
| Flood valley tile boundary | 19.460 / 28.314 | 1.453 / 2.428 |
| Winter tracks away from water and boundaries | 1.865 / 2.996 | 0.008 / 1.318 |
| Winter full normal recalculation on those updates | 1.849 / 2.967 | 0 / 0 |

Synchronous tile generation exceeded the entire budget by 2.4 ms at the winter median. Generating rows ahead spreads the cost across frames. Updating local normals and upload ranges removes the full mesh pass. The new winter boundary leaves 15.35 ms at the median for all other work. Initial terrain construction still cost about 370 ms. The stationary server with eight vehicles measured 0.236 ms p99 per tick and 0.363 ms p99 to serialize a snapshot over 9,000 ticks before changes. This excludes sockets and compression.

At 800 × 500 on SwiftShader the first render call measured 1,417 ms before and 210 ms after precompilation on High. Compilation now runs during loading. This is a single cold sample per version and does not isolate cache effects. High submitted 374 draws and 271,222 triangles at spawn, Low 366 draws and 216,114 triangles. Run `node tests/run.js performance/profile performance/profile,Low` for timestamp, render call duration, calls and triangles. The short 16-frame sample saw missed intervals including startup. Render call time excludes asynchronous GPU work. A sustained 60 FPS, GC pause attribution, memory headroom and hitch-free driving on target hardware are **not assessed**. Repeat on the target GPU through storms, river crossings and multiplayer joins.

## Final rendering sample

After batching rigid camp and vehicle parts, High submitted 250 draws at the same 271,222 triangles, down from 374 draws (33%). The final High run on the software renderer took 1,069 ms in the first render call. The longest interval between animation callbacks near startup was 4,216 ms, despite a short render call. The earlier 210 ms result was not repeatable. This environment missed the 60 FPS target. These measurements establish expensive startup and intermittent scheduling gaps on SwiftShader. They do not identify the reason for every missed callback. No evidence established GC as the cause. The terrain timings above isolate a separate, repeatable source of CPU hitches while driving.
