# The Kanu Canoe Escape

**Status: complete (version 1.0).** The game is finished. Have fun!

A 2D pixel platformer in your browser. Help Kanu the bear regain his power and get home.

**Play now: https://kanucanoe101.github.io/kanu-canoe-escape/**

This repository holds the game itself: `index.html`, `game.js` and the sprite images. GitHub Pages serves these files directly, so there is no other site or build step in between. To update the game, change the files in this repository. GitHub Pages rebuilds the site by itself in about a minute.

- 13 levels, from deep caves to the mountains, the treetops and the sky nest
- 3 boss fights: Slime King, Boulder Golem and Storm Owl
- Collect 10 coins in a level to make a rainbow gem appear
- Double jump, duck (hold to drop), dash, and lightning bolts from lanterns
- Share button on the title screen and on the end board
- Levels screen: pick any level you have cleared and practice it. Practice runs do not change your save or your best time.
- Best time on the title screen, the time and best time on the pause screen, and an optional Run Timer during play (in Options)
- Install it on your home screen; after the first visit it also opens without the internet

## Controls

- A/D or arrow keys: move
- Space: jump (press again for a double jump)
- S or down: duck (hold on a ledge to drop through)
- Shift: dash
- F: lightning bolt (after you take a lantern)
- Esc or P: pause
- Menus also work with the mouse or touch

## Files

- `index.html`: the page
- `game.js`: the whole game
- `kanu_*.png`, `boss_*.png`: Kanu's sprites and the boss pictures
- `card.png`, `favicon.png`: the link preview picture and the browser tab icon
- `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`: the home screen icon and the list of files kept for offline play
