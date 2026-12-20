# Wormy · Garden Quest

[Play on Canadaverse](https://canadaverse.org/games/wormy/) · [Original Wormy by Robert Flack](https://github.com/flackr/wormy)

A garden adventure and multiplayer arena for browsers. No accounts or downloads required. Progress, scores, settings and your solo worm selection stay in the current browser.

![Garden Quest](gfx/garden.webp)

## Solo

Choose **Play** to continue or **Worlds** to start in any of six gardens. Each has ten stages. Collect fruit, build a combo, reach a score or find the portals. Watch the goal at the top of the screen. Computer-controlled worms compete for fruit from stage three.

- Steer with the arrows, WASD, the touch buttons or a swipe. Tap to start straight ahead.
- Hold Space, Shift or Boost to sprint. Release to recharge. Escape or P pauses the game.
- The **Follow** camera tracks your worm. The corner map shows the whole garden, with a white dot for your head. Press **C** or tap the camera to switch to **Board** for a fixed view of the entire island.
- **Reduce motion** locks the 3D camera to Board. **3D graphics** in Settings switches both solo and multiplayer between WebGL 2 and Canvas. Devices without WebGL 2 automatically use Canvas.
- Avoid rocks, the edge, other worms and your tail. In the campaign you have three lives per stage.
- Eat again within four seconds for up to 5× points. Gold fruit is worth 100 base points and three segments. A shield deflects a collision. A magnet attracts nearby fruit for eight seconds.
- The **Worms** menu previews all six skins. Settings include grid lines, sound, music and reduced motion.

| Mode | Rules |
| --- | --- |
| Garden Quest | 60 stages with deterministic maps designed for portrait or landscape play |
| Daily Dash | Two minutes to score on a map seeded by the UTC date and screen orientation |
| Endless | One life. Every 12 fruit advances the garden and increases the challenge |
| Zen Garden | Wraparound edges, automatic recovery and no time limit |

## Friends

Open [Online rooms](https://canadaverse.org/games/wormy/arena.html) for an invite code or public room. **Shared keyboard** runs locally and needs no server after the first successful installation. The original eight layouts rotate with procedurally generated arenas. Reach at least 100 segments and triple the next worm’s length to win.

| Player | Steer | Join or respawn | Power | Leave worm |
| --- | --- | --- | --- | --- |
| 1 | Arrows | Enter | Shift, Ctrl, Num 0 | Backspace |
| 2 | WASD | E | Z or C | Q |
| 3 | IJKL | O | N or period | U |

Yellow seeds boost speed, red burrows, green reverses your worm and blue freezes it. Press R for retro graphics or Escape to exit. Phones have a direction pad and a central action button. These arena controls differ from the solo controls.

Rooms run on a same-origin relay using the original simulation. Players join as guests. There is no voice channel or external Lobby sign-in. A private room is visible to anyone with its link. The relay keeps matches in memory and can keep playing when the room creator leaves.

## Development

Use Node 22.18 or later. The browser client is static and needs no bundler.

```sh
npm ci --prefix relay --ignore-scripts
node --test tests/*.cjs relay/test.cjs
node relay/server.cjs --dev
```

Open [the local game](http://127.0.0.1:19960/). [Relay notes](relay/README.md) describe production hosting. Keep `relay/` out of the public folder. Static-only hosting supports the solo games and shared keyboard. Bump `CACHE_VERSION` in `sw.js` with every client update.

With Playwright and a WebGL 2 capable Chromium installed, run `node tests/browser/graphics.cjs` against that server. Set `BROWSER_CHANNEL` to `msedge` to use Edge. The check exercises both cameras, context loss, the graphics preference, reduced motion, arena rendering and a browser without WebGL.

## Credits

Based on [flackr/wormy](https://github.com/flackr/wormy), distributed under the [MIT license](LICENSE.md). The garden backdrops, interface and collectible art were created with OpenAI image generation. The animated worm, scenery and pickups are procedural meshes. The renderer uses [Three.js r182](https://github.com/mrdoob/three.js/tree/r182) with the MIT license included in [the local bundle](js/three.min.js). Fredoka and Nunito are bundled under their [respective](fonts/fredoka-LICENSE.txt) [OFL licenses](fonts/nunito-LICENSE.txt).
