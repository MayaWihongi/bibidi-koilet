# My Chemical 2000's — Pixel Browser Game

A tiny pixel-art side-runner inspired by the emo/scene era (2000s — 2009s). Made to be run locally in the browser.

Files created in this workspace:
- `index.html` — main page with canvas and HUD
- `css/style.css` — pixelated, moody styling
- `js/game.js` — game logic and pixel rendering


How to run
1. Open `index.html` in a modern browser (Chrome, Firefox, Edge). No server required. Example:

	 - On Linux/macOS: double-click `index.html` or run `xdg-open index.html` in the project folder.
	 - Or start a quick static server in the workspace root (optional):

		 python3 -m http.server 8000

		 then open http://localhost:8000 in your browser.

Controls
- Left / Right arrows or A / D — move
- Z, Up arrow or Space — jump
- X or Enter — dash (destroys enemies if timed)
- R — retry after game over

Poster interactivity
- Hover posters on the wall to see a visual highlight and pointer cursor; click a poster to read more.
- When you're near posters in the room press E to open them.
- For keyboard users: focus posters by pressing Tab (cycles posters) and press Enter to read the focused poster.
- The page includes an aria-live announcer that surfaces interactions to screen-readers.

Poster special screens
- Clicking any of the three wall posters (left, middle, or right) — or focusing one and pressing Enter — opens a full-screen reading overlay with a longer story text and a "Go back" button in the bottom-left area. Press the button (or press Esc) to return to the game.

- The bed is interactive too: stand next to it and press E (or click it) to read a short, personal description.

Design notes
- The game uses a small logical resolution and CSS scaling to keep a chunky pixel look.
- No external assets are required; sprites are drawn procedurally with rectangles.


Music
- The music player has been removed from the project. If you want a bundled royalty-free background track included, tell me which option and I will add a short loop to `assets/music/` and wire it into the title screen.

Custom room images
- The title screen no longer includes options for loading local poster or sheet images — the game uses the built-in abstract posters and flannel sheets.

Enjoy! If you want, I can:
- Add a bundled royalty-free background loop to the repo and wire it to auto-play (with mute toggle).
- Add a proper title screen and music-select menu.
- Add a playlist UI that lets you pick several local files.

Tell me which option you prefer and I'll implement it.
