# Auto Miner online

An idle mine in the spirit of Progress Quest. The crew digs and collects trophies by itself, day and night.

- **The foreman** hires miners and buys tools, so the mine grows with nobody watching.
- **The player** decides what the foreman never does: dig or haul, which specialist to save up for (three bunks, six candidates), and which tunnel to follow every 50 m. Cracking veins and handling gas speeds things up.

## Run it

Needs Node 22.13 or newer and nothing else.

    cd online
    npm start        # http://localhost:3000, saves to online/mines.db
    npm test
    npm run pacing   # how many hours each kind of player takes to reach 300 m
    npm run preview  # build/preview.html: one file, no server, saved in the browser

`PORT` and `DB` change the port and the save file. Set `SECURE_COOKIES=1` when serving over HTTPS.

## How it works

- `public/engine.js` holds all the rules as plain functions. Nothing ticks: a mine stores when it was last updated, and `advance()` jumps from event to event until now. Prices, speeds and texts are at the top.
- `server.js` handles accounts and saves, and is the only one that changes a mine. The browser just asks.
- `public/app.js` draws the mine and counts on between answers.
- `preview-api.js` replaces `public/api.js` in the preview.

Not there yet: password reset, silver and gold layers, ranking. Behind a proxy, the login limit counts everyone as one address and needs adjusting.
