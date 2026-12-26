# Ridgeline

Drive six mountain expeditions in a desktop WebGL 2 browser with a keyboard and mouse. The existing Three.js vehicle, procedural terrain, Web Audio and Node WebSocket simulation run from one service.

## Run locally

Use Node.js 24 and npm. From this directory run

```sh
npm ci
npm start
```

Open [the game](http://127.0.0.1:5173/). For a trusted LAN use `HOST=0.0.0.0 PORT=5173 npm start` and open the host computer’s address on the other machines. Directly opening index.html skips the game server.

## Deploy online

Use a persistent Node web service that supports WebSocket upgrades. Deploy this directory, select Node 24, set the build command to `npm ci --omit=dev`, the start command to `npm start` and the environment variable `HOST=0.0.0.0`. Use the port supplied through `PORT` or 5173. Run a single instance. Serve the public URL over HTTPS with WebSocket upgrades forwarded to the same process, including the root path. The browser selects WSS automatically. For a VM, bind the game to loopback and put a TLS reverse proxy in front. For example, with a DNS name pointing at your VM, a Caddy site can use

```caddyfile
play.example.org {
  reverse_proxy 127.0.0.1:5173
}
```

Replace the example domain. Verify the public URL in two browser profiles by creating a room and joining by code. A static host alone cannot run the simulation. Rooms, passwords and reconnect reservations live in memory and disappear on restart. There are no accounts or shared database. Progress is browser-local and editable. Use this build for cooperative play, not a competitive economy.

## Multiplayer

Play joins the open expedition for your current region. Create Server chooses a map, name, 1–8 seats and optional password. Private rooms stay out of the public browser. Share the eight-character code shown in the HUD and the password separately. Join Server lists public rooms or accepts a code. Legacy links such as [a named crew](http://127.0.0.1:5173/?room=crew) still group players by name and current map and do not provide password protection.

The server checks vehicle ownership and occupancy, proximity, inventory, gears, damage bounds and towing. It simulates at 90 Hz and sends about 20 snapshots per second. Clients interpolate other vehicles and briefly predict local motion. The world continues while another driver is active. Leaving transfers host status to the next connected player. After an interrupted socket the client automatically retries, with the original seat reserved for 15 seconds after the server detects disconnection. Explicit departures release the car and any guest driver.

## Driving and recovery

- Click the trail for mouse capture. Esc pauses and releases the pointer. Click Resume to capture again. C cycles exterior, cockpit and cinematic views. Scroll to zoom. L toggles lights.
- W accelerates, W with F feathers the throttle, S brakes, A and D steer, Space holds the handbrake. Use W in reverse. Shift and Ctrl shift up and down, Q disengages the clutch and N selects neutral. Hold V, move the mouse to a gear and release, or drag the gate directly when unlocked. E restarts a stalled engine when battery, fuel and water depth permit.
- Stop and press R to get out. Walk with WASD, hold Shift to run and use the mouse or arrows to look. E picks up an item or uses it near a car. G stows it, X drops it and I opens diagnostics and cargo. R enters the nearest free car. You can drive a teammate’s car and service it.
- Carry supplies from the stand to the right of camp. A fuel can adds up to 45 percentage points. Tools restore the most damaged part. An emergency kit repairs the battery, radiator or engine. Mount the jack before using a spare.
- H sends or cancels an SOS for your own car. B attaches or releases a strap or winch within 21 m of an SOS. A winch can also anchor ahead within 23 m outside exposed sections. Follow green detour signs around hazards.
- Sustained high revs heat the engine. Ease off or shift up before damage starts above 112 °C. Cross thin ice slowly near the center. Weather, surface, tire wear and the whole crew’s equipment affect route conditions. All-terrain tires help on rock and gravel, mud tires clear deep mud, and studded tires aid winter braking.
- Reach the summit for 260 credits and a reward or repair. Damage and tire wear carry into the next region. Losing the car or restarting ends that attempt. Upgrades and progress stay in the original browser save under `hreben1`. Preferences use `ridgeSettings`.

## Verification

- `npm test` exercises physics, co-op, tire clearance, 900 storm frames, 24 stock trail runs and a six-region tour with cumulative damage.
- `npm run test:network` exercises the server with WebSocket clients.
- `npm run test:browser` runs Playwright with the bundled Linux Chromium and temporary local servers. It requires permission to bind a loopback port.
- `node tests/performance/profile.js terrain` measures CPU terrain updates. `node tests/run.js performance/profile performance/profile,Low` records short software-rendered samples. These measurements do not certify GPU performance.

## Garage and settings

Open Garage at the title screen and drag the vehicle to inspect it. Save setup applies the selected paint, finish, wheels, bumper, roof rack, lighting and accessory. These changes are cosmetic. A carrier appears while transporting cargo even with the rack switched off. Other drivers see your saved setup when you join.

Tires, suspension, engine tuning, the differential lock, Low / High transmission, winch and 4×4 use the same gameplay rules as the camp workshop. Previewing a tire is free. Saving an unowned set deducts the price once. Cancel discards pending purchases. Each owned tire set retains its wear.

Settings includes mouse sensitivity, invert Y, mute, FPS display, graphics and auto-clutch. Medium and assisted starts are the defaults. With assistance off, sustained low RPM under load with the clutch engaged can stall a manual car. Submersion can still stop the engine. Graphics presets adjust resolution, shadows, vegetation distance, ground detail and weather density. Resolution may drop after sustained slow rendering.

The browser suite uses one captured frame per region and a continuous live control check. Its two-client room check renders on changes in player count and runs the network and game loop throughout. To run continuous rendering in two Chromium processes use `node tests/run.js integration/rooms,continuous`. Screenshots from the menu and garage checks go to `production/qa/evidence/`.
