# Woodwork

Football on a carpenter's workbench: jointed wooden dolls, a leather ball and physics that is calculated, not animated.

### [▶ Play it now](https://fazle-rabbi-tusher.github.io/woodwork/)

It runs in the browser on a computer, phone or tablet. There is nothing to install.

[![A shot leaves the boot in front of a crowd of peg dolls](docs/match.jpg)](https://fazle-rabbi-tusher.github.io/woodwork/)

## On a phone or tablet

![The same game on a phone, with a stick on the left and buttons on the right](docs/phone.jpg)

- **Android:** open the link and tap. The game goes full screen and turns sideways by itself.
- **iPhone and iPad:** turn the phone sideways. For full screen, use Share, then *Add to Home Screen*, and open it from there.
- It also plays upright.
- The picture adjusts to the phone. If it still stutters, choose *Settings → Picture → Fast*.

## Controls

| | Keyboard | Touch | Controller |
|---|---|---|---|
| Move | Arrow keys | Left thumb | Left stick |
| Pass. Without the ball: hold to close down | <kbd>S</kbd> | Pass | A |
| Shoot: hold, and let go while the bubble is level. Without the ball: poke | <kbd>D</kbd> | Shoot | B |
| Through ball. Without the ball: slide | <kbd>W</kbd> | Through | Y |
| Lob. Without the ball: switch player | <kbd>A</kbd> | Lob | X |
| Burst | <kbd>Space</kbd> | Burst | RB |
| Pause | <kbd>Esc</kbd> | ❚❚ | Start |

Hold shoot while the ball is in the air to volley it, head it or, facing away from goal, try an overhead kick.

When your goalkeeper has the ball, he waits for you. Point at a team-mate, then press pass to throw it to him or lob to throw it long.

Two can share a keyboard. Player one moves with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> and plays with <kbd>F</kbd> <kbd>G</kbd> <kbd>R</kbd> <kbd>T</kbd> and <kbd>Shift</kbd>; player two has the arrows, <kbd>K</kbd> <kbd>L</kbd> <kbd>O</kbd> <kbd>I</kbd> and the right <kbd>Shift</kbd>. Every key can be changed in the settings.

## What there is to play

- **Kick-off:** four against four, on felt, pine or cork, against one of three opponents.
- **Two at the table:** against a friend, on one keyboard or with controllers.
- **Sawdust Cup:** three rounds, each against a harder wood.
- **Trick shots:** eight of them, from skittles to an overhead kick.
- **Warm-up:** the controls in two minutes.
- **Tinker:** change the ball, the ground, the gravity and the air, and see what happens.

## What is calculated

- The ball: gravity, drag, bend from spin, bounce, sliding that turns into rolling, and what each surface does to it.
- The nets: cloth that catches the ball and stretches.
- The dolls: jointed bodies that tumble when tripped and get up again.
- Letter blocks, tins and skittles: solid bodies that stack, tip over and pass on their momentum.

The game speed is the same on a 30 Hz and a 144 Hz screen.

## Working on it

Needs [Node.js](https://nodejs.org) 22 or newer.

```sh
npm install
npm run dev      # http://localhost:5190, built afresh on every reload
npm test         # physics, goals, passing, ball control and frame-rate tests
npm run bench    # plays computer-against-computer matches and reports how they went
npm run build    # writes dist/, where index.html is the whole game in one file
npm run deploy   # builds and updates the public link
```

| Folder | What is in it |
|---|---|
| `src/physics` | ball, nets, solid bodies |
| `src/doll` | skeleton, movements, tumbling |
| `src/game` | match rules, opponents, camera, replays, game modes |
| `src/render` | tables, light, lens effects |
| `src/audio` | sound effects, crowd and music |
| `src/ui` | menus, scoreboard, touch controls |
| `site` | icons and the picture for shared links |

## Credits

Drawn with [three.js](https://threejs.org) (MIT). Lettering: [Alfa Slab One](https://fontsource.org/fonts/alfa-slab-one) and [Zilla Slab](https://fontsource.org/fonts/zilla-slab) (SIL Open Font License). Their licences are in [credits.txt](https://fazle-rabbi-tusher.github.io/woodwork/credits.txt).

Everything else, from the wood grain to the crowd noise, is made by the game's own code when it starts. It loads no pictures and no recordings.
