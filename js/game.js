      // Simple pixel-art emo-era side runner
(() => {
  const canvas = document.getElementById('game');
  // make canvas focusable for keyboard navigation
  canvas.tabIndex = 0;
  const scoreEl = document.getElementById('score');
  const livesEl = document.getElementById('lives');

  // Logical resolution (small -> pixel feel)
  const W = 160;
  const H = 90;
  const SCALE = 4; // final canvas size = W*SCALE x H*SCALE (restored)

  canvas.width = W;
  canvas.height = H;
  canvas.style.width = (W * SCALE) + 'px';
  canvas.style.height = (H * SCALE) + 'px';

  const ctx = canvas.getContext('2d');
  // disable smoothing so scaled canvas renders crisply (original pixel look)
  ctx.imageSmoothingEnabled = false;

  // Spritesheet support: try to load the user-provided sheet.
  // The code will fall back to the procedural pixel sprite if the image isn't present or fails to load.
  let spriteSheet = new Image();
  let spriteLoaded = false;
  // detected frame metrics (filled when image loads)
  let SHEET_FRAME_W = 0;
  let SHEET_FRAME_H = 0;
  let SHEET_VARIANTS = 1;
  let SHEET_ROWS = 1; // e.g. row 0 idle, row 1 walk
  spriteSheet.onload = () => {
    spriteLoaded = true;
    // Try to auto-slice frames by scanning for transparent gutters.
    const imgW = spriteSheet.naturalWidth;
    const imgH = spriteSheet.naturalHeight;
    try{
      const off = document.createElement('canvas');
      off.width = imgW; off.height = imgH;
      const ox = off.getContext('2d');
      ox.clearRect(0,0,imgW,imgH);
      ox.drawImage(spriteSheet, 0, 0);
      const data = ox.getImageData(0,0,imgW,imgH).data;
      // detect columns that contain any opaque pixel
      const colHas = new Array(imgW).fill(false);
      for(let x=0;x<imgW;x++){
        for(let y=0;y<imgH;y++){
          const i = (y * imgW + x) * 4 + 3; // alpha channel
          if(data[i] > 8){ colHas[x] = true; break; }
        }
      }
      // derive column segments
      const colSegments = [];
      let inSeg = false; let segStart = 0;
      for(let x=0;x<imgW;x++){
        if(colHas[x]){
          if(!inSeg){ inSeg = true; segStart = x; }
        } else {
          if(inSeg){ inSeg = false; colSegments.push({x:segStart, w: x - segStart}); }
        }
      }
      if(inSeg){ colSegments.push({x:segStart, w: imgW - segStart}); }

      // detect rows similarly
      const rowHas = new Array(imgH).fill(false);
      for(let y=0;y<imgH;y++){
        for(let x=0;x<imgW;x++){
          const i = (y * imgW + x) * 4 + 3;
          if(data[i] > 8){ rowHas[y] = true; break; }
        }
      }
      const rowSegments = [];
      inSeg = false; let rowStart = 0;
      for(let y=0;y<imgH;y++){
        if(rowHas[y]){
          if(!inSeg){ inSeg = true; rowStart = y; }
        } else {
          if(inSeg){ inSeg = false; rowSegments.push({y:rowStart, h: y - rowStart}); }
        }
      }
      if(inSeg){ rowSegments.push({y:rowStart, h: imgH - rowStart}); }

      if(colSegments.length > 0 && rowSegments.length > 0){
        // choose average widths/heights from detected segments
        const avgW = Math.max(1, Math.round(colSegments.reduce((s,sn)=>s+sn.w,0)/colSegments.length));
        const avgH = Math.max(1, Math.round(rowSegments.reduce((s,sn)=>s+sn.h,0)/rowSegments.length));
        SHEET_FRAME_W = avgW;
        SHEET_FRAME_H = avgH;
        SHEET_VARIANTS = colSegments.length;
        SHEET_ROWS = rowSegments.length;
        console.info('Auto-sliced spritesheet', spriteSheet.src, 'cols', SHEET_VARIANTS, 'rows', SHEET_ROWS, 'frame', SHEET_FRAME_W + 'x' + SHEET_FRAME_H);
      } else {
        // fallback to previous heuristic: try square frames with up to 2 rows
        if(imgH % 2 === 0){ SHEET_ROWS = 2; SHEET_FRAME_H = Math.floor(imgH / 2); SHEET_FRAME_W = SHEET_FRAME_H; SHEET_VARIANTS = Math.max(1, Math.floor(imgW / SHEET_FRAME_W)); }
        else { SHEET_ROWS = 1; SHEET_FRAME_H = imgH; SHEET_FRAME_W = imgH; SHEET_VARIANTS = Math.max(1, Math.floor(imgW / SHEET_FRAME_W)); }
        console.info('Fallback sheet detection', spriteSheet.src, 'frame', SHEET_FRAME_W + 'x' + SHEET_FRAME_H, 'variants', SHEET_VARIANTS, 'rows', SHEET_ROWS);
      }
    } catch(ex){
      // any error: fallback
      spriteLoaded = false;
      console.warn('Error analyzing spritesheet:', ex);
    }
  };
  spriteSheet.onerror = () => { spriteLoaded = false; console.warn('Failed to load spritesheet at', spriteSheet.src); };
  // disabled: no spritesheet will be loaded (IMAGES folder removed)
  spriteSheet.src = '';
  spriteLoaded = false;

  // Also try to load a single-frame pixel character image (preferred if present)
  let pixelCharImg = new Image();
  let pixelCharLoaded = false;
  let pixelCharCanvas = null; // processed canvas with background removed
  let pixelCharProcessed = false;
  pixelCharImg.onload = () => {
    pixelCharLoaded = true;
    try{
      const w = pixelCharImg.naturalWidth || 1;
      const h = pixelCharImg.naturalHeight || 1;
      const off = document.createElement('canvas'); off.width = w; off.height = h;
      const ox = off.getContext('2d');
      ox.drawImage(pixelCharImg, 0, 0);
      const id = ox.getImageData(0,0,w,h);
      const data = id.data;
      // estimate background color by sampling corners and edges
      function samplePixel(x,y){ const i = (y*w + x) * 4; return [data[i], data[i+1], data[i+2], data[i+3]]; }
      const samples = [];
      samples.push(samplePixel(0,0)); samples.push(samplePixel(w-1,0)); samples.push(samplePixel(0,h-1)); samples.push(samplePixel(w-1,h-1));
      // average RGB of samples (ignore fully transparent)
      let ar=0,ag=0,ab=0,ac=0;
      for(const s of samples){ if(s[3] > 8){ ar += s[0]; ag += s[1]; ab += s[2]; ac++; } }
      if(ac === 0){ ar = ag = ab = 255; ac = 1; }
      ar = Math.round(ar / ac); ag = Math.round(ag / ac); ab = Math.round(ab / ac);
      // color-key: make pixels close to bg color transparent
      const tol = 48; // tolerance
      for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
          const i = (y*w + x) * 4;
          const r = data[i], g = data[i+1], b = data[i+2], a = data[i+3];
          if(a < 16) continue; // already transparent
          const dr = r - ar, dg = g - ag, db = b - ab;
          const dist2 = dr*dr + dg*dg + db*db;
          if(dist2 <= (tol*tol)){
            data[i+3] = 0; // make transparent
          }
        }
      }
      ox.putImageData(id, 0, 0);
      pixelCharCanvas = off;
      pixelCharProcessed = true;
      console.info('Pixel character processed and background removed:', pixelCharImg.src);
    }catch(err){ console.warn('Failed to process pixel character image:', err); pixelCharProcessed = false; }
  };
  pixelCharImg.onerror = () => { pixelCharLoaded = false; };
  // disabled: not loading pixel character image (IMAGES folder removed)
  pixelCharImg.src = '';
  pixelCharLoaded = false;

  // Game state
  let keys = {};
  let score = 0;
  let lives = 3;
  let elapsed = 0;

  // World and player (top-down open room)
  // Make the room smaller to match request
  const WORLD_W = 140;
  const WORLD_H = 100;

  // Player (top-down)
  const player = {
    x: 80,
    y: 80,
    w: 8,
    h: 10,
    vx: 0,
    vy: 0,
    speed: 0.9,
    variant: 'girl', // 'girl' or 'boy'
    dir: 'down', // 'up','down','left','right'
    walkAnim: 0
    ,spriteCol: 0
  };

  // Entities: collectibles (mixtapes) and static obstacles
  let items = [];
  let obstacles = [];

  // music player removed

  // Title screen elements (visible file picker & start button)
  const titleScreen = document.getElementById('title-screen');
  const startButton = document.getElementById('start-button');
  let gameStarted = false;
  

  // Character selection (title screen radios)
  const charRadios = document.getElementsByName('character');
  function applySelectedVariant(){
    for(const r of charRadios){ if(r.checked){ player.variant = r.value; break; } }
    // map variant string to a sprite column index (0-based). If you add more radio options,
    // extend this mapping to pick the correct column in your spritesheet.
    switch(player.variant){
      case 'girl': player.spriteCol = 0; break;
      case 'boy': player.spriteCol = 1; break;
      default: player.spriteCol = 0; break;
    }
  }
  // apply changes when user selects on the title screen
  for(const r of charRadios){ r.addEventListener('change', applySelectedVariant); }
  applySelectedVariant();

  // cycle variants with C key
  window.addEventListener('keydown', e=>{
    if(e.key.toLowerCase() === 'c'){
      // find current index and toggle
      const vals = Array.from(charRadios).map(r=>r.value);
      const idx = vals.indexOf(player.variant);
      const next = vals[(idx+1) % vals.length];
      for(const r of charRadios){ r.checked = (r.value === next); }
      applySelectedVariant();
    }
  });

  // mouse move -> detect hover over posters (so we can show a pointer cursor and preview highlight)
  canvas.addEventListener('mousemove', e => {
    const rect = canvas.getBoundingClientRect();
    const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const cy = (e.clientY - rect.top) * (canvas.height / rect.height);
    const camX = Math.max(0, Math.min(WORLD_W - W, Math.floor(player.x - W/2)));
    const camY = Math.max(0, Math.min(WORLD_H - H, Math.floor(player.y - H/2)));
    const worldX = camX + cx;
    const worldY = camY + cy;
    let found = null;
    for(let i=0;i<posters.length;i++){
      const p = posters[i];
      const pr = { x: p.x - 4, y: p.y + p.h, w: p.w + 8, h: 22 };
      if(worldX >= pr.x && worldX <= pr.x + pr.w && worldY >= pr.y && worldY <= pr.y + pr.h){ found = i; break; }
    }
    if(found !== hoverPoster){ hoverPoster = found; canvas.style.cursor = found !== null ? 'pointer' : 'default'; }
  });
  canvas.addEventListener('mouseleave', () => { hoverPoster = null; canvas.style.cursor = 'default'; });

  // allow clicking posters on the canvas to interact (maps screen -> world coords)
  canvas.addEventListener('click', e=>{
    // don't interact with the canvas when the fullscreen overlay is open
    if(overlayOpen){ return; }
    // if a dialog is open, clicking anywhere will close it (mirrors pressing E)
    if(dialogOpen){ dialogOpen = false; dialogText = ''; announce('Closed poster dialog'); return; }

    // compute camera same as drawScene
    const camX = Math.max(0, Math.min(WORLD_W - W, Math.floor(player.x - W/2)));
    const camY = Math.max(0, Math.min(WORLD_H - H, Math.floor(player.y - H/2)));
    const rect = canvas.getBoundingClientRect();
    const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const cy = (e.clientY - rect.top) * (canvas.height / rect.height);
    const worldX = camX + cx;
    const worldY = camY + cy;
    // check posters using the same forgiving interaction zone used for keyboard
    for(let i=0;i<posters.length;i++){
      const p = posters[i];
      const pr = { x: p.x - 4, y: p.y + p.h, w: p.w + 8, h: 22 };
      if(worldX >= pr.x && worldX <= pr.x + pr.w && worldY >= pr.y && worldY <= pr.y + pr.h){
        // open the poster dialog (same logic as pressing E)
        if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        if(p.id === 'three'){
          // the left poster opens the fullscreen overlay with the requested text
          openPosterOverlay("Three Cheers for Sweet Revenge is a hardcorealbum by the band My Chemical Romance. the story of a man and a woman who are separated by death in a gunfight and he goes to hell only to realize by the devil telling him that she's still alive. The devil says he can be with her again if he brings the devil the souls of a thousand evil men and the man agrees to do it, and so the devil hands him a gun. pretty hardcore");
          // mark as read + announce like other posters
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else if(p.id === 'infinity'){
          // middle poster: open fullscreen overlay with the user's requested copy
          openPosterOverlay("Infinity On High is an album by the band Fall Out Boy. Your favorite band.  it is considered a progression in their musical style that deals with the themes of fame, creativity, and societal pressure. While it doesn't have a single overarching narrative, the album is more cohesive and ambitious than their earlier work, moving away from a pure emo/pop-punk sound and incorporating wider musical influences. The album's title comes from a letter written by Vincent van Gogh about his renewed health and its effect on his art. May not be REALLY emo but the emos digged it.");
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else if(p.id === 'fever'){
          // right poster: open fullscreen overlay with requested text (same interaction as left poster)
          openPosterOverlay("A Fever You Cant Sweat Out is by the band Panic! at the disco. The album follows a character's journey, from his actions at a wedding to his ultimate bitter satisfaction as he watches two people, whom he manipulated, fall apart. Ryan Ross, the guitarist and song writer wrote it based off real things in his life. Really good album. You saw it 2006 in denver");
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else dialogText = '';
        // mark this poster as the focused poster for keyboard users and announce it
        focusedPoster = i;
        // If we opened the fullscreen overlay, the overlay function already announces and handles focus.
        if(overlayOpen){ return; }
        announce('Opened poster: ' + (p.id || ('poster ' + (i+1))));
        dialogOpen = true;
        return;
      }
    }
    // allow clicking the bed (find a bed obstacle under the click)
    for(const o of obstacles){
      if(o.name === 'bed'){
        const bx = o.x, by = o.y, bw = o.w, bh = o.h;
        if(worldX >= bx && worldX <= bx + bw && worldY >= by && worldY <= by + bh){
          // open overlay for bed
          openPosterOverlay("Your bed. you best friend. you eyeliner stains the pillow since youve cried on it several times. you spend your time on here while on MySpace, Tumblr, Watching Youtube or watching band videos.");
          announce('Opened bed: your bed');
          return;
        }
      }
    }
  });

  // poster/sheet file inputs removed; placeholders and flannel are used


  // Start button: hide title screen and begin game updates
  startButton.addEventListener('click', ()=>{
    if(titleScreen) titleScreen.style.display = 'none';
    gameStarted = true;
    // focus the canvas for immediate keyboard play
    canvas.focus();
  });

  // allow Enter or Space to start the game from the title screen (keyboard-friendly)
  window.addEventListener('keydown', e => {
    if(gameStarted) return;
    if(!titleScreen) return;
    if(e.key === 'Enter' || e.key === ' '){
      e.preventDefault();
      if(startButton){ startButton.click(); }
    }
  });

  // sample items spawn (mixtapes) placed in the room
  function placeInitialItems(){
    // No loose items on the floor — keep the room tidy. Player can still interact with posters and door.
    items = [];
  }

  // define some basic obstacles (bed, desk, dresser)
  function placeObstacles(){
    // create perimeter walls first so they block leaving the room
    // We'll add a door in the left wall by splitting the left wall into two segments
    const doorY = Math.max(32, WORLD_H - 40); // near the bottom of the left wall
    const doorH = 28;
    obstacles = [
      {x:0, y:0, w:WORLD_W, h:6, name:'wall'}, // top wall
      // left wall split: top portion
      {x:0, y:0, w:6, h:doorY, name:'wall'}, // left wall top
      // door goes here (interactable)
  {x:0, y:doorY, w:6, h:doorH, name:'door', openProgress:0, targetOpen:0}, // left door (animated)
      // left wall bottom portion
      {x:0, y:doorY + doorH, w:6, h:WORLD_H - (doorY + doorH), name:'wall'}, // left wall bottom
      {x:WORLD_W-6, y:0, w:6, h:WORLD_H, name:'wall'}, // right wall
      {x:0, y:WORLD_H-6, w:WORLD_W, h:6, name:'wall'}, // bottom wall
      // then furniture
      {x:6, y:28, w:44, h:10, name:'bed'} // bed on left (kept)
    ];
    // add poster-blocks so posters act as solid objects (player can't pass through)
    obstacles.push({x:12, y:4, w:20, h:14, name:'poster-block'});
    obstacles.push({x:66, y:4, w:20, h:14, name:'poster-block'});
    obstacles.push({x:110, y:4, w:20, h:14, name:'poster-block'});
  }

  // Input
  window.addEventListener('keydown', e=>{ keys[e.key.toLowerCase()]=true; });
  window.addEventListener('keyup', e=>{ keys[e.key.toLowerCase()]=false; });

  // poster interaction zones (world coordinates)
  const posters = [
    // smaller posters to match request
    {x:12, y:4, w:20, h:14, id:'three', read:false},
    {x:66, y:4, w:20, h:14, id:'infinity', read:false},
    {x:110, y:4, w:20, h:14, id:'fever', read:false}
  ];

  // hover/focus state for poster interactivity (mouse & keyboard)
  let hoverPoster = null;      // index of poster under mouse pointer
  let focusedPoster = null;    // index of poster focused via keyboard

  // accessible announcer (aria-live region) — scripts update this to notify screen readers
  const announcer = document.getElementById('a11y-announcer');
  function announce(msg){ if(announcer) announcer.textContent = msg || ' '; }
  // poster overlay elements (added in HTML)
  const posterOverlay = document.getElementById('poster-overlay');
  const posterOverlayText = document.getElementById('poster-overlay-text');
  const posterOverlayGoBack = document.getElementById('poster-overlay-go-back');
  function openPosterOverlay(text){
    overlayText = text || '';
    overlayOpen = true;
    if(posterOverlay){ posterOverlay.setAttribute('aria-hidden','false'); }
    if(posterOverlayText){ posterOverlayText.textContent = overlayText; }
    announce('Opened poster screen');
    if(posterOverlayGoBack){ setTimeout(()=>posterOverlayGoBack.focus(), 10); }
  }

  function closePosterOverlay(){
    overlayOpen = false; overlayText = '';
    if(posterOverlay){ posterOverlay.setAttribute('aria-hidden','true'); }
    if(posterOverlayText){ posterOverlayText.textContent = ''; }
    announce('Closed poster screen');
    canvas.focus();
  }

  // wire up overlay go-back button
  if(posterOverlayGoBack){ posterOverlayGoBack.addEventListener('click', ()=>{ closePosterOverlay(); }); }

  // windows (for light patches) - placed on the top wall (world coords)
  // Smaller windows but stronger light so the room stays bright
  const windows = [
    {x:34, y:2, w:12, h:6},
    {x:104, y:2, w:14, h:6}
  ];

  // dialog / interaction state
  let currentPoster = null; // index into posters when player is in range
  let currentDoor = null; // index into obstacles for door when nearby
  let currentBed = null; // index into obstacles for bed when nearby
  let dialogOpen = false;
  let dialogText = '';
  // fullscreen overlay for the special left-poster reading screen
  let overlayOpen = false;
  let overlayText = '';
  let message = '';
  let messageTimer = 0;
  let outside = false; // true when player has gone through the door to outside area

  // simple axis-aligned collision resolution
  function movePlayer(dx, dy){
    // horizontal
    if(dx !== 0){
      let nx = player.x + dx;
      const rect = {x:nx, y:player.y, w:player.w, h:player.h};
      let blocked = false;
      for(const o of obstacles){
        // doors don't block movement when mostly open
        if(o.name === 'door' && (o.openProgress && o.openProgress > 0.5)) continue;
        if(rectOverlap(rect,o)){ blocked = true; break; }
      }
      if(!blocked) player.x = nx;
    }
    // vertical
    if(dy !== 0){
      let ny = player.y + dy;
      const rect = {x:player.x, y:ny, w:player.w, h:player.h};
      let blocked = false;
      for(const o of obstacles){
        // doors don't block movement when mostly open
        if(o.name === 'door' && (o.openProgress && o.openProgress > 0.5)) continue;
        if(rectOverlap(rect,o)){ blocked = true; break; }
      }
      if(!blocked) player.y = ny;
    }
  }

  function update(dt){
    elapsed += dt;
    // movement input (WASD / arrows)
    let mx = 0, my = 0;
    if(keys['arrowleft'] || keys['a']) mx -= 1;
    if(keys['arrowright'] || keys['d']) mx += 1;
    if(keys['arrowup'] || keys['w']) my -= 1;
    if(keys['arrowdown'] || keys['s']) my += 1;

    if(mx !== 0 || my !== 0){
      // normalize diagonal
      const inv = 1 / Math.sqrt(mx*mx + my*my);
      const speed = player.speed * (dt / 16);
      const dx = mx * speed * inv;
      const dy = my * speed * inv;
      movePlayer(dx, dy);
      // direction for sprite
      if(Math.abs(dx) > Math.abs(dy)) player.dir = dx > 0 ? 'right' : 'left';
      else player.dir = dy > 0 ? 'down' : 'up';
      player.walkAnim = (player.walkAnim + 1) % 20;
    } else {
      player.walkAnim = 0;
    }

    // collect items
    for(let i = items.length-1; i>=0; i--){
      if(rectOverlap(player, items[i])){ items.splice(i,1); score += 5; }
    }

    // check proximity to posters -- use a forgiving area directly in front (below) each poster
    currentPoster = null;
    for(let i=0;i<posters.length;i++){
      const p = posters[i];
      // interaction zone: a rectangle slightly wider than the poster, positioned below it
      const pr = { x: p.x - 4, y: p.y + p.h, w: p.w + 8, h: 22 };
      if(rectOverlap(player, pr)) { currentPoster = i; break; }
    }

    // check proximity to door (find obstacle named 'door')
    currentDoor = null;
    for(let i=0;i<obstacles.length;i++){
      const o = obstacles[i];
      if(o.name === 'door'){
        // expand door area slightly so the player can stand near it to interact
        const hit = {x: o.x - 6, y: o.y - 6, w: o.w + 12, h: o.h + 12};
        if(rectOverlap(player, hit)){ currentDoor = i; break; }
      }

      // check proximity to bed (allow E interaction when standing near)
      currentBed = null;
      for(let i=0;i<obstacles.length;i++){
        const o = obstacles[i];
        if(o.name === 'bed'){
          // expand area slightly so it's easy to interact
          const hit = { x: o.x - 6, y: o.y - 6, w: o.w + 12, h: o.h + 12 };
          if(rectOverlap(player, hit)){ currentBed = i; break; }
        }
      }
    }

    // animate doors: approach targetOpen smoothly
    for(const o of obstacles){
      if(o.name === 'door'){
        // ensure properties exist
        o.openProgress = o.openProgress || 0;
        o.targetOpen = o.targetOpen || 0;
        // smooth step towards target using time delta
        // dt is in ms; use a soft time constant around 150ms
        const t = Math.min(1, dt / 150);
        o.openProgress += (o.targetOpen - o.openProgress) * t;
        // keep a convenience boolean updated
        o.open = o.openProgress > 0.5;
      }
    }

    // if a door is open and player moves past the door's x, treat it as stepping outside
    if(!outside){
      for(const o of obstacles){
        if(o.name === 'door' && (o.openProgress || 0) > 0.5){
          // player's right edge must be left of the door x to be outside
          if(player.x + player.w < o.x + 1){ enterOutside(); break; }
        }
      }
    }

    // show temporary message when all mixtapes collected
    const totalMixtapes = 3;
    const collected = Math.floor(score/5);
    if(collected >= totalMixtapes && message === ''){ message = 'Quest complete: You collected all mixtapes!'; messageTimer = 240; }
    if(messageTimer>0){ messageTimer--; if(messageTimer===0) message=''; }

    // update HUD
    scoreEl.textContent = 'Score: ' + score;
    livesEl.textContent = 'Lives: ' + lives;
  }

  function rectOverlap(a,b){
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // handle interaction key separately so presses trigger once
  window.addEventListener('keydown', e=>{
    // quick escape support for the poster overlay
    if(e.key === 'Escape' && overlayOpen){ closePosterOverlay(); return; }
    const k = e.key.toLowerCase();
    if(k === 'e'){
      // if dialog open, close it
      if(dialogOpen){ dialogOpen = false; dialogText = ''; announce('Closed poster dialog'); }
      else if(currentPoster !== null){
        // open dialog for that poster
        const p = posters[currentPoster];
        // reward or flag as read on first open
        if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        if(p.id === 'three'){
          // left poster opens the fullscreen overlay
          openPosterOverlay("Three Cheers for Sweet Revenge is a hardcorealbum by the band My Chemical Romance. the story of a man and a woman who are separated by death in a gunfight and he goes to hell only to realize by the devil telling him that she's still alive. The devil says he can be with her again if he brings the devil the souls of a thousand evil men and the man agrees to do it, and so the devil hands him a gun. pretty hardcore");
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else if(p.id === 'infinity'){
          // middle poster (keyboard): open fullscreen overlay
          openPosterOverlay("Infinity On High is an album by the band Fall Out Boy. Your favorite band.  it is considered a progression in their musical style that deals with the themes of fame, creativity, and societal pressure. While it doesn't have a single overarching narrative, the album is more cohesive and ambitious than their earlier work, moving away from a pure emo/pop-punk sound and incorporating wider musical influences. The album's title comes from a letter written by Vincent van Gogh about his renewed health and its effect on his art. May not be REALLY emo but the emos digged it.");
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else if(p.id === 'fever'){
          // right poster: open fullscreen overlay with requested text (same interaction as left poster)
          openPosterOverlay("A Fever You Cant Sweat Out is by the band Panic! at the disco. The album follows a character's journey, from his actions at a wedding to his ultimate bitter satisfaction as he watches two people, whom he manipulated, fall apart. Ryan Ross, the guitarist and song writer wrote it based off real things in his life. Really good album. You saw it 2006 in denver");
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else dialogText = '';
        if(overlayOpen){
          // overlay already opened (left poster) — don't also open the small dialog
        } else { dialogOpen = true; announce('Opened poster: ' + (p.id || ('poster ' + (currentPoster+1)))); }
      }
      else if(currentBed !== null){
        // bed interaction opens overlay with bed text
        const b = obstacles[currentBed];
        openPosterOverlay("Your bed. you best friend. you eyeliner stains the pillow since youve cried on it several times. you spend your time on here while on MySpace, Tumblr, Watching Youtube or watching band videos.");
      }
      else if(currentBed !== null){
        const prompt = 'Press E to check bed';
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(px-12, py-12, 48, 10);
        ctx.fillStyle = '#fff'; ctx.font='6px sans-serif'; ctx.textAlign='left'; ctx.fillText(prompt, px-10, py-5);
      }
      else if(currentDoor !== null){
        // toggle the door target (animate instead of instant flip)
        const d = obstacles[currentDoor];
        d.targetOpen = (d.targetOpen && d.targetOpen > 0.5) ? 0 : 1;
        if(d.targetOpen === 1){ message = 'You open the door.'; messageTimer = 160; announce('You open the door.'); }
        else { message = 'You close the door.'; messageTimer = 120; announce('You close the door.'); }
      }
    }

    // keyboard focus navigation: Tab cycles posters, Enter opens the focused poster
    if(e.key === 'Tab'){
      e.preventDefault();
      if(posters.length === 0) return;
      if(focusedPoster === null) focusedPoster = 0;
      else { focusedPoster = (focusedPoster + (e.shiftKey ? -1 : 1) + posters.length) % posters.length; }
      announce('Poster focused: ' + (posters[focusedPoster].id || ('poster ' + (focusedPoster+1))));
    }

    if(e.key === 'Enter'){
      if(focusedPoster !== null){
        const p = posters[focusedPoster];
        if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        if(p.id === 'three'){
          // left poster opens fullscreen overlay on Enter
          openPosterOverlay("Three Cheers for Sweet Revenge is a hardcorealbum by the band My Chemical Romance. the story of a man and a woman who are separated by death in a gunfight and he goes to hell only to realize by the devil telling him that she's still alive. The devil says he can be with her again if he brings the devil the souls of a thousand evil men and the man agrees to do it, and so the devil hands him a gun. pretty hardcore");
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else if(p.id === 'infinity'){
          // middle poster (Enter on focus) opens overlay too
          openPosterOverlay("Infinity On High is an album by the band Fall Out Boy. Your favorite band.  it is considered a progression in their musical style that deals with the themes of fame, creativity, and societal pressure. While it doesn't have a single overarching narrative, the album is more cohesive and ambitious than their earlier work, moving away from a pure emo/pop-punk sound and incorporating wider musical influences. The album's title comes from a letter written by Vincent van Gogh about his renewed health and its effect on his art. May not be REALLY emo but the emos digged it.");
          if(!p.read){ p.read = true; score += 1; message = 'You examine the poster.'; messageTimer = 120; }
        } else if(p.id === 'fever'){
          dialogText = "A Fever You Can't Sweat Out is by the band Panic! At the disco released in 2005. This reveals personal experiences from Ryan Ross's life — like his breakup and his father's alcoholism. the story is sad, but good music none the less";
        } else dialogText = '';
        if(overlayOpen){
          // overlay handled above
        } else { dialogOpen = true; announce('Opened poster: ' + (p.id || ('poster ' + (focusedPoster+1)))); }
      }
    }

    // helper: transition to an outside scene (simple mode swap)
    function enterOutside(){
      if(outside) return;
      outside = true;
      // place a simple outside layout: wide open ground, a bench and a fence
      obstacles = [
        {x:0, y:WORLD_H-12, w:WORLD_W, h:12, name:'ground'},
        {x:WORLD_W-6, y:0, w:6, h:WORLD_H, name:'wall'},
        // keep the door obstacle so player can go back in (position it near left edge)
        {x:0, y:WORLD_H-40, w:6, h:28, name:'door', openProgress:1, targetOpen:1}
      ];
      items = [];
      message = 'You step outside into the parking lot.'; messageTimer = 240;
      // nudge the player to the right of the door so they're clearly outside
      player.x = 14; player.y = WORLD_H - 50;
    }
  });

  // Pixel-drawing helpers
  function pxRect(x,y,w,h,color){
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function drawScene(){
    // clear
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0,0,W,H);

    // camera follows player
    const camX = Math.max(0, Math.min(WORLD_W - W, Math.floor(player.x - W/2)));
    const camY = Math.max(0, Math.min(WORLD_H - H, Math.floor(player.y - H/2)));

    // draw floor / background
    if(outside){
      // simple sky + ground for outside
      ctx.fillStyle = '#7fb5e6'; ctx.fillRect(0,0,W,H);
      ctx.fillStyle = '#e6d8b8'; ctx.fillRect(0, H-28, W, 28);
    } else {
      // interior carpet
        ctx.fillStyle = '#232121'; // slightly brighter for ambient light
        ctx.fillRect(0,0,W,H);

        // subtle ambient light (soft radial slightly top-centered)
        const ambG = ctx.createRadialGradient(W*0.5, H*0.25, 8, W*0.5, H*0.25, Math.max(W,H));
        ambG.addColorStop(0, 'rgba(255,240,210,0.06)');
        ambG.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ambG;
        ctx.fillRect(0,0,W,H);
        // draw a red rug in the center of the room (world-space -> camera)
        // choose a rug size that's noticeable but not huge
        const rugW = 40; // world units
        const rugH = 18; // world units
        const rugX = Math.round((WORLD_W/2) - rugW/2) - camX;
        const rugY = Math.round((WORLD_H/2) - rugH/2) - camY;
        // rug base
        pxRect(rugX, rugY, rugW, rugH, '#8b1f1f');
        // inner lighter patch to make it look like a rug
        pxRect(rugX+2, rugY+2, Math.max(1, rugW-4), Math.max(1, rugH-4), '#b33b3b');
        // subtle border
        ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.strokeRect(rugX, rugY, rugW, rugH);
    }

    // draw obstacles (world -> screen)
    for(const o of obstacles){
      const sx = Math.round(o.x - camX);
      const sy = Math.round(o.y - camY);
      // walls (room barrier)
      if(o.name === 'wall'){
        // wall fill and inner trim
        pxRect(sx, sy, o.w, o.h, '#0f0f0f');
        ctx.strokeStyle = '#2a2a2a';
        ctx.strokeRect(sx, sy, o.w, o.h);
      }
      else if(o.name === 'door'){
        // draw door with a swing animation: rotate around hinge at left wall
        // compute hinge in screen coords (hinge at left edge, vertically centered)
        const hingeX = Math.round(o.x - camX);
        const hingeY = Math.round(o.y - camY + o.h/2);
        // angle goes from 0 (closed) to -90deg (open into room)
        const angle = - (o.openProgress || 0) * (Math.PI/2);
        ctx.save();
        ctx.translate(hingeX, hingeY);
        ctx.rotate(angle);
        // draw door rect with top-left at (0, -o.h/2)
        ctx.fillStyle = '#5b3a2e';
        ctx.fillRect(0, Math.round(-o.h/2), Math.round(o.w), Math.round(o.h));
        // knob in local coordinates (rotates with door)
        ctx.fillStyle = '#e6c079';
        ctx.fillRect(Math.round(o.w - 2), Math.round(-1), 1, 1);
        // outline
        ctx.strokeStyle = '#2a2a2a'; ctx.strokeRect(0, Math.round(-o.h/2), Math.round(o.w), Math.round(o.h));
        ctx.restore();
        // subtle floor highlight when mostly open
        if((o.openProgress || 0) > 0.1){ ctx.fillStyle = 'rgba(255,240,200,' + (0.04 * (o.openProgress || 0)) + ')'; ctx.fillRect(Math.round(o.x - camX), Math.round(o.y - camY + o.h), Math.round(o.w), 12); }
      }
      // bed (more detailed: headboard, mattress, pillow, blanket, legs)
      else if(o.name === 'bed'){
        // headboard (slightly above bed rect)
        pxRect(sx, sy-3, o.w, 3, '#3b2929');
        // bed frame
        pxRect(sx, sy, o.w, o.h, '#2a2222');
        // mattress (light color)
        pxRect(sx+2, sy+2, o.w-4, o.h-6, '#efe7e2');
        // pillow at the head (left side)
        pxRect(sx+4, sy+3, 12, 4, '#f7f7f7');
        ctx.strokeStyle = '#d6cfc9'; ctx.strokeRect(sx+4, sy+3, 12, 4);
        // blanket covering right side with a flannel-like pattern
        const blanketX = sx + Math.floor(o.w/3);
        const blanketW = Math.max(6, o.w - (blanketX - sx) - 4);
        pxRect(blanketX, sy+4, blanketW, Math.max(1, o.h-8), '#b02a2a');
        // subtle stripes on blanket
        for(let yy=0; yy<Math.max(1, o.h-8); yy+=3){
          pxRect(blanketX+2, sy+4+yy, Math.max(2, blanketW-4), 1, '#2b0b0b');
        }
        // small bed legs
        pxRect(sx+2, sy+o.h-2, 3, 2, '#1b1512');
        pxRect(sx+o.w-5, sy+o.h-2, 3, 2, '#1b1512');
      } else if(o.name === 'desk'){
        pxRect(sx, sy, o.w, o.h, '#3b2f2f');
        // monitor
        pxRect(sx+6, sy+2, 18, 8, '#0a0a0a');
      } else if(o.name === 'dresser'){
        pxRect(sx, sy, o.w, o.h, '#34221f');
        pxRect(sx+4, sy+4, o.w-8, 2, '#4b3a36');
      } else if(o.name === 'ground'){
        pxRect(sx, sy, o.w, o.h, '#cfc6a8');
        ctx.strokeStyle = '#b6ac8a'; ctx.strokeRect(sx, sy, o.w, o.h);
      } else {
        pxRect(sx, sy, o.w, o.h, '#333');
      }
    }

    // draw windows and light patches (top wall)
    for(const w of windows){
      const wx = Math.round(w.x - camX);
      const wy = Math.round(w.y - camY);
      // window frame
      pxRect(wx, wy, w.w, w.h, '#dcecff');
      // glass panes - simple two-by-one split
      pxRect(wx+2, wy+2, Math.max(2, Math.floor((w.w-6)/2)), w.h-4, '#9fd3ff');
      pxRect(wx+4 + Math.floor((w.w-6)/2), wy+2, Math.max(2, Math.floor((w.w-6)/2)), w.h-4, '#bfe9ff');
      // subtle window sill / trim
      ctx.strokeStyle = '#9aa6b2'; ctx.strokeRect(wx, wy, w.w, w.h);

        // cast a soft radial light patch on the floor beneath the window
        const centerX = Math.round(w.x + w.w/2 - camX);
        const centerY = Math.round(w.y + w.h + 6 - camY);
        // increase radius and intensity so smaller windows still produce noticeable light
        const radius = Math.round(Math.max(w.w * 1.8, 20));
        const grad = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, radius);
        grad.addColorStop(0, 'rgba(255,240,200,0.42)');
        grad.addColorStop(0.5, 'rgba(255,240,200,0.16)');
        grad.addColorStop(1, 'rgba(255,240,200,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI*2);
        ctx.fill();
    }

    // small helper to draw posters at any size/position so dialog preview can reuse the same art
    function drawPosterArt(sx, sy, pw, ph, id){
      ctx.save();
      // base poster background
      if(id === 'three'){
        pxRect(sx, sy, pw, ph, '#1a070b');
        const accentW = Math.max(2, Math.floor(pw * 0.22));
        pxRect(sx + Math.floor(pw*0.28), sy + Math.floor(ph*0.22), accentW, Math.max(2, Math.floor(ph*0.36)), '#c61b2b');
        pxRect(sx + Math.max(1, Math.floor(pw*0.06)), sy + Math.floor(ph*0.44), Math.max(4, Math.floor(pw*0.6)), 1, '#8b0f12');
        // label: left poster -> 'TCFSR'
        const label = 'TCFSR';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const maxFont = Math.floor(pw / 2.8);
        const fitFont = Math.floor((pw - 8) / Math.max(1, label.length) * 1.6);
        const fontSize = Math.max(6, Math.min(maxFont, fitFont));
        ctx.font = 'bold ' + fontSize + 'px sans-serif';
        const tx = sx + Math.floor(pw/2);
        const ty = sy + ph - Math.max(4, Math.floor(ph * 0.22));
        // outline + shadow for contrast
        ctx.lineWidth = Math.max(1, Math.floor(fontSize / 6));
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.fillStyle = '#f0cbd1';
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = Math.max(0, Math.floor(fontSize / 8));
        ctx.strokeText(label, tx, ty);
        ctx.fillText(label, tx, ty);
        ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      } else if(id === 'infinity'){
        pxRect(sx, sy, pw, ph, '#74bfe8');
        const cx = sx + Math.floor(pw/2);
        const cy = sy + Math.floor(ph/2);
        pxRect(cx - Math.max(2,Math.floor(pw*0.12)), cy - 1, Math.max(3,Math.floor(pw*0.25)), 2, '#ffffff');
        pxRect(cx + Math.max(0,Math.floor(pw*0.02)), cy - 1, Math.max(3,Math.floor(pw*0.25)), 2, '#ffffff');
        // label: middle poster -> 'IOH'
        const label = 'IOH';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const maxFont = Math.floor(pw / 2.8);
        const fitFont = Math.floor((pw - 8) / Math.max(1, label.length) * 1.6);
        const fontSize = Math.max(6, Math.min(maxFont, fitFont));
        ctx.font = 'bold ' + fontSize + 'px sans-serif';
        const tx = sx + Math.floor(pw/2);
        const ty = sy + ph - Math.max(4, Math.floor(ph * 0.22));
        ctx.lineWidth = Math.max(1, Math.floor(fontSize / 6));
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.fillStyle = '#06293b';
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = Math.max(0, Math.floor(fontSize / 8));
        ctx.strokeText(label, tx, ty);
        ctx.fillText(label, tx, ty);
        ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      } else if(id === 'fever'){
        pxRect(sx, sy, pw, ph, '#2b0b08');
        const stripeW = Math.max(1, Math.floor(pw / 6));
        for(let s=0; s<5; s++){
          const col = (s%2) ? '#b7412f' : '#351612';
          pxRect(sx + (s * stripeW * 1.05), sy + Math.max(1,Math.floor(ph*0.08)), stripeW, Math.max(4, Math.floor(ph*0.6)), col);
        }
        // label: right poster -> 'AFYCSO'
        const label = 'AFYCSO';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const maxFont = Math.floor(pw / 2.8);
        const fitFont = Math.floor((pw - 8) / Math.max(1, label.length) * 1.6);
        const fontSize = Math.max(6, Math.min(maxFont, fitFont));
        ctx.font = 'bold ' + fontSize + 'px sans-serif';
        const tx = sx + Math.floor(pw/2);
        const ty = sy + ph - Math.max(4, Math.floor(ph * 0.22));
        ctx.lineWidth = Math.max(1, Math.floor(fontSize / 6));
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.fillStyle='#ffd7b0';
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = Math.max(0, Math.floor(fontSize / 8));
        ctx.strokeText(label, tx, ty);
        ctx.fillText(label, tx, ty);
        ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      } else {
        pxRect(sx, sy, pw, ph, '#444');
      }
      ctx.restore();
    }

    // draw posters using the helper so sizes stay consistent
    const p1ScreenX = posters[0].x - camX;
    const p2ScreenX = posters[1].x - camX;
    const p3ScreenX = posters[2].x - camX;
    const pY = posters[0].y - camY;
    drawPosterArt(p1ScreenX, pY, posters[0].w, posters[0].h, posters[0].id);
    drawPosterArt(p2ScreenX, pY, posters[1].w, posters[1].h, posters[1].id);
    drawPosterArt(p3ScreenX, pY, posters[2].w, posters[2].h, posters[2].id);

    // visual feedback for hover / keyboard focus
    for(let i=0;i<posters.length;i++){
      const sx = Math.round(posters[i].x - camX);
      const sy = Math.round(posters[i].y - camY);
      const pw = posters[i].w;
      const ph = posters[i].h;
      if(hoverPoster === i){
        // subtle glow when hovering
        ctx.save();
        ctx.strokeStyle = 'rgba(199,46,16,0.85)';
        ctx.lineWidth = 1.5;
        ctx.shadowColor = 'rgba(199,46,16,0.55)';
        ctx.shadowBlur = 8;
        ctx.strokeRect(sx - 1, sy - 1, pw + 2, ph + 2);
        ctx.restore();
      }
      if(focusedPoster === i){
        // thicker dashed outline for keyboard focus
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3,2]);
        ctx.strokeRect(sx - 2, sy - 2, pw + 4, ph + 4);
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // draw items on floor
    for(const it of items){
      const sx = Math.round(it.x - camX);
      const sy = Math.round(it.y - camY);
      pxRect(sx, sy, it.w, it.h, '#b40084');
      pxRect(sx+1, sy+1, it.w-2, 1, '#ff8cd1');
    }

    // draw player centered relative to camera
    const px = Math.round(player.x - camX);
    const py = Math.round(player.y - camY);

    // shadow
    pxRect(px+1, py+player.h-1, player.w, 2, 'rgba(0,0,0,0.35)');
    // More human-like top-down sprite
    // smaller head, visible neck, longer torso and clearer limbs
    const skin = player.variant === 'girl' ? '#f6e7de' : '#efd6c1';
    const hair = player.variant === 'girl' ? '#2b2b6f' : '#0b0b0f';
    const shirt = player.variant === 'girl' ? '#342b2b' : '#1c3b5f';
    const pants = '#2b2b2b';
    const shoe = '#111111';

    // Draw priority: single-frame pixel character -> spritesheet frame -> procedural pixel sprite
    if(pixelCharLoaded && pixelCharProcessed && pixelCharCanvas){
      try{
        // draw the processed pixel character (background removed) at a larger, smoothed size
        const scale = 3; // increase to improve detail (adjustable)
        const destW = Math.max(1, Math.round(player.w * scale));
        const destH = Math.max(1, Math.round(player.h * scale));
        const drawX = Math.round(px - ((destW - player.w) / 2));
        const drawY = Math.round(py - (destH - player.h));
        ctx.drawImage(pixelCharCanvas, 0, 0, pixelCharCanvas.width, pixelCharCanvas.height, drawX, drawY, destW, destH);
      }catch(e){ console.warn('Failed to draw processed pixel character, falling back:', e); pixelCharLoaded = false; }
    } else if(pixelCharLoaded){
      // if loaded but not yet processed, draw raw image scaled smoothly (temporary)
      try{ ctx.drawImage(pixelCharImg, 0, 0, pixelCharImg.naturalWidth || 1, pixelCharImg.naturalHeight || 1, px, py, player.w*3, player.h*3); }
      catch(e){ console.warn('Failed to draw raw pixel character, falling back:', e); pixelCharLoaded = false; }
    } else if(spriteLoaded && SHEET_FRAME_W > 0 && SHEET_FRAME_H > 0){
      // determine frame indices and clamp to detected variants/rows
      let colIndex = Math.max(0, Math.min((SHEET_VARIANTS||1)-1, Number(player.spriteCol) || 0));
      let rowIndex = (player.walkAnim > 0) ? 1 : 0;
      rowIndex = Math.max(0, Math.min((SHEET_ROWS||1)-1, rowIndex));
      const sxSheet = colIndex * SHEET_FRAME_W;
      const sySheet = rowIndex * SHEET_FRAME_H;
      // draw the sheet frame into the logical canvas area
      try{
        // draw the detected frame at the player's logical size
        ctx.drawImage(spriteSheet, sxSheet, sySheet, SHEET_FRAME_W, SHEET_FRAME_H, px, py, player.w, player.h);
      }catch(e){
        // on any error, fall back to pixel sprite drawing below
        console.warn('Failed to draw sprite frame, falling back:', e);
        // draw fallback (procedural) by letting execution continue into fallback path
        // set spriteLoaded false so next frame uses procedural draw
        spriteLoaded = false;
      }
    }
    if(!spriteLoaded && !pixelCharLoaded){
      // More detailed procedural sprite (inspired by hand-drawn RPG pixels)
      // Layout assumes player.w=8, player.h=10
      const headW = 4, headH = 4;
      const headX = px + Math.floor((player.w - headW)/2);
      const headY = py;
      // hair base (slightly overhang)
      pxRect(headX-1, headY-1, headW+2, 2, hair);
      // hair sides
      pxRect(headX-1, headY, 1, 3, hair);
      pxRect(headX+headW, headY, 1, 3, hair);
      // face
      pxRect(headX, headY, headW, headH, skin);
      // hair top detail
      pxRect(headX+1, headY, headW-2, 1, shadeColor(hair, -0.05));
      // eyes
      pxRect(headX+1, headY+1, 1,1, '#111');
      pxRect(headX+2, headY+1, 1,1, '#111');
      // subtle blush
      pxRect(headX+1, headY+2, 1,1, '#f6c1c8');
      // mouth small
      pxRect(headX+1, headY+3, 2,1, '#a85a5a');

      // neck
      pxRect(headX+1, headY+4, 2,1, skin);

      // torso
      const torsoW = 6, torsoH = 3;
      const torsoX = px + Math.floor((player.w - torsoW)/2);
      const torsoY = headY + headH + 1;
      pxRect(torsoX, torsoY, torsoW, torsoH, shirt);
      // simple shading across torso
      pxRect(torsoX, torsoY+1, Math.max(1, Math.floor(torsoW/3)), torsoH-1, shadeColor(shirt, 0.06));

      // arms (1x3) with swing animation
      const walkPhase = player.walkAnim > 0 ? (player.walkAnim / 20) * Math.PI * 2 : 0;
      const armSwing = Math.round(Math.sin(walkPhase) * 1); // -1..1
      pxRect(torsoX-1, torsoY + Math.max(0, armSwing+1), 1, 3, skin);
      pxRect(torsoX + torsoW, torsoY + Math.max(0, 1-armSwing), 1, 3, skin);

      // legs
      const legY = torsoY + torsoH;
      const legH = 3;
      const legOffsetA = Math.round(Math.sin(walkPhase) * 1);
      const legOffsetB = -legOffsetA;
      pxRect(torsoX+1, legY + Math.max(0, -legOffsetA), 2, legH + Math.abs(legOffsetA), pants);
      pxRect(torsoX+3, legY + Math.max(0, -legOffsetB), 2, legH + Math.abs(legOffsetB), pants);

      // shoes
      pxRect(torsoX+1, legY + legH, 2, 1, shadeColor(pants, 0.2));
      pxRect(torsoX+3, legY + legH, 2, 1, shadeColor(pants, 0.2));

      // small accessory detail by variant
      if(player.variant === 'girl'){
        pxRect(headX+3, headY+1, 1,1, '#b7008a');
      } else {
        pxRect(headX, headY+1, 1,1, '#ffffff');
      }
    }

    // helper: shade a hex color by subtracting brightness
    function shadeColor(hex, amt){
      const num = parseInt(hex.slice(1),16);
      let r = (num >> 16) - Math.round(255*amt);
      let g = ((num >> 8) & 0x00FF) - Math.round(255*amt);
      let b = (num & 0x0000FF) - Math.round(255*amt);
      r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
      return '#' + (r.toString(16).padStart(2,'0')) + (g.toString(16).padStart(2,'0')) + (b.toString(16).padStart(2,'0'));
    }
  }

    // draw interaction prompt or dialog
    if(dialogOpen){
      // Build wrapped lines from dialogText, then size the dialog box to fit (bounded by screen height)
      const maxChars = 44; // approx characters per line for 6px font
      const words = dialogText.split(' ');
      const lines = [];
      let cur = '';
      for(const w of words){
        if((cur + ' ' + w).trim().length > maxChars){ if(cur) lines.push(cur); cur = w; } else { cur = (cur? cur + ' ' + w : w); } }
      if(cur) lines.push(cur);
      const lineH = 8;
      const padding = 12;
      const bw = W - 20;
      const bh = Math.min(H - 20, padding * 2 + lines.length * lineH + 8);
      const bx = 10;
      const by = H - bh - 8;

      ctx.fillStyle = 'rgba(0,0,0,0.92)'; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#C72E10'; ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#fff'; ctx.font = '6px sans-serif'; ctx.textAlign = 'left';
        // if viewing a poster, draw a small enlarged poster on the left
        let textX = bx + 6;
        if(currentPoster !== null){
          const poster = posters[currentPoster];
          const posterW = 44;
          const posterH = Math.min( (bh - 16), posterW );
          const px = bx + 8;
          const py = by + 8;
          // reuse poster art helper at a larger scale
          drawPosterArt(px, py, posterW, posterH, poster.id);
          textX = px + posterW + 8;
        }
        // draw lines (to the right of poster if present)
        for(let i=0;i<lines.length;i++){
          const y = by + padding/2 + 6 + i * lineH;
          ctx.fillText(lines[i], textX, y);
        }
        ctx.fillStyle = '#C72E10'; ctx.fillText('Press E to close', bx + bw - 70, by + bh - 8);
    } else {
      // if near a poster, show prompt
      if(currentPoster !== null){
        const prompt = 'Press E to read poster';
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(px-12, py-12, 36, 10);
        ctx.fillStyle = '#fff'; ctx.font='6px sans-serif'; ctx.textAlign='left'; ctx.fillText(prompt, px-10, py-5);
      }
      else if(currentDoor !== null){
        // show door open/close prompt
        const d = obstacles[currentDoor];
        const isOpen = (d.openProgress && d.openProgress > 0.5);
        const prompt = isOpen ? 'Press E to close door' : 'Press E to open door';
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(px-20, py-12, 56, 10);
        ctx.fillStyle = '#fff'; ctx.font='6px sans-serif'; ctx.textAlign='left'; ctx.fillText(prompt, px-18, py-5);
      }
      // message area
      if(message){ ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(6,6, W-12, 14); ctx.fillStyle='#fff'; ctx.font='6px sans-serif'; ctx.textAlign='left'; ctx.fillText(message, 10, 16); }
    }

  // Game over screen
  function drawGameOver(){
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0,0,W,H);
    ctx.fillStyle = '#fff';
    ctx.font = '8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YOU CRIED TOO HARD', W/2, H/2 - 6);
    ctx.fillStyle = '#b7008a';
    ctx.fillText('Score: ' + score, W/2, H/2 + 6);
    ctx.fillText('Press R to retry', W/2, H/2 + 18);
  }

  let last = performance.now();
  let gameOver = false;

  // initialize room
  placeObstacles();
  placeInitialItems();

  function loop(t){
    const dt = t - last; last = t;
    if(!gameStarted){
      // not started yet: render a static scene behind the title overlay
      drawScene();
    } else if(!gameOver){
      update(dt);
      drawScene();
      if(lives <= 0) gameOver = true;
    } else {
      drawGameOver();
      if(keys['r']){ // reset
        score = 0; lives = 3; items=[]; player.x = 80; player.y = 80; player.vx=0; player.vy=0; gameOver=false; elapsed=0; placeInitialItems();
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

})();
