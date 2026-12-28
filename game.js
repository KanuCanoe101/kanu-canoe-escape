/* The Kanu Canoe Escape
 * A small metroidvania-style platformer built from the Kanu pixel-art sprite sheets.
 * 10 levels climb from deep caves to mountains to treetops and the sky nest.
 * Collect 10 coins in a level to make a rainbow gem appear; touch the gem to move on to the next level.
 * Touch a floating lantern to gain a lightning attack; a monster hit removes it.
 * Plain browser JS, no build step. Serve the project folder and open index.html.
 */
(() => {
  "use strict";

  // ------------------------------------------------------------------ constants
  const TILE = 16, COLS = 80, ROWS = 44;
  const VIEW_W = 640, VIEW_H = 352;              // camera view (canvas size)
  const WW = COLS * TILE, WH = ROWS * TILE;      // full level size: 1280 x 704
  const GRAV = 0.6, MAXFALL = 10;
  const MOVE = 2.45, JUMP = -9.4, DJUMP = -8.0;
  const DASH_SPEED = 7.0, DASH_FRAMES = 10, DASH_CD = 28;
  const BOLT_SPEED = 7.5, BOLT_LIFE = 36, BOLT_CD = 18;
  const TOKENS_PER_LEVEL = 10;
  const MAX_LANTERNS = 2;                         // at most 2 lightning lanterns in each whole level
  // lightning power-up colours: the teal of Kanu's forehead and cheek markings
  const LTG = { main: "#5fdfc3", light: "#a2f4e2", white: "#eafff9", dark: "#2b9c86", deep: "#1d6f66", edge: "#173c3a", glow: "rgba(95,223,195," };
  const STEP = 1 / 60;
  const DUCK_DROP_FRAMES = 12; // hold Down for 200 ms on a platform to drop through it
  // rival bear spears: gravity per frame, aim height above the player's feet, hit heights (standing / ducking)
  const SPEAR_G = 0.035, SPEAR_AIM_Y = 44, SPEAR_STAND_H = 42, DUCK_H = 18;
  // flying foes swoop: hover for a moment, dive to SWOOP_Y above the player's feet (over a ducked bear), climb back
  const SWOOP_Y = 44, SWOOP_WINDUP = 0.42, SWOOP_DIVE = 14, SWOOP_RISE = 26, SWOOP_CD_MIN = 100, SWOOP_CD_RAND = 70;
  // spikes slide up and down: safe while down, dangerous while up (one full cycle, in seconds)
  const SPIKE_PERIOD = 2.4, SPIKE_HIDDEN = 1.0, SPIKE_RISE = 0.2, SPIKE_UP = 1.0; // remaining 0.2 s = sinking back down

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const errBox = document.getElementById("err");

  // ------------------------------------------------------------------ sprite sheets
  const SHEET_FILES = {
    idle: "kanu_idle.png",
    hurt: "kanu_hurt.png",
    walk_side: "kanu_walk_side.png",
    jump_side: "kanu_jump_side.png",
    fall_side: "kanu_fall_side.png",
    land_side: "kanu_land_side.png",
    hurt_side: "kanu_hurt_side.png",
    // remaining sheets are loaded too so the whole set is available in the game
    walk: "kanu_walk.png",
    jump: "kanu_jump.png",
    fall: "kanu_fall.png",
    land: "kanu_land.png",
    idle_side: "kanu_idle_side.png",
    // boss sprites for the three boss levels
    bossSlime: "boss_slime_king.png",
    bossGolem: "boss_boulder_golem.png",
    bossOwl: "boss_storm_owl.png",
  };

  const ANIMS = {
    idle:      { sheet: "idle",      fps: 8,  loop: true },
    walk_side: { sheet: "walk_side", fps: 10, loop: true },
    jump_side: { sheet: "jump_side", fps: 12, loop: true },
    fall_side: { sheet: "fall_side", fps: 10, loop: true },
    land_side: { sheet: "land_side", fps: 12, loop: false },
    hurt:      { sheet: "hurt",      fps: 12, loop: false },
    hurt_side: { sheet: "hurt_side", fps: 12, loop: false },
  };
  const FRAMES = 6, SPR = 64;
  const sheets = {};

  // ------------------------------------------------------------------ levels
  const LEVELS = [
    { name: "Deep Cavern",      theme: "cave" },
    { name: "Echo Grotto",      theme: "cave" },
    { name: "Root Tunnels",     theme: "cave" },
    { name: "Slime King's Grotto", theme: "cave", boss: "slime" },
    { name: "Cliffside Path",   theme: "mountain" },
    { name: "Windy Ridge",      theme: "mountain" },
    { name: "Old Quarry",       theme: "mountain" },
    { name: "Boulder Golem's Hollow", theme: "mountain", boss: "golem" },
    { name: "Pine Tops",        theme: "tree" },
    { name: "Canopy Walk",      theme: "tree" },
    { name: "Crown of Branches", theme: "tree" },
    { name: "Sky Nest",         theme: "sky" },
    { name: "Storm Owl's Eyrie", theme: "sky", boss: "owl" },
  ];

  // tile palettes: [base, dark, right, light, top, topDark, topLight]
  const THEMES = {
    cave: {
      tint: ["#120f22", "#2a1d40"], motes: "162,244,226",
      tile: ["#4e4166", "#3b3150", "#44385b", "#5b4d78", "#3a9d88", "#2c7b6c", "#7fe6cf"],
      spike: ["#d8cbe8", "#8f7fb5", "#ffffff"],
    },
    mountain: {
      tint: ["#1d2f52", "#5a7ca8"], motes: "223,233,255",
      tile: ["#5a6478", "#454e61", "#4e586d", "#737f96", "#c9d7e8", "#9fb0c8", "#ffffff"],
      spike: ["#eaf2ff", "#9fb0c8", "#ffffff"],
    },
    tree: {
      tint: ["#0f2c33", "#2f7a76"], motes: "216,255,203",
      tile: ["#6b4a3a", "#523729", "#5c4032", "#8a6350", "#3f9e5c", "#2e7a46", "#9be38a"],
      spike: ["#e0b072", "#8a5a2b", "#fff1c1"],
    },
    sky: {
      tint: ["#27356b", "#e08a63"], motes: "255,241,201",
      tile: ["#7d86a8", "#5f6788", "#6b7396", "#a7b0cf", "#ffd9a8", "#e8b07e", "#fff4dc"],
      spike: ["#ffe3b8", "#d08f55", "#ffffff"],
    },
  };

  // Hand-built climb layouts, one per level. Each lists platforms in climb order [row, col, width],
  // ground pits [col, width], spikes [row, col0, col1], falling rock spots [row, col],
  // walking foes { s: slime, r: rival bear, h: bunny, c: fox } and flying foes [row, col, "W" bat | "Y" bird].
  // Every step is one single jump: rise <= 3 rows, gap <= 3 tiles (gap <= 2 when the rise is 3 rows),
  // and no platform sits over the standing or take-off spot of another.
  // Enemy kinds: walking foes (slime, rival bear, bunny, fox) and flyers (bat, bird).
  const FOE_CHAR = { S: "slime", R: "bear", H: "bunny", C: "fox", W: "bat", Y: "bird" };
  // sizes are the hit boxes; the foe drawings are drawn at FOE_SCALE (15% bigger than the base art)
  const FOE_SCALE = 1.15;
  const FOE_DEF = {
    slime: { w: 21, h: 14, speed: 0.45, cols: ["#3fb69d", "#a2f4e2", "#ffffff"] },
    bear:  { w: 18, h: 28, speed: 0.55, cols: ["#a87a56", "#7a5238", "#ffffff"] },
    bunny: { w: 14, h: 14, speed: 0.85, cols: ["#f2e9e4", "#f2a1b5", "#ffffff"] },
    fox:   { w: 18, h: 14, speed: 1.0,  cols: ["#e07a3a", "#b5561f", "#ffffff"] },
    bat:   { w: 18, h: 14, speed: 0.8,  range: 24, cols: ["#6b4a8f", "#c9a6ff", "#ffffff"] },
    bird:  { w: 18, h: 14, speed: 1.15, range: 40, cols: ["#4f8fd6", "#ffe3b8", "#ffffff"] },
  };
  const FOE_VOICE = { slime: "squish", bunny: "thump", fox: "yip", bat: "squeak", bird: "tweet" }; // little voices played now and then near Kanu
  const HEART_DROP_CHANCE = 0.35; // chance that a defeated foe drops a health heart
  const GROUND_ROW = ROWS - 2;    // rows 20-21 are the solid floor; every row above is a one-way platform

  // ------------------------------------------------------------------ boss fights
  // Each biome ends with a boss level (cave: Slime King, mountain: Boulder Golem, sky: Storm Owl).
  // The arena is a walled room with a flat floor and a few ledges that climb to the lightning lantern on
  // the top ledge. Each boss has 6-10 hit points and two phases: at half health it gets enraged and
  // attacks faster with extra moves. A boss flashes bright just before each attack, is hurt by Kanu's
  // lightning bolts at any time, and can be stomped (jump on it) only while it is resting: after a hop
  // or spit (Slime King), dizzy after a slam or charge (Boulder Golem), or tired after a dive (Storm
  // Owl). Beating the boss makes the exit rainbow gem appear.
  const AX_COL0 = 13, AX_COL1 = 67;          // arena interior: cols 13-66, solid border rock on both sides
  const AX0 = AX_COL0 * TILE, AX1 = AX_COL1 * TILE;
  const GROUND_Y = GROUND_ROW * TILE;
  // hp = hit points; the boss gets enraged (phase 2) when half of them are gone
  const BOSS_DEF = {
    slime: { name: "Slime King",    sheet: "bossSlime", anchor: "feet",   padBottom: 0, hp: 8, box: { w: 78, h: 58, top: 58 } },
    // the golem's hit box stops a little below the top of his sprite, so Kanu is safe on a low ledge (top y = 576)
    golem: { name: "Boulder Golem", sheet: "bossGolem", anchor: "feet",   padBottom: 8, hp: 6, box: { w: 86, h: 90, top: 90 } },
    owl:   { name: "Storm Owl",     sheet: "bossOwl",   anchor: "center", padBottom: 0, hp: 10, box: { w: 84, h: 62, top: 28 } },
  };
  // hand-built boss arenas: [row, col, width] ledges. Each step up is 5 rows (a double jump) and a short
  // hop across, with the lantern ledge in the middle so the bear can always get lightning back.
  function buildBossRows(kind) {
    const grid = Array.from({ length: ROWS }, () => new Array(COLS).fill("."));
    const plats = {
      slime: [[36, 20, 5], [36, 55, 5], [31, 26, 5], [31, 49, 5], [26, 35, 10]],
      golem: [[36, 19, 6], [36, 55, 6], [36, 35, 10], [30, 28, 5], [30, 47, 5], [24, 35, 10]],
      owl:   [[35, 19, 7], [35, 54, 7], [29, 28, 6], [29, 46, 6], [23, 35, 10]],
    }[kind] || [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (c < AX_COL0 || c >= AX_COL1) grid[r][c] = "#";
    for (let c = AX_COL0; c < AX_COL1; c++) { grid[GROUND_ROW][c] = "#"; grid[GROUND_ROW + 1][c] = "#"; }
    for (const [r, c, w] of plats) for (let i = 0; i < w; i++) grid[r][c + i] = "#";
    const top = plats[plats.length - 1];
    grid[top[0] - 2][top[1] + Math.floor(top[2] / 2)] = "L"; // the lightning lantern floats over the top ledge
    grid[GROUND_ROW - 1][AX_COL0 + 3] = "P";                 // Kanu starts on the left side of the arena
    return grid.map((row) => row.join(""));
  }

  const LAYOUTS = [
    { // 1
      plats: [[35,2,13], [35,19,14], [35,37,14], [35,55,14], [22,2,14], [22,20,14], [22,38,14], [22,56,14], [39,3,5], [39,63,5], [31,8,4], [27,11,4], [31,62,4], [27,59,4], [16,32,5]],
      pits: [[26,2], [58,3]], spikes: [[41,10,11], [41,20,21]], rocks: [[24,22], [24,46]], foes: { s: 2 }, fly: [],
    },
    { // 2
      plats: [[36,2,13], [36,19,14], [36,37,14], [36,55,14], [22,2,14], [22,20,14], [22,38,14], [22,56,14], [39,3,5], [39,63,5], [32,8,4], [28,11,4], [32,62,4], [28,59,4], [16,32,5]],
      pits: [[34,2], [62,3]], spikes: [[41,10,11], [41,20,21], [35,42,43], [35,24,25]], rocks: [[24,22], [24,46]], foes: { s: 1, r: 1 }, fly: [[25,27,"W"]],
    },
    { // 3
      plats: [[33,2,13], [33,19,14], [33,37,14], [33,55,14], [20,2,14], [20,20,14], [20,38,14], [20,56,14], [39,3,5], [39,63,5], [29,8,4], [25,11,4], [29,62,4], [25,59,4], [14,32,5]],
      pits: [[28,2], [54,3], [68,2]], spikes: [[41,10,11], [41,20,21]], rocks: [[22,22], [22,46], [22,70]], foes: { s: 1, r: 1, h: 1 }, fly: [[23,27,"W"], [23,45,"W"]],
    },
    { // 4
      plats: [[35,2,13], [35,19,14], [35,37,14], [35,55,14], [24,2,14], [24,20,14], [24,38,14], [24,56,14], [39,3,5], [39,63,5], [31,8,4], [27,11,4], [31,62,4], [27,59,4], [18,32,5]],
      pits: [[30,2], [56,3], [70,2]], spikes: [[41,10,11], [41,20,21], [34,42,43], [34,24,25]], rocks: [[26,22], [26,46], [26,70]], foes: { s: 1, r: 1, h: 1 }, fly: [[27,27,"W"], [27,45,"W"]],
    },
    { // 5
      plats: [[34,2,13], [34,19,14], [34,37,14], [34,55,14], [21,2,14], [21,20,14], [21,38,14], [21,56,14], [39,3,5], [39,63,5], [30,8,4], [26,11,4], [30,62,4], [26,59,4], [15,32,5]],
      pits: [[32,2], [60,3]], spikes: [[41,10,11], [41,20,21]], rocks: [[23,22], [23,46], [23,70]], foes: { s: 1, r: 1, c: 1 }, fly: [[24,27,"Y"], [24,45,"Y"]],
    },
    { // 6
      plats: [[36,2,13], [36,19,14], [36,37,14], [36,55,14], [24,2,14], [24,20,14], [24,38,14], [24,56,14], [39,3,5], [39,63,5], [32,8,4], [28,11,4], [32,62,4], [28,59,4], [18,32,5]],
      pits: [[26,2], [44,3], [64,2], [74,3]], spikes: [[41,10,11], [41,20,21], [35,42,43], [35,24,25]], rocks: [[26,22], [26,46], [26,70]], foes: { s: 1, r: 1, c: 1, h: 1 }, fly: [[27,27,"Y"], [27,45,"Y"]],
    },
    { // 7
      plats: [[32,2,13], [32,19,14], [32,37,14], [32,55,14], [18,2,14], [18,20,14], [18,38,14], [18,56,14], [39,3,5], [39,63,5], [28,8,4], [24,11,4], [28,62,4], [24,59,4], [12,32,5]],
      pits: [[30,2], [56,3], [70,2]], spikes: [[41,10,11], [41,20,21]], rocks: [[20,22], [20,46], [20,70], [20,4]], foes: { s: 1, r: 1, h: 1, c: 1 }, fly: [[21,27,"Y"], [21,45,"Y"]],
    },
    { // 8
      plats: [[34,2,13], [34,19,14], [34,37,14], [34,55,14], [22,2,14], [22,20,14], [22,38,14], [22,56,14], [39,3,5], [39,63,5], [30,8,4], [26,11,4], [30,62,4], [26,59,4], [16,32,5]],
      pits: [[26,2], [48,3], [66,2], [74,3]], spikes: [[41,10,11], [41,20,21], [33,42,43]], rocks: [[24,22], [24,46], [24,70], [24,4]], foes: { s: 1, r: 1, c: 1, h: 1 }, fly: [[25,27,"Y"], [25,45,"Y"]],
    },
    { // 9
      plats: [[35,2,13], [35,19,14], [35,37,14], [35,55,14], [21,2,14], [21,20,14], [21,38,14], [21,56,14], [39,3,5], [39,63,5], [31,8,4], [27,11,4], [31,62,4], [27,59,4], [15,32,5]],
      pits: [[30,2], [54,3], [66,2]], spikes: [[41,10,11], [41,20,21]], rocks: [[23,22], [23,46], [23,70]], foes: { s: 1, r: 1, h: 1, c: 1 }, fly: [[24,27,"Y"], [24,45,"Y"], [24,71,"Y"]],
    },
    { // 10
      plats: [[33,2,13], [33,19,14], [33,37,14], [33,55,14], [19,2,14], [19,20,14], [19,38,14], [19,56,14], [39,3,5], [39,63,5], [29,8,4], [25,11,4], [29,62,4], [25,59,4], [13,32,5]],
      pits: [[28,2], [46,3], [62,2]], spikes: [[41,10,11], [41,20,21], [32,42,43], [32,24,25]], rocks: [[21,22], [21,46], [21,70], [21,4]], foes: { s: 1, r: 2, h: 1, c: 1 }, fly: [[22,27,"Y"], [22,45,"Y"], [22,71,"Y"]],
    },
  ];

  // layout index for each level: the normal levels take LAYOUTS in order; boss levels build their own arena
  const LAYOUT_FOR = (() => { let n = 0; return LEVELS.map((l) => (l.boss ? -1 : n++)); })();

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Layout for a level from the hand-built plan plus a random seed (a fresh seed on every start,
  // so a restart is never the same): ledge ends grow a little, spikes / falling rocks / flying foes
  // move around, and the 10 coins + 2 lanterns + walking foes + ability pickups get new spots.
  // With no seed the old fixed seed is used (handy for offline checks).
  function buildLevelRows(idx, seed) {
    const rng = mulberry32(seed === undefined ? 9871 + idx * 7919 : seed >>> 0);
    const L = LAYOUTS[idx];
    const GR = ROWS - 2;
    const grid = Array.from({ length: ROWS }, () => new Array(COLS).fill("."));
    for (let c = 0; c < COLS; c++) { grid[GR][c] = "#"; grid[GR + 1][c] = "#"; }
    // pits: same count as the plan; each one moves a few tiles left or right of its plan spot and is
    // 2 or 3 tiles wide. A 3-tile pit can still be jumped, so every ground section stays reachable.
    {
      const plan = L.pits || [];
      const pits = [];
      for (let i = 0; i < plan.length; i++) {
        const [c0, w0] = plan[i];
        const prevEnd = pits.length ? pits[pits.length - 1].c + pits[pits.length - 1].w : -99;
        const nextC0 = i + 1 < plan.length ? plan[i + 1][0] : 999;
        let pick = null;
        for (let tries = 0; tries < 200 && !pick; tries++) {
          const w = rng() < 0.5 ? 2 : 3;
          const lo = Math.max(8, c0 - 4), hi = Math.min(COLS - 2 - w, c0 + 4);
          if (hi < lo) continue;
          const c = lo + Math.floor(rng() * (hi - lo + 1));
          if (c < prevEnd + 4) continue;      // keep a few floor tiles between pits
          if (c + w > nextC0 - 8) continue;   // leave room for the next pit near its plan spot
          pick = { c, w };
        }
        if (!pick) pick = { c: c0, w: Math.min(3, Math.max(2, w0)) }; // fall back to the plan spot
        pits.push(pick);
      }
      for (const pt of pits) for (let c = pt.c; c < pt.c + pt.w && c < COLS; c++) { grid[GR][c] = "."; grid[GR + 1][c] = "."; }
    }
    const plats = L.plats.map(([r, c, w]) => ({ r, c, w }));
    for (const { r, c, w } of plats) for (let i = 0; i < w; i++) grid[r][c + i] = "#";

    // ledge ends: some wide ledges reach 1-2 tiles further into their gap (growing only narrows gaps,
    // so every planned jump stays possible)
    for (const p0 of plats) {
      if (p0.w < 6 || rng() >= 0.45) continue;
      const grow = 1 + Math.floor(rng() * 2);
      const side = rng() < 0.5 ? -1 : 1;
      for (let k = 0; k < grow; k++) {
        const c = side < 0 ? p0.c - 1 : p0.c + p0.w;
        if (c < 1 || c >= COLS || grid[p0.r][c] !== ".") break;
        grid[p0.r][c] = "#";
        if (side < 0) p0.c--;
        p0.w++;
      }
    }

    const free = (r, c) => r > 0 && r < GR && c >= 0 && c < COLS && grid[r][c] === ".";
    function findFree(r, c0, c1, avoidSpikeRow) {
      const span = c1 - c0 + 1;
      if (span <= 0) return -1;
      const start = Math.floor(rng() * span);
      for (let k = 0; k < span; k++) {
        const c = c0 + ((start + k) % span);
        if (!free(r, c)) continue;
        if (avoidSpikeRow !== undefined && grid[avoidSpikeRow][c] === "^") continue;
        return c;
      }
      return -1;
    }
    function findGround(c0, c1) {
      const span = c1 - c0 + 1;
      if (span <= 0) return -1;
      const start = Math.floor(rng() * span);
      for (let k = 0; k < span; k++) {
        const c = c0 + ((start + k) % span);
        if (grid[GR - 1][c] === "." && grid[GR][c] === "#") return c;
      }
      return -1;
    }
    const put = (r, c, ch) => { if (free(r, c)) { grid[r][c] = ch; return true; } return false; };
    const countTokens = () => grid.reduce((n, row) => n + row.filter((ch) => ch === "T").length, 0);

    // spike beds: as many beds as the level plan lists, at random spots on the floor and on wide ledges.
    // mark them first so nothing else spawns on them
    const spiked = new Set();
    {
      const wantBeds = Math.max(1, Math.round((L.spikes || []).reduce((n, s) => n + (s[2] - s[1] + 1), 0) / 2));
      const groundBeds = [];
      const placeGroundBed = () => {
        for (let tries = 0; tries < 80; tries++) {
          const c = 8 + Math.floor(rng() * (COLS - 20));
          if (grid[GR][c] !== "#" || grid[GR][c + 1] !== "#") continue; // not over a pit
          if (grid[GR - 1][c] !== "." || grid[GR - 1][c + 1] !== ".") continue;
          if (groundBeds.some((g) => Math.abs(g - c) < 6)) continue;
          grid[GR - 1][c] = "^"; grid[GR - 1][c + 1] = "^";
          groundBeds.push(c);
          return true;
        }
        return false;
      };
      let beds = 0;
      const wantGround = wantBeds >= 2 ? (rng() < 0.5 ? 2 : 1) : 1;
      for (let i = 0; i < wantGround && beds < wantBeds; i++) if (placeGroundBed()) beds++;
      for (let tries = 0; tries < 160 && beds < wantBeds; tries++) {
        const j = Math.floor(rng() * plats.length);
        const p0 = plats[j];
        if (p0.w < 7 || spiked.has(j)) continue;
        const c = p0.c + 1 + Math.floor(rng() * (p0.w - 3));
        if (grid[p0.r - 1][c] !== "." || grid[p0.r - 1][c + 1] !== ".") continue;
        if (grid[p0.r - 1][c - 1] === "^" || grid[p0.r - 1][c + 2] === "^") continue;
        grid[p0.r - 1][c] = "^"; grid[p0.r - 1][c + 1] = "^";
        spiked.add(j);
        beds++;
      }
    }
    // falling rocks: same count as the plan, at random spots in open air
    {
      const want = (L.rocks || []).length;
      const placed = [];
      for (let n = 0, tries = 0; n < want && tries < 500; tries++) {
        const r = 10 + Math.floor(rng() * (GR - 5 - 10));
        const c = 8 + Math.floor(rng() * (COLS - 16));
        if (grid[r][c] !== "." || grid[r + 1][c] !== "." || grid[r + 2][c] !== "." || grid[r + 3][c] !== ".") continue;
        if (placed.some((q) => Math.abs(q[0] - r) < 5 && Math.abs(q[1] - c) < 8)) continue;
        grid[r][c] = "D";
        placed.push([r, c]);
        n++;
      }
    }
    // flying foes (bats in caves, birds higher up): same kinds and count, at random open-air spots
    {
      const kinds = (L.fly || []).map((f) => f[2]);
      const placed = [];
      for (let i = 0; i < kinds.length; i++) {
        for (let tries = 0; tries < 400; tries++) {
          const r = 9 + Math.floor(rng() * (GR - 8 - 9));
          const c = 8 + Math.floor(rng() * (COLS - 16));
          let ok = true;
          for (let dc = -3; dc <= 3 && ok; dc++) if (grid[r][c + dc] !== ".") ok = false; // keep the whole patrol lane open
          if (!ok) continue;
          if (placed.some((q) => Math.abs(q[0] - r) < 4 && Math.abs(q[1] - c) < 9)) continue;
          grid[r][c] = kinds[i];
          placed.push([r, c]);
          break;
        }
      }
    }

    // spawn
    grid[GR - 1][1] = "P";

    // ability pickups: Dash Claw in level 2 (the double jump is always available)
    let abilityPlat = -1;
    if (idx === 1) {
      // first early platform (from index 2) whose cell above is free
      for (let j = 2; j < plats.length; j++) {
        const p0 = plats[j];
        if (!free(p0.r - 1, p0.c + 2)) continue;
        abilityPlat = j;
        put(p0.r - 1, p0.c + 2, "A");
        break;
      }
    }

    // tokens: 10 in total, spread out through the big level.
    // 7 of them sit on platforms spread from the bottom to the top of the network (left and right sides alternate),
    // 2 are far apart on the ground, and 1 floats above a platform in between.
    const nPlats = plats.length;
    const TOKEN_PLATS = 7;
    const chosen = [];
    for (let k = 0; k < TOKEN_PLATS; k++) {
      const lo = Math.floor(k * nPlats / TOKEN_PLATS), hi = Math.floor((k + 1) * nPlats / TOKEN_PLATS);
      let best = -1;
      for (let j = lo; j < hi; j++) {
        if (j === abilityPlat || chosen.includes(j)) continue;
        if (best < 0 || (k % 2 === 0 ? plats[j].c < plats[best].c : plats[j].c > plats[best].c)) best = j;
      }
      if (best < 0) continue;
      chosen.push(best);
      const p0 = plats[best];
      const col = findFree(p0.r - 1, p0.c, p0.c + p0.w - 1);
      if (col >= 0) put(p0.r - 1, col, "T");
    }
    const tg1 = findGround(8, 30);
    if (tg1 >= 0) put(GR - 1, tg1, "T");
    const tg2 = findGround(50, 78);
    if (tg2 >= 0) put(GR - 1, tg2, "T");
    let floated = false;
    for (let tries = 0; tries < 60 && !floated; tries++) {
      const j = Math.floor(rng() * nPlats);
      if (chosen.includes(j) || j === abilityPlat) continue;
      const p0 = plats[j];
      const col = findFree(p0.r - 2, p0.c, p0.c + p0.w - 1, p0.r - 1);
      if (col >= 0) { put(p0.r - 2, col, "T"); floated = true; }
    }
    for (let tries = 0; tries < 120 && countTokens() < TOKENS_PER_LEVEL; tries++) {
      const p0 = plats[Math.floor(rng() * nPlats)];
      const col = findFree(p0.r - 2, p0.c, p0.c + p0.w - 1, p0.r - 1);
      if (col >= 0) put(p0.r - 2, col, "T");
    }

    // lanterns: at most 2 floating lanterns that grant the lightning attack
    const lanternPlats = [];
    for (let tries = 0; tries < 40 && lanternPlats.length < MAX_LANTERNS; tries++) {
      const j = Math.floor(rng() * plats.length);
      if (lanternPlats.includes(j) || j === abilityPlat) continue;
      const p0 = plats[j];
      const col = findFree(p0.r - 3, p0.c, p0.c + p0.w - 1, p0.r - 1);
      if (col >= 0) { put(p0.r - 3, col, "L"); lanternPlats.push(j); }
    }

    // walking foes: one on the ground first, then the rest on open platforms (never on a spiked ledge),
    // then any that still need a spot go back on the ground
    const kinds = [];
    for (const [ch, n] of Object.entries(L.foes || { s: 1 })) for (let i = 0; i < n; i++) kinds.push(ch.toUpperCase());
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    const gCol = findGround(10, 34);
    if (kinds.length > 0 && gCol >= 0) put(GR - 1, gCol, kinds.shift());
    const usedPlats = [];
    for (let tries = 0; tries < 120 && kinds.length > 0; tries++) {
      const j = Math.floor(rng() * plats.length);
      if (usedPlats.includes(j) || j === abilityPlat || spiked.has(j)) continue;
      const p0 = plats[j];
      const col = findFree(p0.r - 1, p0.c, p0.c + p0.w - 1);
      if (col >= 0) { put(p0.r - 1, col, kinds.shift()); usedPlats.push(j); }
    }
    for (let tries = 0; tries < 160 && kinds.length > 0; tries++) {
      const col = findGround(10, 77);
      if (col >= 0) put(GR - 1, col, kinds.shift());
    }

    return grid.map((row) => row.join(""));
  }

  // ------------------------------------------------------------------ runtime level state
  const game = {
    level: 0,
    hp: 5, maxHp: 5,
    tokens: 0,
    hasDash: false, hasLightning: false,
    dashTaken: false,
    lanternsGone: [], // lantern ids already picked in this level (stays used after a level restart)
    state: "play", // play | faint | finale | intro | title | options | pause
    optionsFrom: "title", // where the options screen came from: "title" or "pause"
    faintSel: 0, // fainted screen: 0 = Try Again, 1 = Title
    gems: 0, // exit gems collected in this run (one per level)
    runT: 0, faints: 0, // run timer in seconds (counts while playing, stops in pause) and faints in this run
    practice: false, // a run started from the Levels screen: it never touches the save or the best time
    finaleT: 0, finaleCue: 0, finaleDark: false, // ending cutscene: timer, sound cue counter, music dimmed flag
    finaleBoard: false, finaleNewBest: false, finaleBest: 0, // results board: shown, new best this run, best time to show
    introT: 0, introCue: 0, // opening cutscene after Start: timer, sound cue counter
    shake: 0, hitStop: 0, // screen shake strength and freeze frames after Kanu takes a hit
    time: 0,
    cam: { x: 0, y: 0 },
    toast: null,
    hintT: 4,
    fade: 0,
    bg: {},
  };

  const lvl = {
    grid: [], rows: [], tokens: [], lanterns: [], foes: [], pickups: [], spikes: [], rocks: [], hearts: [], spawn: { x: 24, y: 320 },
    gem: { active: false, used: false, armed: false, x: 0, y: 0 },
    boss: null, arena: null, // boss level: the boss state and the arena bounds (null on normal levels)
  };

  const p = {
    x: 24, y: 320, vx: 0, vy: 0,
    onGround: false, facing: 1,
    jumps: 0, dashLeft: true, dashT: 0, dashCd: 0, boltCd: 0,
    invuln: 0, hurtT: 0, coyote: 0, landLock: 0, jumpBuf: 0, dropT: 0,
    duck: false, duckT: 0,
    anim: "idle", animT: 0, hurtAnim: "hurt",
  };
  let bolts = [];
  let spears = [];
  let bossShots = []; // boss attacks: goo, boulders, floor waves, falling rocks, lightning strikes, feathers
  let particles = [];

  function solid(c, r) {
    if (c < 0 || c >= COLS) return true;
    if (r < 0 || r >= ROWS) return false;
    return lvl.grid[r][c];
  }

  // ------------------------------------------------------------------ input
  const keys = new Set();
  const press = { jump: false, dash: false, bolt: false, confirm: false, menuUp: false, menuDown: false, menuLeft: false, menuRight: false, back: false, pause: false };
  const JUMP_KEYS = ["Space", "ArrowUp", "KeyW", "KeyZ"];
  const DASH_KEYS = ["ShiftLeft", "ShiftRight", "KeyX", "KeyC"];
  const BOLT_KEYS = ["KeyF", "KeyV"];
  const GAME_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "Space", "ShiftLeft", "ShiftRight", "KeyA", "KeyD", "KeyW", "KeyS", "KeyF", "KeyV", "KeyZ", "KeyX", "KeyC", "Enter"]);

  window.addEventListener("keydown", (e) => {
    unlockAudio(); // first key press wakes the sound (browsers need a user gesture first)
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (JUMP_KEYS.includes(e.code)) press.jump = true;
      if (DASH_KEYS.includes(e.code)) press.dash = true;
      if (BOLT_KEYS.includes(e.code)) press.bolt = true;
      if (e.code === "Enter") press.confirm = true;
      if (e.code === "ArrowUp" || e.code === "KeyW") press.menuUp = true;
      if (e.code === "ArrowDown" || e.code === "KeyS") press.menuDown = true;
      if (e.code === "ArrowLeft" || e.code === "KeyA") press.menuLeft = true;
      if (e.code === "ArrowRight" || e.code === "KeyD") press.menuRight = true;
      if (e.code === "Escape" || e.code === "Backspace") press.back = true;
      if (e.code === "KeyP") press.pause = true;
      if (e.code === "KeyM") toggleMute(); // sound on / off
    }
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  // losing focus (switching tabs or apps) releases the keys and pauses a running level
  function autoPause() {
    if (game.state === "play") pauseGame();
  }
  window.addEventListener("blur", () => { keys.clear(); autoPause(); });
  if (document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.hidden) { keys.clear(); autoPause(); } });

  // gamepad support: a plugged-in controller is polled each tick. A jump (A), dash (X / LB / RB),
  // bolt (Y), Start (pause), B (back) and the d-pad or left stick become the same press flags and held
  // inputs the keyboard uses, so every screen works with a controller.
  const pad = { held: { jump: false, down: false, left: false, right: false }, prev: {} };
  function readPad() {
    if (!navigator.getGamepads) return null;
    let gp = null;
    try { for (const g of navigator.getGamepads()) if (g && g.connected) { gp = g; break; } } catch (e) { return null; }
    if (!gp) return null;
    const b = (i) => !!(gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
    const ax = gp.axes && gp.axes.length ? gp.axes[0] : 0, ay = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;
    return {
      jump: b(0), dash: b(2) || b(4) || b(5), bolt: b(3), confirm: b(0), back: b(1), pause: b(9),
      menuUp: b(12) || ay < -0.55, menuDown: b(13) || ay > 0.55, menuLeft: b(14) || ax < -0.55, menuRight: b(15) || ax > 0.55,
      down: b(13) || ay > 0.55, left: b(14) || ax < -0.55, right: b(15) || ax > 0.55,
    };
  }
  function pollGamepad() {
    const s = readPad();
    if (!s) { pad.held.jump = pad.held.down = pad.held.left = pad.held.right = false; pad.prev = {}; return; }
    if (s.jump || s.dash || s.bolt || s.confirm || s.back || s.pause || s.menuUp || s.menuDown || s.menuLeft || s.menuRight) unlockAudio();
    for (const k of ["jump", "dash", "bolt", "confirm", "back", "pause", "menuUp", "menuDown", "menuLeft", "menuRight"]) {
      if (s[k] && !pad.prev[k]) press[k] = true;
      pad.prev[k] = !!s[k];
    }
    pad.held.jump = s.jump; pad.held.down = s.down; pad.held.left = s.left; pad.held.right = s.right;
  }

  // ------------------------------------------------------------------ touch controls (phones and tablets)
  // The on-screen buttons show up on touch screens, or after the first touch. They feed the same held
  // flags and press edges as the keyboard and gamepad, so the game logic itself does not change.
  let touchMode = false;
  try { if (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches) touchMode = true; } catch (e) {}
  const touch = { left: false, right: false, down: false, jump: false }; // buttons held right now
  const touchPtr = {}; // pointer id -> button name, while a finger holds a button
  const TOUCH_BTN = { // rectangles in view pixels (640 x 352)
    left:  { x: 24,  y: 272, w: 60, h: 62 },
    right: { x: 90,  y: 272, w: 60, h: 62 },
    down:  { x: 60,  y: 222, w: 54, h: 46 },
    jump:  { x: 556, y: 262, w: 74, h: 76 },
    dash:  { x: 496, y: 292, w: 56, h: 56 },
    bolt:  { x: 498, y: 232, w: 50, h: 52 },
  };
  function touchHit(pos) {
    for (const name of ["jump", "dash", "bolt", "down", "left", "right"]) {
      if (name === "dash" && !game.hasDash) continue;
      if (name === "bolt" && !game.hasLightning) continue;
      if (inRect(pos, TOUCH_BTN[name], 4)) return name;
    }
    return "";
  }
  function touchPress(e, pos) {
    const name = touchHit(pos);
    if (!name) return;
    touchPtr[e.pointerId] = name;
    if (name === "jump") { touch.jump = true; press.jump = true; }
    else if (name === "dash") press.dash = true;
    else if (name === "bolt") press.bolt = true;
    else touch[name] = true; // left / right / down stay held while the finger is down
    if (e.preventDefault) e.preventDefault();
    try { if (typeof canvas.setPointerCapture === "function") canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function touchRelease(e) {
    const name = touchPtr[e.pointerId];
    if (!name) return;
    delete touchPtr[e.pointerId];
    if (name === "jump") touch.jump = false;
    else if (name === "left" || name === "right" || name === "down") touch[name] = false;
  }
  function touchClear() {
    touch.left = touch.right = touch.down = touch.jump = false;
    for (const id in touchPtr) delete touchPtr[id];
  }

  function jumpHeld() { return JUMP_KEYS.some((k) => keys.has(k)) || pad.held.jump || touch.jump; }
  function downHeld() { return keys.has("ArrowDown") || keys.has("KeyS") || pad.held.down || touch.down; }
  function moveInput() {
    const l = keys.has("ArrowLeft") || keys.has("KeyA") || pad.held.left || touch.left;
    const r = keys.has("ArrowRight") || keys.has("KeyD") || pad.held.right || touch.right;
    return (r ? 1 : 0) - (l ? 1 : 0);
  }

  // ------------------------------------------------------------------ helpers
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sign = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function burst(x, y, n, colors, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.4 + Math.random() * 0.9) * (power || 1.6);
      particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.6,
        life: 18 + Math.floor(Math.random() * 14),
        col: colors[Math.floor(Math.random() * colors.length)],
        size: Math.random() < 0.35 ? 3 : 2,
      });
    }
  }

  function toast(text, t) {
    game.toast = { text, t: t || 2.6 };
  }

  // ------------------------------------------------------------------ sound: 8-bit chiptune with Web Audio (no audio files)
  const audio = {
    ctx: null, master: null, limiter: null, musicBus: null, sfxBus: null, noiseBuf: null,
    musicVol: 0.6, sfxVol: 0.8, muted: false, // muted = master mute (the speaker button or the M key)
    musicOn: false, musicPaused: false, nextTime: 0, stepIdx: 0, timer: null, theme: "cave",
    introBus: null, // own bus for the opening cutscene score
    outroBus: null, // own bus for the ending cutscene score
  };
  const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12); // MIDI note number -> Hz

  function initAudio() {
    if (audio.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = new AC();
    audio.ctx = c;
    audio.master = c.createGain();
    try { audio.muted = localStorage.getItem("kanu_muted") === "1"; } catch (e) { /* default: sound on */ }
    audio.master.gain.value = audio.muted ? 0 : 0.85;
    // soft limiter on the master: stacked sounds never crackle
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.12;
    audio.limiter = lim;
    audio.master.connect(lim);
    lim.connect(c.destination);
    audio.musicBus = c.createGain();
    audio.musicBus.gain.value = audio.musicVol;
    audio.musicBus.connect(audio.master);
    audio.sfxBus = c.createGain();
    audio.sfxBus.gain.value = audio.sfxVol;
    audio.sfxBus.connect(audio.master);
    // half a second of white noise, reused for drums and whooshes
    const len = Math.floor(c.sampleRate * 0.5);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    audio.noiseBuf = buf;
    // saved volume settings from last time (ignored when storage is blocked)
    try {
      const m = parseFloat(localStorage.getItem("kanu_music_vol"));
      const s = parseFloat(localStorage.getItem("kanu_sfx_vol"));
      if (!isNaN(m)) setMusicVol(m, true);
      if (!isNaN(s)) setSfxVol(s, true);
    } catch (e) { /* keep the defaults */ }
  }
  function unlockAudio() {
    initAudio();
    if (audio.ctx && audio.ctx.state === "suspended") audio.ctx.resume();
    startMusic();
  }
  function setMusicVol(v, quiet) {
    audio.musicVol = clamp(v, 0, 1);
    if (audio.musicBus && audio.ctx) audio.musicBus.gain.setTargetAtTime(audio.musicPaused ? 0 : audio.musicVol, audio.ctx.currentTime, 0.03);
    if (!quiet) try { localStorage.setItem("kanu_music_vol", String(audio.musicVol)); } catch (e) {}
  }
  // pause the background music while the game is paused: the bus goes silent and no new notes are scheduled;
  // on resume the loop carries on from the step where it stopped
  function setMusicPaused(on, fade) {
    audio.musicPaused = !!on;
    if (!audio.ctx || !audio.musicBus) return;
    audio.musicBus.gain.setTargetAtTime(on ? 0 : audio.musicVol, audio.ctx.currentTime, fade || 0.04);
    if (!on) audio.nextTime = audio.ctx.currentTime + 0.1;
  }
  function setSfxVol(v, quiet) {
    audio.sfxVol = clamp(v, 0, 1);
    if (audio.sfxBus && audio.ctx) audio.sfxBus.gain.setTargetAtTime(audio.sfxVol, audio.ctx.currentTime, 0.03);
    if (!quiet) try { localStorage.setItem("kanu_sfx_vol", String(audio.sfxVol)); } catch (e) {}
  }
  // master mute: everything goes quiet, the volume settings stay as they are
  function setMuted(on, quiet) {
    audio.muted = !!on;
    if (audio.master && audio.ctx) audio.master.gain.setTargetAtTime(audio.muted ? 0 : 0.85, audio.ctx.currentTime, 0.03);
    if (!quiet) try { localStorage.setItem("kanu_muted", audio.muted ? "1" : "0"); } catch (e) {}
  }
  function toggleMute() {
    unlockAudio(); // make sure the sound system exists before flipping the switch
    setMuted(!audio.muted);
    if (!audio.muted) sfx("volTick");
    if (game.state === "play") toast(audio.muted ? "Sound off" : "Sound on", 1.2);
  }
  // one synth note: wave type, volume, optional frequency sweep, optional start time
  function beep(freq, dur, o) {
    if (!audio.ctx) return;
    o = o || {};
    const c = audio.ctx, t0 = o.at !== undefined ? o.at : c.currentTime + (o.delay || 0);
    const osc = c.createOscillator(), gn = c.createGain();
    osc.type = o.type || "square";
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
    const vol = Math.max(0.0002, o.vol === undefined ? 0.15 : o.vol);
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.25));
    if (o.hold && o.hold < dur) {
      // hold the level, then fade out over the rest of the note
      gn.gain.setValueAtTime(vol, t0 + o.hold);
    }
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    if (o.lp) {
      // optional low-pass filter to keep a voice dark and soft
      const flt = c.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(o.lp, t0);
      flt.Q.value = 0.8;
      osc.connect(flt);
      flt.connect(gn);
    } else osc.connect(gn);
    gn.connect(o.bus || audio.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }
  // short noise burst (filtered): hats, whooshes, rock breaks
  function noiseBurst(dur, o) {
    if (!audio.ctx || !audio.noiseBuf) return;
    o = o || {};
    const c = audio.ctx, t0 = o.at !== undefined ? o.at : c.currentTime + (o.delay || 0);
    const src = c.createBufferSource(), gn = c.createGain();
    src.buffer = audio.noiseBuf;
    src.loop = true;
    let node = src;
    if (o.hz) {
      const flt = c.createBiquadFilter();
      flt.type = o.hp ? "highpass" : "bandpass";
      flt.frequency.setValueAtTime(o.hz, t0);
      if (o.toHz) flt.frequency.exponentialRampToValueAtTime(Math.max(30, o.toHz), t0 + dur);
      flt.Q.value = o.q || 1;
      node.connect(flt);
      node = flt;
    }
    const vol = Math.max(0.0002, o.vol === undefined ? 0.1 : o.vol);
    // start from silence: the gain node's default value of 1 would let a loud random click through on the
    // first sample of the noise. A very short ramp (3 ms) then avoids a tick at the start of the burst.
    gn.gain.value = 0;
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.003, dur * 0.5));
    if (o.hold && o.hold < dur) gn.gain.setValueAtTime(vol, t0 + o.hold); // sustain before the fade
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    node.connect(gn);
    gn.connect(o.bus || audio.sfxBus);
    src.start(t0, Math.random() * 0.2);
    src.stop(t0 + dur + 0.03);
  }

  // sound effects: menu, movement, attacks, getting hurt, enemies, pickups, level events
  const SFX = {
    menuMove() { beep(660, 0.05, { type: "square", vol: 0.08 }); },
    menuConfirm() { beep(523, 0.07, { type: "square", vol: 0.11 }); beep(784, 0.1, { type: "square", vol: 0.11, delay: 0.07 }); },
    menuBack() { beep(620, 0.07, { type: "square", vol: 0.09 }); beep(415, 0.1, { type: "square", vol: 0.09, delay: 0.07 }); },
    volTick() { beep(880, 0.05, { type: "triangle", vol: 0.16 }); },
    start() { [523, 659, 784, 1047].forEach((f, i) => beep(f, i === 3 ? 0.3 : 0.11, { type: "square", vol: 0.13, delay: i * 0.09 })); },
    jump() {
      // Kanu's hop: a bright rising "boip", square lead with a soft triangle an octave up
      beep(280, 0.16, { type: "square", vol: 0.093, to: 740, hold: 0.085 });
      beep(420, 0.15, { type: "triangle", vol: 0.06, to: 1110, hold: 0.07 });
    },
    djump() {
      // double jump: the same hop, one step higher, with a little sparkle
      beep(520, 0.17, { type: "square", vol: 0.086, to: 1180, hold: 0.09 });
      beep(780, 0.15, { type: "triangle", vol: 0.05, to: 1600, hold: 0.07 });
      noiseBurst(0.09, { vol: 0.035, hz: 2500, toHz: 5000 });
    },
    land() { beep(150, 0.07, { type: "triangle", vol: 0.15, to: 70 }); noiseBurst(0.04, { vol: 0.03, hz: 300 }); },
    drop() { beep(240, 0.08, { type: "triangle", vol: 0.1, to: 120 }); },
    dash() { noiseBurst(0.14, { vol: 0.1, hz: 1800, toHz: 300 }); beep(700, 0.1, { type: "sawtooth", vol: 0.06, to: 200 }); },
    bolt() { beep(1500, 0.06, { type: "square", vol: 0.1, to: 700 }); beep(900, 0.1, { type: "sawtooth", vol: 0.07, to: 1900, delay: 0.04 }); noiseBurst(0.12, { vol: 0.07, hz: 3200, toHz: 1200 }); },
    zapKill() { beep(1100, 0.12, { type: "square", vol: 0.1, to: 180 }); noiseBurst(0.14, { vol: 0.09, hz: 2000, toHz: 400 }); },
    stomp() { beep(360, 0.09, { type: "square", vol: 0.13, to: 110 }); noiseBurst(0.06, { vol: 0.06, hz: 600, toHz: 200 }); },
    dashKill() { noiseBurst(0.12, { vol: 0.11, hz: 3500, toHz: 900 }); beep(880, 0.08, { type: "square", vol: 0.1, to: 220 }); },
    hurt() { beep(440, 0.2, { type: "square", vol: 0.15, to: 150 }); beep(220, 0.24, { type: "sawtooth", vol: 0.08, to: 90, delay: 0.05 }); },
    roar() {
      // bear snarl (like the short cartoon bear snarl): quick attack, a fluttery growl around 70-90 Hz
      // with a warm 350-420 Hz rasp, then it sags into a low breathy rumble
      const c = audio.ctx;
      if (!c || !audio.noiseBuf) return;
      const t0 = c.currentTime;
      // low growl: dark, soft sawtooth that pipes up then sags
      beep(74, 0.17, { type: "sawtooth", vol: 0.048, to: 90, hold: 0.12, lp: 760 });
      beep(90, 0.22, { type: "sawtooth", vol: 0.074, to: 52, delay: 0.125, hold: 0.13, lp: 480 });
      // second voice an octave up: the bite of the growl
      beep(148, 0.15, { type: "sawtooth", vol: 0.05, to: 180, hold: 0.1, lp: 1000 });
      beep(180, 0.16, { type: "sawtooth", vol: 0.032, to: 104, delay: 0.12, hold: 0.05, lp: 650 });
      // rasp: band-passed noise with a fast flutter (about 30 per second); the filter sweeps down
      // from the warm 420 Hz rasp into a low rumble for the tail
      const src = c.createBufferSource(), flt = c.createBiquadFilter(), gn = c.createGain();
      const lfo = c.createOscillator(), lfoG = c.createGain();
      src.buffer = audio.noiseBuf;
      src.loop = true;
      flt.type = "bandpass";
      flt.Q.value = 1.7;
      flt.frequency.setValueAtTime(430, t0);
      flt.frequency.setValueAtTime(400, t0 + 0.12);
      flt.frequency.exponentialRampToValueAtTime(110, t0 + 0.34);
      gn.gain.setValueAtTime(0.0001, t0);
      gn.gain.exponentialRampToValueAtTime(0.35, t0 + 0.028);
      gn.gain.setValueAtTime(0.27, t0 + 0.15);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.41);
      lfo.frequency.setValueAtTime(30, t0);
      lfoG.gain.setValueAtTime(0.105, t0);
      lfo.connect(lfoG);
      lfoG.connect(gn.gain);
      src.connect(flt);
      flt.connect(gn);
      gn.connect(audio.sfxBus);
      src.start(t0, Math.random() * 0.2);
      src.stop(t0 + 0.46);
      lfo.start(t0);
      lfo.stop(t0 + 0.46);
    },
    fizzle() { beep(1000, 0.1, { type: "square", vol: 0.1, to: 420 }); beep(700, 0.14, { type: "triangle", vol: 0.1, to: 190, delay: 0.08 }); },
    faint() { [392, 330, 262, 196].forEach((f, i) => beep(f, 0.32, { type: "square", vol: 0.11, delay: i * 0.16 })); },
    pitFall() { beep(800, 0.34, { type: "square", vol: 0.12, to: 110 }); },
    token() { beep(988, 0.07, { type: "square", vol: 0.12 }); beep(1319, 0.22, { type: "square", vol: 0.12, delay: 0.07 }); },
    lantern() { [659, 784, 988, 1319].forEach((f, i) => beep(f, 0.12, { type: "triangle", vol: 0.16, delay: i * 0.05 })); noiseBurst(0.2, { vol: 0.03, hz: 5000, hp: true }); },
    heart() { beep(660, 0.1, { type: "triangle", vol: 0.16 }); beep(880, 0.18, { type: "triangle", vol: 0.16, delay: 0.1 }); },
    ability() { [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, i === 4 ? 0.34 : 0.12, { type: "square", vol: 0.12, delay: i * 0.08 })); },
    door() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => beep(f, 0.2, { type: "triangle", vol: 0.13, delay: i * 0.06 })); noiseBurst(0.5, { vol: 0.03, hz: 6000, hp: true }); },
    levelUp() { [659, 784, 988, 1319].forEach((f, i) => beep(f, i === 3 ? 0.4 : 0.12, { type: "square", vol: 0.13, delay: i * 0.1 })); },
    victory() { [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => beep(f, i === 6 ? 0.6 : 0.14, { type: "square", vol: 0.13, delay: i * 0.11 })); },
    rockShake() { noiseBurst(0.08, { vol: 0.075, hz: 700, toHz: 300 }); beep(110, 0.07, { type: "square", vol: 0.05, to: 70 }); },
    rockBreak() { noiseBurst(0.2, { vol: 0.11, hz: 500, toHz: 120 }); beep(120, 0.16, { type: "triangle", vol: 0.18, to: 55 }); },
    spear() { noiseBurst(0.1, { vol: 0.05, hz: 2600, toHz: 900 }); beep(520, 0.1, { type: "square", vol: 0.07, to: 300 }); },
    growl() {
      // rival bear winds up to throw: a short dark rumble, loud enough to hear over the music
      beep(150, 0.24, { type: "sawtooth", vol: 0.1, to: 98, hold: 0.12, lp: 700 });
      beep(190, 0.2, { type: "square", vol: 0.04, to: 120, hold: 0.08, lp: 900 });
      noiseBurst(0.22, { vol: 0.05, hz: 330, toHz: 180, q: 1.6 });
    },
    chirp() { beep(1700, 0.06, { type: "square", vol: 0.07, to: 1300 }); beep(1700, 0.06, { type: "square", vol: 0.07, to: 1300, delay: 0.09 }); },
    swoosh() { noiseBurst(0.24, { vol: 0.16, hz: 2400, toHz: 500, hold: 0.08 }); }, // flyer swoop warning: clearly audible over the music
    // little voices of the other foes (played now and then when Kanu is near)
    squish() { beep(150, 0.09, { type: "triangle", vol: 0.11, to: 235 }); noiseBurst(0.06, { vol: 0.035, hz: 620, toHz: 300 }); },
    thump() { beep(120, 0.07, { type: "triangle", vol: 0.13, to: 190 }); beep(165, 0.07, { type: "triangle", vol: 0.1, to: 245, delay: 0.12 }); },
    yip() { beep(660, 0.07, { type: "square", vol: 0.09, to: 920, lp: 2400 }); beep(760, 0.09, { type: "square", vol: 0.09, to: 1040, delay: 0.08, lp: 2400 }); },
    squeak() { beep(1260, 0.06, { type: "triangle", vol: 0.1, to: 1780 }); beep(1260, 0.05, { type: "triangle", vol: 0.08, to: 1620, delay: 0.09 }); },
    tweet() { beep(1500, 0.05, { type: "triangle", vol: 0.09, to: 2000 }); beep(1650, 0.06, { type: "triangle", vol: 0.08, to: 1250, delay: 0.08 }); },
    // boss fights: shared hit / rage / defeat sounds, then each boss's own sounds for moving and attacking
    bossHurt() { beep(640, 0.1, { type: "square", vol: 0.12, to: 240 }); beep(320, 0.16, { type: "sawtooth", vol: 0.09, to: 120, delay: 0.03 }); noiseBurst(0.12, { vol: 0.08, hz: 1900, toHz: 500 }); },
    bossPhase() { beep(110, 0.5, { type: "sawtooth", vol: 0.12, to: 220, hold: 0.34, lp: 900 }); beep(220, 0.5, { type: "square", vol: 0.06, to: 440, hold: 0.3, lp: 1400, delay: 0.05 }); noiseBurst(0.5, { vol: 0.07, hz: 300, toHz: 1400, hold: 0.2 }); },
    bossDie() { [520, 420, 330, 260, 180, 110].forEach((f, i) => beep(f, i === 5 ? 0.5 : 0.12, { type: "square", vol: 0.12, to: f * 0.55, delay: i * 0.09 })); noiseBurst(0.5, { vol: 0.1, hz: 1800, toHz: 220, hold: 0.15 }); },
    // Slime King: gurgling charge-up, wet hops, heavy splats, gooey spit
    slimeCharge() { beep(180, 0.12, { type: "triangle", vol: 0.1, to: 320 }); beep(240, 0.1, { type: "triangle", vol: 0.08, to: 420, delay: 0.1 }); },
    slimeHop() { beep(170, 0.18, { type: "triangle", vol: 0.16, to: 430, hold: 0.09 }); noiseBurst(0.08, { vol: 0.04, hz: 700, toHz: 1500 }); },
    slimeSlam() { beep(120, 0.2, { type: "triangle", vol: 0.2, to: 48 }); noiseBurst(0.2, { vol: 0.12, hz: 520, toHz: 140, hold: 0.05 }); },
    slimeSpit() { noiseBurst(0.14, { vol: 0.08, hz: 1500, toHz: 600 }); beep(520, 0.12, { type: "triangle", vol: 0.11, to: 190 }); },
    // Boulder Golem: low rumble, heavy stone steps, hurled boulders, quake slam, rolling charge
    golemRumble() { beep(70, 0.34, { type: "sawtooth", vol: 0.09, to: 96, hold: 0.2, lp: 520 }); noiseBurst(0.3, { vol: 0.06, hz: 260, toHz: 320, q: 1.5 }); },
    golemStep() { beep(72, 0.12, { type: "triangle", vol: 0.19, to: 46 }); noiseBurst(0.07, { vol: 0.07, hz: 320, toHz: 150 }); },
    golemThrow() { beep(150, 0.18, { type: "sawtooth", vol: 0.1, to: 92, hold: 0.1, lp: 700 }); noiseBurst(0.16, { vol: 0.07, hz: 900, toHz: 320 }); },
    golemSlam() { beep(56, 0.34, { type: "triangle", vol: 0.22, to: 34, hold: 0.12 }); noiseBurst(0.32, { vol: 0.14, hz: 280, toHz: 80, hold: 0.08 }); beep(130, 0.12, { type: "square", vol: 0.07, to: 60 }); },
    golemCharge() { beep(66, 0.42, { type: "sawtooth", vol: 0.12, to: 150, hold: 0.3, lp: 520 }); noiseBurst(0.38, { vol: 0.08, hz: 200, toHz: 430, q: 1.2 }); },
    // Storm Owl: soft wing flaps, screech, dive whoosh, thunder warning / strike, feather shots
    owlFlap() { noiseBurst(0.16, { vol: 0.1, hz: 760, toHz: 360, q: 1.1, hold: 0.05 }); beep(320, 0.12, { type: "triangle", vol: 0.075, to: 290, lp: 900 }); },
    owlScreech() { beep(880, 0.14, { type: "sawtooth", vol: 0.1, to: 1320, hold: 0.06 }); beep(1180, 0.16, { type: "sawtooth", vol: 0.09, to: 560, delay: 0.12 }); noiseBurst(0.16, { vol: 0.06, hz: 2600, toHz: 1500 }); },
    owlDive() { noiseBurst(0.3, { vol: 0.15, hz: 2200, toHz: 380, hold: 0.1 }); beep(620, 0.24, { type: "square", vol: 0.05, to: 170 }); },
    thunderWarn() { beep(1200, 0.06, { type: "square", vol: 0.09, to: 880 }); noiseBurst(0.12, { vol: 0.085, hz: 4200, toHz: 2000 }); },
    thunderStrike() { noiseBurst(0.34, { vol: 0.16, hz: 3200, toHz: 220, hold: 0.06 }); beep(210, 0.24, { type: "sawtooth", vol: 0.12, to: 48 }); beep(1500, 0.08, { type: "square", vol: 0.07, to: 260 }); },
    featherShot() { beep(1300, 0.08, { type: "triangle", vol: 0.1, to: 620 }); noiseBurst(0.07, { vol: 0.045, hz: 3000, toHz: 1800 }); },
    // cutscene bells
    chime() { beep(NOTE(88), 0.5, { type: "triangle", vol: 0.11 }); beep(NOTE(91), 0.5, { type: "triangle", vol: 0.09, delay: 0.08 }); beep(NOTE(96), 0.6, { type: "triangle", vol: 0.07, delay: 0.16 }); },
    sparkle() { [84, 88, 91, 96, 100].forEach((m, i) => beep(NOTE(m), 0.18, { type: "triangle", vol: 0.075 - i * 0.006, delay: i * 0.07 })); noiseBurst(0.35, { vol: 0.025, hz: 7000, hp: true }); },
  };
  function sfx(name) {
    if (!audio.ctx || audio.sfxVol <= 0.001) return;
    const f = SFX[name];
    if (f) f();
  }

  // cozy 8-bit background loop written in C major: 8 bars of 8 eighth notes.
  // One arrangement, played in a variant for each theme so the climb up the 10 levels changes colour:
  // cave = mellow 96 BPM in C major; mountain = 108 BPM in A major with a kick pulse and a square arp;
  // tree = 100 BPM in D major with bell echoes; sky = 112 BPM in E major with a full hat shuffle and a brighter lead.
  const MUSIC_SCORE = {
    chords: [ // [bass root, arp note 1, arp note 2, arp note 3] (MIDI numbers)
      [48, 64, 67, 72], // C
      [45, 64, 69, 72], // Am
      [41, 65, 69, 72], // F
      [43, 62, 67, 71], // G
      [48, 64, 67, 72], // C
      [40, 64, 67, 71], // Em
      [41, 65, 69, 72], // F
      [43, 62, 67, 71], // G
    ],
    melody: [
      [76, 79, 81, 79, 76, 74, 72, 74],
      [76, 81, 84, 81, 79, 76, 74, 76],
      [77, 81, 84, 81, 79, 77, 76, 77],
      [74, 79, 83, 79, 81, 79, 77, 74],
      [72, 76, 79, 76, 81, 79, 76, 74],
      [76, 79, 83, 79, 81, 79, 76, 74],
      [77, 81, 84, 81, 79, 81, 79, 77],
      [79, 83, 86, 83, 81, 79, 77, 74],
    ],
    arp: [1, 2, 3, 2, 1, 2, 3, 2],
  };
  const MUSIC_VARIANTS = {
    cave:     { bpm: 96,  tr: 0,  bassVol: 0.19, arp: "triangle", arpVol: 0.06,  leadVol: 0.055, saw: 0,     kick: 0,    bell: false, hats: "half", hatVol: 0.012 },
    mountain: { bpm: 108, tr: -3, bassVol: 0.18, arp: "square",   arpVol: 0.032, leadVol: 0.06,  saw: 0.02,  kick: 0.1,  bell: false, hats: "half", hatVol: 0.014 },
    tree:     { bpm: 100, tr: 2,  bassVol: 0.18, arp: "triangle", arpVol: 0.06,  leadVol: 0.052, saw: 0,     kick: 0,    bell: true,  hats: "half", hatVol: 0.01 },
    sky:      { bpm: 112, tr: 4,  bassVol: 0.18, arp: "square",   arpVol: 0.034, leadVol: 0.05,  saw: 0.015, kick: 0.09, bell: true,  hats: "all",  hatVol: 0.013 },
  };
  const MUSIC_STEPS = MUSIC_SCORE.chords.length * 8;
  function musicStepDur() {
    const v = MUSIC_VARIANTS[audio.theme] || MUSIC_VARIANTS.cave;
    return 30 / v.bpm; // one eighth note: 60 / bpm / 2
  }
  // switch the loop to the arrangement for a theme; the tune restarts cleanly on the new tempo and key
  function setMusicTheme(theme) {
    if (!MUSIC_VARIANTS[theme] || audio.theme === theme) return;
    audio.theme = theme;
    audio.stepIdx = 0;
    if (audio.ctx) audio.nextTime = audio.ctx.currentTime + 0.12;
  }
  function playMusicStep(i, t) {
    if (audio.musicVol <= 0.001) return;
    const v = MUSIC_VARIANTS[audio.theme] || MUSIC_VARIANTS.cave;
    const tr = v.tr;
    const bar = Math.floor(i / 8) % MUSIC_SCORE.chords.length;
    const pos = i % 8;
    const ch = MUSIC_SCORE.chords[bar];
    const bus = audio.musicBus;
    if (pos === 0 || pos === 4) beep(NOTE(ch[0] + tr), 0.56, { type: "triangle", vol: v.bassVol, at: t, bus });
    if (pos === 6) beep(NOTE(ch[0] + 7 + tr), 0.3, { type: "triangle", vol: v.bassVol * 0.53, at: t, bus });
    beep(NOTE(ch[MUSIC_SCORE.arp[pos]] + tr), 0.24, { type: v.arp, vol: v.arpVol, at: t, bus });
    const m = MUSIC_SCORE.melody[bar][pos];
    if (m > 0) {
      beep(NOTE(m + tr), 0.27, { type: "square", vol: v.leadVol, at: t, bus });
      if (v.saw) beep(NOTE(m + tr) * 1.006, 0.27, { type: "sawtooth", vol: v.saw, at: t, bus });
      if (v.bell && pos === 0) beep(NOTE(m + tr + 12), 0.36, { type: "triangle", vol: 0.035, at: t, bus });
    }
    if (v.kick && (pos === 0 || pos === 4)) beep(150, 0.1, { type: "triangle", vol: v.kick, to: 45, at: t, bus });
    if (v.hats === "all" || pos === 1 || pos === 3 || pos === 5 || pos === 7) {
      noiseBurst(0.03, { vol: pos % 2 ? v.hatVol : v.hatVol * 0.55, hz: 7000, hp: true, at: t, bus });
    }
  }
  function startMusic() {
    if (!audio.ctx || audio.musicOn) return;
    audio.musicOn = true;
    audio.stepIdx = 0;
    audio.nextTime = audio.ctx.currentTime + 0.12;
    audio.timer = setInterval(() => {
      if (!audio.ctx || audio.ctx.state !== "running") return;
      if (audio.musicPaused) { audio.nextTime = audio.ctx.currentTime + 0.1; return; }
      while (audio.nextTime < audio.ctx.currentTime + 0.25) {
        playMusicStep(audio.stepIdx, audio.nextTime);
        audio.stepIdx = (audio.stepIdx + 1) % MUSIC_STEPS;
        audio.nextTime += musicStepDur();
      }
    }, 45);
  }

  // ------------------------------------------------------------------ intro score
  // a fast, bright 16-bit style piece written for the opening cutscene (about 9.5 s):
  // A - the run (pumping bass, pulse lead, full drums), a snare-roll slide fill,
  // B - the dark cave (soft bells), C - the question (warm chords and a lifting lead),
  // ending in a big final chord. It is scheduled in one go on its own bus at the current music
  // volume; the normal loop is quiet during the cutscene and comes back after it.
  function fadeScoreBus(bus) {
    if (!audio.ctx || !bus) return;
    const g = bus.gain, now = audio.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.value = 0;
    g.setTargetAtTime(0, now, 0.03);
  }
  function stopIntroScore() { fadeScoreBus(audio.introBus); }
  function stopOutroScore() { fadeScoreBus(audio.outroBus); }
  function startIntroScore() {
    initAudio();
    const c = audio.ctx;
    if (!c) return;
    if (!audio.introBus) {
      audio.introBus = c.createGain();
      audio.introBus.gain.value = 0;
      audio.introBus.connect(audio.master);
    }
    const now = c.currentTime;
    audio.introBus.gain.cancelScheduledValues(now);
    audio.introBus.gain.value = audio.musicVol; // follows the Music Volume slider
    audio.introBus.gain.setValueAtTime(audio.musicVol, now);
    setMusicPaused(true); // the normal loop waits until the cutscene is over
    if (audio.musicVol <= 0.001) return;
    const bus = audio.introBus;
    const t0 = now + 0.05;
    // instrument voices, all on the intro bus
    const lead = (m, t, dur, vol = 0.072) => {
      beep(NOTE(m), dur, { type: "square", vol, at: t0 + t, bus });
      beep(NOTE(m) * 1.006, dur, { type: "sawtooth", vol: vol * 0.4, at: t0 + t, bus });
    };
    const arp = (m, t, dur = 0.16, vol = 0.036) => beep(NOTE(m), dur, { type: "square", vol, at: t0 + t, bus });
    const bass = (m, t, dur = 0.17, vol = 0.17) => {
      beep(NOTE(m), dur, { type: "triangle", vol, at: t0 + t, bus });
      beep(NOTE(m), dur * 0.8, { type: "square", vol: vol * 0.32, at: t0 + t, bus });
    };
    const pad = (m, t, dur = 0.6, vol = 0.045) => beep(NOTE(m), dur, { type: "triangle", vol, at: t0 + t, bus });
    const kick = (t, vol = 0.2) => beep(165, 0.13, { type: "triangle", vol, to: 42, at: t0 + t, bus });
    const snare = (t, vol = 0.07) => { noiseBurst(0.09, { vol, hz: 1900, q: 0.8, at: t0 + t, bus }); beep(190, 0.05, { type: "square", vol: vol * 0.5, at: t0 + t, bus }); };
    const hat = (t, vol = 0.02) => noiseBurst(0.025, { vol, hz: 8000, hp: true, at: t0 + t, bus });
    const crash = (t, vol = 0.055) => noiseBurst(0.65, { vol, hz: 5200, hp: true, at: t0 + t, bus });

    // ---- A: the run (0.0 - 4.0 s), 150 BPM, A minor: Am F C G Am
    const A = [
      // [bass root, arp chord, lead notes]
      [45, [69, 72, 76], [76, 81, 84, 83]], // Am
      [41, [65, 69, 72], [84, 81, 77, 81]], // F
      [48, [67, 72, 76], [79, 84, 88, 86]], // C
      [43, [67, 71, 74], [86, 83, 79, 83]], // G
      [45, [69, 72, 76], [81, 84, 86, 88]], // Am, climbing into the slide
    ];
    for (let b = 0; b < A.length; b++) {
      const [root, ch, mel] = A[b];
      const tb = b * 0.8;
      for (let i = 0; i < 4; i++) {
        const t = tb + i * 0.2;
        bass(i % 2 === 0 ? root : root + 12, t);
        arp(ch[i % 3], t);
        lead(mel[i], t, 0.17);
        hat(t, 0.02);
        hat(t + 0.1, 0.012);
      }
      kick(tb, 0.2); kick(tb + 0.4, 0.17);
      snare(tb + 0.2); snare(tb + 0.6);
    }

    // ---- slide into the cave (4.0 - 4.8 s): snare roll and a fast falling lead
    crash(4.0);
    for (let i = 0; i < 16; i++) snare(4.0 + i * 0.05, 0.028 + i * 0.0026);
    const fall = [88, 86, 84, 83, 81, 79, 77, 76, 74, 72];
    for (let i = 0; i < fall.length; i++) lead(fall[i], 4.0 + i * 0.08, 0.07, 0.06 - i * 0.003);
    kick(4.0, 0.2);

    // ---- B: the dark cave (4.8 - 5.9 s): soft bells in the dark
    bass(45, 4.85, 0.9, 0.07);
    pad(76, 4.85, 0.42, 0.05); pad(81, 5.05, 0.42, 0.05); pad(84, 5.25, 0.42, 0.05);
    pad(88, 5.45, 0.36, 0.045); pad(84, 5.65, 0.3, 0.04); pad(81, 5.8, 0.25, 0.035);

    // ---- C: "Will you help me...?" (5.9 - 8.9 s): warm chords and a lifting lead, C major
    const C = [
      // [bass root, pad chord, lead notes]
      [48, [72, 76, 79, 84], [79, 84]], // C
      [43, [71, 74, 79, 83], [83, 86]], // G
      [45, [69, 72, 76, 81], [84, 81]], // Am
      [41, [69, 72, 77, 81], [81, 84]], // F
      [48, [72, 76, 79, 84], [86, 88]], // C, rising to the final chord
    ];
    for (let b = 0; b < C.length; b++) {
      const [root, ch, mel] = C[b];
      const tb = 5.9 + b * 0.6;
      bass(root, tb, 0.28, 0.15);
      bass(root + 7, tb + 0.3, 0.26, 0.12);
      for (let i = 0; i < 4; i++) pad(ch[i], tb + i * 0.15, 0.14, 0.048);
      lead(mel[0], tb, 0.27, 0.066);
      lead(mel[1], tb + 0.3, 0.27, 0.066);
      kick(tb, 0.13);
      hat(tb + 0.15, 0.014); hat(tb + 0.45, 0.014);
    }
    // snare roll into the big final chord
    for (let i = 0; i < 8; i++) snare(8.5 + i * 0.05, 0.02 + i * 0.004);
    crash(8.9, 0.06);
    bass(48, 8.9, 0.5, 0.2);
    pad(60, 8.9, 0.55, 0.06); pad(64, 8.9, 0.55, 0.055); pad(67, 8.9, 0.55, 0.055);
    lead(84, 8.92, 0.5, 0.075); lead(88, 8.98, 0.46, 0.06);
    kick(8.9, 0.22);
  }

  // ------------------------------------------------------------------ ending score
  // a warm 16-bit style farewell written for the ending cutscene (about 9.5 s): soft pads and rising
  // bells while Kanu glows, a gentle tune for the wave (F G Am F G), an upward flourish as the teal
  // ball shoots up, a big warm launch chord at the fade to black, twinkling bells on the text, then
  // a closing phrase (C F G) that lands on a long final C major chord. Same bus method as the intro.
  function startOutroScore() {
    initAudio();
    const c = audio.ctx;
    if (!c) return;
    if (!audio.outroBus) {
      audio.outroBus = c.createGain();
      audio.outroBus.gain.value = 0;
      audio.outroBus.connect(audio.master);
    }
    const now = c.currentTime;
    // the warm ending mix sits a little under full scale (0.7) so it stays gentle next to the level loop
    const outGain = audio.musicVol * 0.7;
    audio.outroBus.gain.cancelScheduledValues(now);
    audio.outroBus.gain.value = outGain; // follows the Music Volume slider
    audio.outroBus.gain.setValueAtTime(outGain, now);
    setMusicPaused(true, 0.2); // the level loop fades out gently under the ending music
    if (audio.musicVol <= 0.001) return;
    const bus = audio.outroBus;
    const t0 = now + 0.4;
    const bell = (m, t, dur = 0.5, vol = 0.065) => {
      beep(NOTE(m), dur, { type: "triangle", vol, at: t0 + t, bus });
      beep(NOTE(m) * 2.002, dur * 0.45, { type: "triangle", vol: vol * 0.2, at: t0 + t, bus });
    };
    const lead = (m, t, dur = 0.22, vol = 0.06) => beep(NOTE(m), dur, { type: "square", vol, at: t0 + t, bus });
    // pads and bass hold their level (hold) before fading, so the chords stay warm and full instead of
    // turning into short plucks
    const pad = (m, t, dur = 0.6, vol = 0.05, hold = 0) => beep(NOTE(m), dur, { type: "triangle", vol, hold, at: t0 + t, bus });
    const bass = (m, t, dur = 0.4, vol = 0.16, hold = 0) => beep(NOTE(m), dur, { type: "triangle", vol, hold, at: t0 + t, bus });
    const kick = (t, vol = 0.1) => beep(150, 0.11, { type: "triangle", vol, to: 45, at: t0 + t, bus });
    const hat = (t, vol = 0.011) => noiseBurst(0.03, { vol, hz: 7500, hp: true, at: t0 + t, bus });
    const shimmer = (t, vol = 0.025) => noiseBurst(0.5, { vol, hz: 6000, hp: true, at: t0 + t, bus });

    // ---- awakening (0.0 - 1.5 s): soft C major pads and rising bells as the teal glow builds
    bass(48, 0.05, 1.35, 0.15, 0.7);
    pad(64, 0.05, 1.35, 0.052, 0.6); pad(67, 0.05, 1.35, 0.05, 0.6); pad(72, 0.05, 1.35, 0.05, 0.6); pad(76, 0.18, 1.2, 0.04, 0.5);
    bell(79, 0.3, 0.5, 0.075); bell(84, 0.55, 0.5, 0.08); bell(88, 0.8, 0.5, 0.08); bell(91, 1.05, 0.5, 0.085); bell(96, 1.3, 0.45, 0.07);
    shimmer(0.35, 0.03);

    // ---- the wave goodbye (1.5 - 3.9 s): F G Am F G, warm pads, gentle beat and a sweet climbing tune
    const W = [
      [41, [65, 69, 72, 77], [69, 72]], // F
      [43, [67, 71, 74, 79], [74, 79]], // G
      [45, [69, 72, 76, 81], [81, 84]], // Am
      [41, [65, 69, 72, 77], [81, 84]], // F
      [43, [67, 71, 74, 79], [83, 86]], // G
    ];
    for (let b = 0; b < W.length; b++) {
      const [root, ch, mel] = W[b];
      const tb = 1.5 + b * 0.48;
      bass(root, tb, 0.34, 0.18, 0.17); bass(root + 7, tb + 0.24, 0.2, 0.1);
      for (let i = 0; i < 4; i++) pad(ch[i], tb + i * 0.11, 0.44, 0.055, 0.17);
      lead(mel[0], tb, 0.21, 0.068); lead(mel[1], tb + 0.24, 0.21, 0.068);
      kick(tb, 0.11); kick(tb + 0.24, 0.075);
      hat(tb + 0.12, 0.012); hat(tb + 0.36, 0.012);
    }

    // ---- lift-off (3.9 - 4.7 s): the teal ball shoots up on a rising C major flourish
    bass(48, 3.9, 0.6, 0.18, 0.25); kick(3.9, 0.14); shimmer(3.9, 0.04);
    const rise = [72, 76, 79, 84, 88, 91, 96];
    for (let i = 0; i < rise.length; i++) { lead(rise[i], 3.9 + i * 0.075, 0.16, 0.07 - i * 0.004); bell(rise[i], 3.9 + i * 0.075, 0.3, 0.05); }

    // ---- launch chord as the screen fades to black (4.62 s): big warm C major that rings out
    bass(48, 4.62, 0.9, 0.18, 0.45); pad(60, 4.62, 0.9, 0.06, 0.45); pad(64, 4.62, 0.9, 0.058, 0.45); pad(67, 4.62, 0.9, 0.058, 0.45); pad(72, 4.62, 0.9, 0.055, 0.45);
    bell(84, 4.62, 0.65, 0.085); bell(88, 4.76, 0.55, 0.065); shimmer(4.62, 0.035); kick(4.62, 0.13); hat(4.86, 0.012);

    // ---- the thank-you text (5.42 - 6.45 s): twinkling bells over soft pads
    bass(41, 5.42, 0.64, 0.13, 0.3);
    pad(65, 5.42, 0.64, 0.048, 0.22); pad(69, 5.42, 0.64, 0.045, 0.22); pad(72, 5.42, 0.64, 0.045, 0.22); pad(76, 5.42, 0.64, 0.04, 0.22);
    bell(88, 5.45, 0.5, 0.085); bell(84, 5.7, 0.5, 0.075); bell(79, 5.95, 0.45, 0.07); bell(84, 6.2, 0.5, 0.075);
    bass(43, 6.02, 0.46, 0.09, 0.2);
    pad(67, 6.02, 0.46, 0.042, 0.15); pad(71, 6.02, 0.46, 0.042, 0.15); pad(74, 6.02, 0.46, 0.042, 0.15);
    hat(5.45, 0.01); hat(5.95, 0.01);

    // ---- closing phrase (6.5 - 8.0 s): C F G, then a long final C major chord
    const E = [
      [48, [64, 67, 72, 76], [76, 79]], // C
      [41, [65, 69, 72, 77], [77, 81]], // F
      [43, [67, 71, 74, 79], [79, 83]], // G
    ];
    for (let b = 0; b < E.length; b++) {
      const [root, ch, mel] = E[b];
      const tb = 6.5 + b * 0.5;
      bass(root, tb, 0.36, 0.16, 0.18);
      for (let i = 0; i < 4; i++) pad(ch[i], tb + i * 0.11, 0.48, 0.05, 0.18);
      lead(mel[0], tb, 0.22, 0.062); lead(mel[1], tb + 0.24, 0.22, 0.062);
      kick(tb, 0.09); hat(tb + 0.24, 0.011);
    }
    bass(48, 8.0, 1.3, 0.19, 0.6);
    pad(60, 8.0, 1.35, 0.06, 0.55); pad(64, 8.0, 1.35, 0.058, 0.55); pad(67, 8.0, 1.35, 0.058, 0.55); pad(72, 8.0, 1.35, 0.055, 0.55); pad(76, 8.02, 1.25, 0.042, 0.5);
    lead(84, 8.0, 0.95, 0.06); lead(88, 8.08, 0.85, 0.05);
    bell(84, 8.0, 1.1, 0.085); bell(88, 8.16, 0.95, 0.07); bell(91, 8.32, 0.8, 0.06);
    kick(8.0, 0.16); shimmer(8.0, 0.04); hat(8.24, 0.011); hat(8.5, 0.011); hat(8.76, 0.008);
  }

  // ------------------------------------------------------------------ title screen + options menu
  const UI = {
    panel: { x: 150, y: 10, w: 340, h: 332 },
    music: { x: 206, y: 80, w: 224, h: 10 },
    sfx: { x: 206, y: 118, w: 224, h: 10 },
    shake: { x: 206, y: 144, w: 224, h: 24 },       // Screen Shake: ON / OFF
    easy: { x: 206, y: 172, w: 224, h: 24 },        // Easier Mode: 2 extra hearts
    timer: { x: 206, y: 200, w: 224, h: 24 },       // Run Timer on screen: ON / OFF
    back: { x: 272, y: 262, w: 96, h: 26 },
    faintAgain: { x: 220, y: 172, w: 200, h: 36 },  // Try Again on the fainted screen
    faintTitle: { x: 220, y: 218, w: 200, h: 28 },  // Title on the fainted screen
    levelsBack: { x: 272, y: 298, w: 96, h: 24 },   // Back on the Levels screen
    finaleShare: { x: 250, y: 232, w: 140, h: 26 }, // Share button on the results board
    pause: {
      panel: { x: 188, y: 56, w: 264, h: 240 },
      resume: { x: 232, y: 136, w: 176, h: 26 },
      restart: { x: 232, y: 166, w: 176, h: 26 },
      options: { x: 232, y: 196, w: 176, h: 26 },
      title: { x: 232, y: 226, w: 176, h: 26 },
    },
  };
  // title screen rows: the first row is the big button, the other rows are smaller. The saved-run menu has one more row.
  const TITLE_ROWS_SAVED = ["continue", "new", "levels", "options", "share"];
  const TITLE_ROWS_FRESH = ["start", "levels", "options", "share"];
  const TITLE_LABELS = { continue: "Continue", new: "New Game", start: "Start", levels: "Levels", options: "Options", share: "Share" };
  function titleLayout() {
    const ids = savedRun ? TITLE_ROWS_SAVED : TITLE_ROWS_FRESH;
    const top = savedRun ? 140 : 154;
    const out = [];
    for (let i = 0; i < ids.length; i++) {
      const r = i === 0 ? { x: 244, y: top, w: 152, h: 32 } : { x: 258, y: top + 14 + i * 26, w: 124, h: 22 };
      out.push({ id: ids[i], r });
    }
    return out;
  }
  const PAUSE_BUTTONS = [UI.pause.resume, UI.pause.restart, UI.pause.options, UI.pause.title];
  const menu = { sel: 0, drag: -1, down: false };

  // ------------------------------------------------------------------ comfort settings (kept on this device)
  // Screen shake, Easier Mode (2 extra hearts) and the Run Timer on screen. Like the volume settings they are saved in localStorage.
  const BASE_HEARTS = 5;
  const comfort = { shake: true, easy: false, timer: false };
  try {
    comfort.shake = localStorage.getItem("kanu_shake") !== "0";
    comfort.easy = localStorage.getItem("kanu_easy") === "1";
    comfort.timer = localStorage.getItem("kanu_timer") === "1";
  } catch (e) { /* default: shake on, normal mode, run timer hidden */ }
  function saveComfort() {
    try {
      localStorage.setItem("kanu_shake", comfort.shake ? "1" : "0");
      localStorage.setItem("kanu_easy", comfort.easy ? "1" : "0");
      localStorage.setItem("kanu_timer", comfort.timer ? "1" : "0");
    } catch (e) {}
  }
  function setShake(on, quiet) {
    comfort.shake = !!on;
    if (!quiet) saveComfort();
    if (!comfort.shake) game.shake = 0; // stop the shake at once
  }
  function setEasy(on, quiet) {
    comfort.easy = !!on;
    if (!quiet) saveComfort();
    const old = game.maxHp, mh = BASE_HEARTS + (comfort.easy ? 2 : 0);
    game.maxHp = mh;
    if (mh > old) game.hp = Math.min(mh, game.hp + (mh - old)); // turning it on adds the two hearts right away
    if (game.hp > mh) game.hp = mh;
  }
  function setTimer(on, quiet) {
    comfort.timer = !!on; // show the run time in the top-left corner while playing
    if (!quiet) saveComfort();
  }
  setEasy(comfort.easy, true); // apply a saved Easier Mode setting to the hearts

  // ------------------------------------------------------------------ saved run (progress)
  // The run in progress is kept in localStorage, so "Continue" on the title screen resumes at the
  // same level with the same rainbow gems and the Dash Claw. It survives closing the tab and fainting.
  const SAVE_KEY = "kanu_save_v1";
  let savedRun = null; // { level, gems, hasDash } or null when there is nothing to continue
  function readSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || typeof s !== "object") return null;
      const level = Math.floor(Number(s.level));
      if (!(level >= 0 && level < LEVELS.length)) return null;
      return { level, gems: clamp(Math.floor(Number(s.gems) || 0), 0, LEVELS.length), hasDash: !!s.hasDash,
        runT: Math.max(0, Number(s.runT) || 0), faints: Math.max(0, Math.floor(Number(s.faints) || 0)) };
    } catch (e) { return null; }
  }
  function writeSave() {
    savedRun = { level: clamp(game.level, 0, LEVELS.length - 1), gems: clamp(game.gems, 0, LEVELS.length), hasDash: !!game.hasDash,
      runT: Math.round(game.runT * 100) / 100, faints: game.faints };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(savedRun)); } catch (e) {}
  }
  function clearSave() {
    savedRun = null;
    try { if (typeof localStorage.removeItem === "function") localStorage.removeItem(SAVE_KEY); } catch (e) {}
  }

  // best run time on this device, in seconds; null when the game has not been beaten here yet
  const BEST_KEY = "kanu_best_time";
  function readBestTime() {
    try {
      const v = parseFloat(localStorage.getItem(BEST_KEY));
      return isFinite(v) && v >= 0 ? v : null;
    } catch (e) { return null; }
  }
  function writeBestTime(sec) {
    try { localStorage.setItem(BEST_KEY, String(sec)); } catch (e) {}
  }
  // run time as minutes and seconds, e.g. 24:10
  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60), r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }

  // ------------------------------------------------------------------ sharing and cleared levels (kept on this device)
  const SHARE_URL = "https://kanucanoe101.github.io/kanu-canoe-escape/";
  const GAME_TITLE = "The Kanu Canoe Escape";
  const share = { msg: "", t: 0 }; // short "Copied!" note under the title screen / end board (seconds left)
  function shareNote(msg) { share.msg = msg; share.t = 2.2; }
  function copyText(text, okMsg) {
    const legacy = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand && document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) shareNote(okMsg);
      } catch (e) { /* copying was blocked */ }
    };
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => shareNote(okMsg), legacy);
    } else legacy();
  }
  // Title screen Share row: shares the link. End board Share button: shares the run line with the link.
  // On a phone the phone's own share menu opens; on a computer the text is copied and a small note shows.
  function shareGame(text, isLink) {
    const note = isLink ? "Link copied!" : "Copied!";
    const ua = typeof navigator !== "undefined" && navigator.userAgent ? navigator.userAgent : "";
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const phone = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    if (phone && typeof navigator !== "undefined" && typeof navigator.share === "function") {
      let pr = null;
      try {
        pr = navigator.share(isLink
          ? { title: GAME_TITLE, text: "The Kanu Canoe Escape - help Kanu regain his power and get home!", url: SHARE_URL }
          : { title: GAME_TITLE, text, url: SHARE_URL });
      } catch (e) { pr = null; }
      if (pr && typeof pr.then === "function") {
        pr.catch((err) => { if (!err || err.name !== "AbortError") copyText(isLink ? SHARE_URL : text + " " + SHARE_URL, note); });
        return;
      }
      if (pr !== null) return;
    }
    copyText(isLink ? SHARE_URL : text + " " + SHARE_URL, note);
  }
  // levels the player has cleared in a normal run; the Levels row on the title screen replays them
  const CLEARED_KEY = "kanu_cleared_v1";
  let clearedLevels = [];
  function readCleared() {
    try {
      const a = JSON.parse(localStorage.getItem(CLEARED_KEY) || "[]");
      if (!Array.isArray(a)) return [];
      const out = [];
      for (const v of a) { const i = Math.floor(Number(v)); if (i >= 0 && i < LEVELS.length && !out.includes(i)) out.push(i); }
      out.sort((x, y) => x - y);
      return out;
    } catch (e) { return []; }
  }
  function writeCleared() { try { localStorage.setItem(CLEARED_KEY, JSON.stringify(clearedLevels)); } catch (e) {} }
  function markCleared(idx) {
    if (!(idx >= 0 && idx < LEVELS.length) || clearedLevels.includes(idx)) return;
    clearedLevels.push(idx); clearedLevels.sort((x, y) => x - y); writeCleared();
  }
  function isCleared(idx) { return clearedLevels.includes(idx); }

  function startNewGame(quiet) {
    press.jump = press.dash = press.bolt = press.confirm = false;
    clearSave(); // a new run starts over and replaces the old save
    game.hp = game.maxHp;
    game.hasDash = false; game.hasLightning = false;
    game.dashTaken = false;
    game.gems = 0;
    game.practice = false; // a normal run counts for the save, the Levels unlocks and the best time
    game.runT = 0; game.faints = 0; // a new run starts a fresh timer and faint count
    game.lanternsGone = [];
    game.state = "play";
    canvas.style.cursor = "default";
    stopIntroScore();
    stopOutroScore();
    setMusicPaused(false);
    if (!quiet) sfx("start");
    enterLevel(0);
  }
  // Continue: resume the saved run at its level, with its gems and the Dash Claw
  function continueGame(quiet) {
    if (!savedRun) return;
    press.jump = press.dash = press.bolt = press.confirm = false;
    game.hp = game.maxHp;
    game.hasDash = !!savedRun.hasDash; game.dashTaken = !!savedRun.hasDash;
    game.hasLightning = false;
    game.gems = clamp(savedRun.gems | 0, 0, LEVELS.length);
    game.runT = savedRun.runT || 0; game.faints = savedRun.faints || 0; // the timer and faint count carry on
    game.practice = false; // a continued run is a normal run
    game.lanternsGone = [];
    game.state = "play";
    canvas.style.cursor = "default";
    stopIntroScore();
    stopOutroScore();
    setMusicPaused(false);
    if (!quiet) sfx("start");
    enterLevel(savedRun.level);
  }
  // Levels screen: play one cleared level as a practice run. It never touches the saved run or the best time.
  function startLevelFromMenu(idx, quiet) {
    press.jump = press.dash = press.bolt = press.confirm = false;
    game.practice = true;
    game.hp = game.maxHp;
    const hasClaw = idx >= 2; // the Dash Claw sits in level 2 (index 1)
    game.hasDash = hasClaw; game.dashTaken = hasClaw;
    game.hasLightning = false;
    game.gems = idx; // the same gem count as in a normal run that reached this level
    game.runT = 0; game.faints = 0;
    game.lanternsGone = [];
    game.state = "play";
    canvas.style.cursor = "default";
    stopIntroScore();
    stopOutroScore();
    setMusicPaused(false);
    if (!quiet) sfx("start");
    enterLevel(idx);
  }
  function openLevels() {
    game.state = "levels";
    menu.sel = clearedLevels.length ? clearedLevels[0] : 0; // start on the first cleared level
  }
  function leaveLevels() {
    game.state = "title";
    menu.sel = savedRun ? 2 : 1; // the Levels row on the title screen
    canvas.style.cursor = "default";
  }
  // what a title screen row does (Enter, or a click on the row)
  function titlePick(id) {
    if (id === "continue") { if (savedRun) continueGame(); }
    else if (id === "start" || id === "new") startIntro();
    else if (id === "levels") { sfx("menuConfirm"); openLevels(); }
    else if (id === "options") { game.optionsFrom = "title"; game.state = "options"; menu.sel = 0; sfx("menuConfirm"); }
    else if (id === "share") { sfx("menuConfirm"); shareGame("", true); }
  }
  function setSlider(which, v) {
    const before = which === 0 ? audio.musicVol : audio.sfxVol;
    if (which === 0) setMusicVol(v); else setSfxVol(v);
    const after = which === 0 ? audio.musicVol : audio.sfxVol;
    if (Math.abs(after - before) > 0.001) sfx("volTick");
  }
  function sliderFromX(which, x) {
    const r = which === 0 ? UI.music : UI.sfx;
    setSlider(which, clamp((x - r.x) / r.w, 0, 1));
  }
  function updateMenu() {
    // the bear idles on the left of the title screen (not when Options is opened from the pause screen)
    if (!(game.state === "options" && game.optionsFrom === "pause")) {
      p.anim = "idle";
      p.animT += STEP;
      p.x = 104; p.y = 300;
      p.duck = false; p.hurtT = 0; p.invuln = 0; p.landLock = 0; p.facing = 1; p.dashT = 0; p.onGround = true;
    }
    if (game.state === "title") {
      const n = titleLayout().length;
      menu.sel = clamp(menu.sel, 0, n - 1);
      if (press.menuUp) { menu.sel = (menu.sel + n - 1) % n; sfx("menuMove"); }
      if (press.menuDown) { menu.sel = (menu.sel + 1) % n; sfx("menuMove"); }
      if (press.confirm) titlePick(titleLayout()[menu.sel].id);
    } else if (game.state === "levels") {
      // Levels screen: 13 level tiles 0..12 and the Back button at index 13
      const back = LEVELS.length;
      menu.sel = clamp(menu.sel, 0, back);
      if (press.menuLeft || press.menuRight) {
        if (menu.sel < back) {
          const row = Math.floor(menu.sel / 4), col = menu.sel % 4, nc = col + (press.menuRight ? 1 : -1);
          if (nc >= 0 && nc < 4 && row * 4 + nc < LEVELS.length) { menu.sel = row * 4 + nc; sfx("menuMove"); }
        }
      }
      if (press.menuUp) {
        if (menu.sel === back) { menu.sel = back - 1; sfx("menuMove"); }
        else if (menu.sel - 4 >= 0) { menu.sel -= 4; sfx("menuMove"); }
      }
      if (press.menuDown) {
        if (menu.sel < back) {
          if (menu.sel + 4 < LEVELS.length) menu.sel += 4; else menu.sel = back; // no tile below: the Back button
          sfx("menuMove");
        }
      }
      if (press.confirm) {
        if (menu.sel === back) { sfx("menuBack"); leaveLevels(); }
        else if (isCleared(menu.sel)) { sfx("menuConfirm"); startLevelFromMenu(menu.sel); }
      }
      if (press.back) { sfx("menuBack"); leaveLevels(); }
    } else {
      // Options rows: 0 music, 1 sound FX, 2 screen shake, 3 Easier Mode, 4 run timer, 5 Back
      const rows = 6;
      menu.sel = clamp(menu.sel, 0, rows - 1);
      if (press.menuUp) { menu.sel = (menu.sel + rows - 1) % rows; sfx("menuMove"); }
      if (press.menuDown) { menu.sel = (menu.sel + 1) % rows; sfx("menuMove"); }
      const d = (press.menuRight ? 1 : 0) - (press.menuLeft ? 1 : 0);
      if (d !== 0) {
        if (menu.sel === 0) setSlider(0, audio.musicVol + d * 0.05);
        else if (menu.sel === 1) setSlider(1, audio.sfxVol + d * 0.05);
        else if (menu.sel === 2 && comfort.shake !== (d > 0)) { setShake(d > 0); sfx("menuConfirm"); }
        else if (menu.sel === 3 && comfort.easy !== (d > 0)) { setEasy(d > 0); sfx("menuConfirm"); }
        else if (menu.sel === 4 && comfort.timer !== (d > 0)) { setTimer(d > 0); sfx("menuConfirm"); }
      }
      if (press.confirm) {
        if (menu.sel === 5) { leaveOptions(); sfx("menuBack"); }
        else if (menu.sel === 2) { setShake(!comfort.shake); sfx("menuConfirm"); }
        else if (menu.sel === 3) { setEasy(!comfort.easy); sfx("menuConfirm"); }
        else if (menu.sel === 4) { setTimer(!comfort.timer); sfx("menuConfirm"); }
        else sfx("menuConfirm");
      }
      if (press.back) { leaveOptions(); sfx("menuBack"); }
    }
    press.jump = press.dash = press.bolt = press.confirm = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = press.back = press.pause = false;
  }
  function leaveOptions() {
    if (game.optionsFrom === "pause") { game.state = "pause"; menu.sel = 2; }
    else { game.state = "title"; menu.sel = savedRun ? 3 : 2; } // the Options row on the title screen
  }

  // in-game pause screen: Resume, Restart Level, Options (volumes), Return to Title
  function pauseGame() {
    game.state = "pause";
    menu.sel = 0;
    touchClear();
    setMusicPaused(true);
    sfx("menuConfirm");
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
  }
  function resumeGame() {
    game.state = "play";
    menu.sel = 0;
    setMusicPaused(false);
    keys.clear();
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
  }
  function restartLevelFromPause() {
    game.state = "play";
    menu.sel = 0;
    setMusicPaused(false);
    game.hp = game.maxHp;
    enterLevel(game.level); // fresh random layout for the same level, abilities stay
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
  }
  function updatePause() {
    if (press.menuUp) { menu.sel = (menu.sel + 3) % 4; sfx("menuMove"); }
    if (press.menuDown) { menu.sel = (menu.sel + 1) % 4; sfx("menuMove"); }
    if (press.back || press.pause) {
      resumeGame();
    } else if (press.confirm) {
      if (menu.sel === 0) { sfx("menuConfirm"); resumeGame(); return; }
      if (menu.sel === 1) { sfx("menuConfirm"); restartLevelFromPause(); return; }
      if (menu.sel === 2) { game.optionsFrom = "pause"; game.state = "options"; menu.sel = 0; sfx("menuConfirm"); }
      else { sfx("menuBack"); returnToTitle(); return; }
    }
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
  }

  // mouse / touch on the title and options screens
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * VIEW_W / r.width, y: (e.clientY - r.top) * VIEW_H / r.height };
  }
  function inRect(pos, r, pad) {
    const pd = pad || 0;
    return pos.x >= r.x - pd && pos.x <= r.x + r.w + pd && pos.y >= r.y - pd && pos.y <= r.y + r.h + pd;
  }
  const SLIDER_HIT = [
    { x: UI.music.x, y: UI.music.y - 10, w: UI.music.w, h: UI.music.h + 20 },
    { x: UI.sfx.x, y: UI.sfx.y - 10, w: UI.sfx.w, h: UI.sfx.h + 20 },
  ];
  // HUD buttons at the top right, under the coins and gem counter: sound on/off, fullscreen, pause (touch screens)
  const HUD_BTN = {
    mute: { x: VIEW_W - 32, y: 44, w: 24, h: 24 },
    full: { x: VIEW_W - 58, y: 44, w: 24, h: 24 },
    pause: { x: VIEW_W - 84, y: 44, w: 24, h: 24 },
  };
  const wrapEl = document.getElementById("wrap");
  function fullscreenOn() { return !!(document.fullscreenElement && document.fullscreenElement === wrapEl); }
  function fullscreenAvailable() { return !!(document.fullscreenEnabled && wrapEl && typeof wrapEl.requestFullscreen === "function"); }
  function toggleFullscreen() {
    if (!fullscreenAvailable()) return;
    try {
      if (document.fullscreenElement) { const r = document.exitFullscreen && document.exitFullscreen(); if (r && r.catch) r.catch(() => {}); }
      else { const r = wrapEl.requestFullscreen(); if (r && r.catch) r.catch(() => {}); }
    } catch (e) { /* fullscreen was refused */ }
  }
  canvas.addEventListener("pointerdown", (e) => {
    unlockAudio();
    const pos = pointerPos(e);
    if (e.pointerType === "touch") touchMode = true; // the first touch turns the on-screen buttons on
    if (game.state === "play") {
      // the small HUD buttons and the touch controls; a mouse click on the level itself does nothing
      if (inRect(pos, HUD_BTN.mute, 4)) { toggleMute(); return; }
      if (fullscreenAvailable() && inRect(pos, HUD_BTN.full, 4)) { toggleFullscreen(); return; }
      if (touchMode && inRect(pos, HUD_BTN.pause, 4)) { pauseGame(); return; }
      if (touchMode) touchPress(e, pos);
      return;
    }
    if (game.state === "finale") {
      if (game.finaleBoard) {
        if (!game.practice && inRect(pos, UI.finaleShare, 4)) { sfx("menuConfirm"); shareGame("I got Kanu home in " + fmtTime(game.runT) + ". Can you beat it?", false); return; }
        press.confirm = true; // a click or tap elsewhere on the results board returns to the title screen
      }
      return;
    }
    if (game.state === "faint") {
      // click or tap a choice on the fainted screen
      menu.down = true;
      if (inRect(pos, UI.faintAgain, 4)) { game.faintSel = 0; faintPick(0); }
      else if (inRect(pos, UI.faintTitle, 4)) { game.faintSel = 1; faintPick(1); }
      return;
    }
    menu.down = true;
    if (game.state === "title") {
      const items = titleLayout();
      for (let i = 0; i < items.length; i++) if (inRect(pos, items[i].r, 6)) { menu.sel = i; titlePick(items[i].id); return; }
    } else if (game.state === "levels") {
      for (let i = 0; i < LEVELS.length; i++) {
        if (inRect(pos, levelTile(i), 3)) { menu.sel = i; if (isCleared(i)) { sfx("menuConfirm"); startLevelFromMenu(i); } return; }
      }
      if (inRect(pos, UI.levelsBack, 5)) { menu.sel = LEVELS.length; sfx("menuBack"); leaveLevels(); }
    } else if (game.state === "pause") {
      const i = pauseHit(pos);
      if (i >= 0) { menu.sel = i; pausePick(i); }
    } else if (game.state === "options") {
      if (inRect(pos, SLIDER_HIT[0])) { menu.sel = 0; menu.drag = 0; sliderFromX(0, pos.x); }
      else if (inRect(pos, SLIDER_HIT[1])) { menu.sel = 1; menu.drag = 1; sliderFromX(1, pos.x); }
      else if (inRect(pos, UI.shake, 4)) { menu.sel = 2; setShake(!comfort.shake); sfx("menuConfirm"); }
      else if (inRect(pos, UI.easy, 4)) { menu.sel = 3; setEasy(!comfort.easy); sfx("menuConfirm"); }
      else if (inRect(pos, UI.timer, 4)) { menu.sel = 4; setTimer(!comfort.timer); sfx("menuConfirm"); }
      else if (inRect(pos, UI.back, 6)) { leaveOptions(); sfx("menuBack"); }
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (game.state === "play") {
      const pos = pointerPos(e);
      const over = inRect(pos, HUD_BTN.mute, 4) || (fullscreenAvailable() && inRect(pos, HUD_BTN.full, 4)) || (touchMode && inRect(pos, HUD_BTN.pause, 4));
      canvas.style.cursor = over && e.pointerType !== "touch" ? "pointer" : "default";
      return;
    }
    if (game.state === "finale") {
      const pos = pointerPos(e);
      const onShare = game.finaleBoard && !game.practice && inRect(pos, UI.finaleShare, 4);
      canvas.style.cursor = onShare && e.pointerType !== "touch" ? "pointer" : "default";
      return;
    }
    if (game.state !== "title" && game.state !== "levels" && game.state !== "pause" && game.state !== "options" && game.state !== "faint") return;
    const pos = pointerPos(e);
    if (game.state === "faint") {
      const onAgain = inRect(pos, UI.faintAgain, 4), onTitle = inRect(pos, UI.faintTitle, 4);
      if (!menu.down) { if (onAgain) game.faintSel = 0; else if (onTitle) game.faintSel = 1; }
      canvas.style.cursor = onAgain || onTitle ? "pointer" : "default";
      return;
    }
    if (game.state === "title") {
      let hit = -1;
      const items = titleLayout();
      for (let i = 0; i < items.length; i++) if (inRect(pos, items[i].r, 6)) { hit = i; break; }
      if (hit >= 0 && !menu.down) menu.sel = hit;
      canvas.style.cursor = hit >= 0 ? "pointer" : "default";
    } else if (game.state === "levels") {
      let hit = -1;
      for (let i = 0; i < LEVELS.length; i++) if (inRect(pos, levelTile(i), 3)) { hit = i; break; }
      if (hit >= 0) {
        if (!menu.down) menu.sel = hit;
        canvas.style.cursor = isCleared(hit) ? "pointer" : "default";
      } else if (inRect(pos, UI.levelsBack, 5)) {
        if (!menu.down) menu.sel = LEVELS.length;
        canvas.style.cursor = "pointer";
      } else canvas.style.cursor = "default";
    } else if (game.state === "pause") {
      const i = pauseHit(pos);
      if (i >= 0 && !menu.down) menu.sel = i;
      canvas.style.cursor = i >= 0 ? "pointer" : "default";
    } else {
      if (menu.down && menu.drag >= 0) { sliderFromX(menu.drag, pos.x); return; }
      const onShake = inRect(pos, UI.shake, 4), onEasy = inRect(pos, UI.easy, 4), onTimer = inRect(pos, UI.timer, 4), onBack = inRect(pos, UI.back, 6);
      if (inRect(pos, SLIDER_HIT[0])) menu.sel = 0;
      else if (inRect(pos, SLIDER_HIT[1])) menu.sel = 1;
      else if (onShake) menu.sel = 2;
      else if (onEasy) menu.sel = 3;
      else if (onTimer) menu.sel = 4;
      else if (onBack) menu.sel = 5;
      canvas.style.cursor = inRect(pos, SLIDER_HIT[0]) || inRect(pos, SLIDER_HIT[1]) || onShake || onEasy || onTimer || onBack ? "pointer" : "default";
    }
  });
  function pauseHit(pos) {
    for (let i = 0; i < PAUSE_BUTTONS.length; i++) if (inRect(pos, PAUSE_BUTTONS[i], 5)) return i;
    return -1;
  }
  function pausePick(i) {
    if (i === 0) { sfx("menuConfirm"); resumeGame(); }
    else if (i === 1) { sfx("menuConfirm"); restartLevelFromPause(); }
    else if (i === 2) { game.optionsFrom = "pause"; game.state = "options"; menu.sel = 0; sfx("menuConfirm"); }
    else if (i === 3) { sfx("menuBack"); returnToTitle(); }
  }
  window.addEventListener("pointerup", (e) => { menu.down = false; menu.drag = -1; touchRelease(e); });
  window.addEventListener("pointercancel", (e) => { menu.down = false; menu.drag = -1; touchRelease(e); });

  function drawButton(g, r, label, active, fs) {
    g.fillStyle = active ? "#ffd166" : "rgba(18,14,30,0.85)";
    g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = active ? "#fff3c4" : "#ffd166";
    g.fillRect(r.x, r.y, r.w, 2); g.fillRect(r.x, r.y + r.h - 2, r.w, 2);
    g.fillRect(r.x, r.y, 2, r.h); g.fillRect(r.x + r.w - 2, r.y, 2, r.h);
    g.fillStyle = active ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.06)";
    g.fillRect(r.x + 2, r.y + 2, r.w - 4, Math.floor(r.h / 2) - 2);
    g.font = "bold " + (fs || 14) + 'px "Courier New", monospace';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = active ? "#1a1426" : "#eafff9";
    g.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 1);
    if (active) {
      const ay = Math.round(r.y + r.h / 2);
      g.fillStyle = "#ffd166";
      g.fillRect(r.x - 14, ay - 3, 2, 6); g.fillRect(r.x - 11, ay - 2, 2, 4); g.fillRect(r.x - 8, ay - 1, 2, 2);
      g.fillRect(r.x + r.w + 12, ay - 3, 2, 6); g.fillRect(r.x + r.w + 9, ay - 2, 2, 4); g.fillRect(r.x + r.w + 6, ay - 1, 2, 2);
    }
  }
  function drawSlider(g, r, label, v, active) {
    g.font = 'bold 11px "Courier New", monospace';
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillStyle = active ? "#ffd166" : "#cfe9e3";
    g.fillText(label, r.x, r.y - 12);
    g.textAlign = "right";
    g.fillStyle = active ? "#fff3c4" : "#9fb4c9";
    g.fillText(Math.round(v * 100) + "%", r.x + r.w, r.y - 12);
    g.fillStyle = "#120e20";
    g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = active ? "#ffd166" : "#5fdfc3";
    const fw = Math.round(r.w * v);
    if (fw > 1) g.fillRect(r.x + 1, r.y + 1, fw - 1, r.h - 2);
    g.fillStyle = "rgba(0,0,0,0.35)";
    for (let i = 1; i < 10; i++) g.fillRect(r.x + Math.round(r.w * i / 10), r.y + 1, 1, r.h - 2);
    g.fillStyle = active ? "#ffd166" : "#3a2f52";
    g.fillRect(r.x, r.y, r.w, 1); g.fillRect(r.x, r.y + r.h - 1, r.w, 1);
    g.fillRect(r.x, r.y, 1, r.h); g.fillRect(r.x + r.w - 1, r.y, 1, r.h);
    const kx = Math.round(r.x + r.w * v);
    g.fillStyle = active ? "#fff3c4" : "#eafff9";
    g.fillRect(kx - 3, r.y - 4, 6, r.h + 8);
    g.fillStyle = active ? "#ffd166" : "#5fdfc3";
    g.fillRect(kx - 1, r.y - 2, 2, r.h + 4);
  }
  function drawPause(g) {
    g.fillStyle = "rgba(8,6,16,0.62)";
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    const pn = UI.pause.panel;
    g.fillStyle = "#1c1630";
    g.fillRect(pn.x, pn.y, pn.w, pn.h);
    g.fillStyle = "#ffd166";
    g.fillRect(pn.x, pn.y, pn.w, 2); g.fillRect(pn.x, pn.y + pn.h - 2, pn.w, 2);
    g.fillRect(pn.x, pn.y, 2, pn.h); g.fillRect(pn.x + pn.w - 2, pn.y, 2, pn.h);
    g.fillStyle = "#a2f4e2";
    g.fillRect(pn.x + 2, pn.y + 2, pn.w - 4, 1);
    g.font = 'bold 20px "Courier New", monospace';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#ffe6a6";
    g.fillText("Paused", VIEW_W / 2, pn.y + 28);
    g.font = 'bold 10px "Courier New", monospace';
    g.fillStyle = "#9fb4c9";
    g.fillText("Level " + (game.level + 1) + " - " + LEVELS[game.level].name + (game.practice ? "  (practice)" : ""), VIEW_W / 2, pn.y + 48);
    // the run so far: current time (the timer is stopped in pause) and the best time, or Practice run in the Levels mode
    g.font = 'bold 10px "Courier New", monospace';
    const tTxt = "Time " + fmtTime(game.runT);
    const bestNow = readBestTime();
    const bTxt = game.practice ? "Practice run" : "Best " + (bestNow === null ? "--:--" : fmtTime(bestNow));
    const w1 = g.measureText(tTxt).width, w2 = g.measureText(bTxt).width;
    const tx0 = VIEW_W / 2 - (w1 + 16 + w2) / 2;
    g.textAlign = "left";
    g.fillStyle = "#eafff9";
    g.fillText(tTxt, tx0, pn.y + 66);
    g.fillStyle = "#ffd166";
    g.fillText(bTxt, tx0 + w1 + 16, pn.y + 66);
    g.textAlign = "center";
    drawButton(g, UI.pause.resume, "Resume", menu.sel === 0, 14);
    drawButton(g, UI.pause.restart, "Restart Level", menu.sel === 1, 14);
    drawButton(g, UI.pause.options, "Options", menu.sel === 2, 14);
    drawButton(g, UI.pause.title, "Return to Title", menu.sel === 3, 14);
    g.font = 'bold 9px "Courier New", monospace';
    g.fillStyle = "rgba(207,233,227,0.7)";
    g.fillText("Up/Down: choose  Enter: select  Esc/P: resume", VIEW_W / 2, pn.y + pn.h - 16);
  }
  function drawOptions(g) {
    g.fillStyle = "rgba(8,6,16,0.66)";
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    const pn = UI.panel;
    g.fillStyle = "#1c1630";
    g.fillRect(pn.x, pn.y, pn.w, pn.h);
    g.fillStyle = "#ffd166";
    g.fillRect(pn.x, pn.y, pn.w, 2); g.fillRect(pn.x, pn.y + pn.h - 2, pn.w, 2);
    g.fillRect(pn.x, pn.y, 2, pn.h); g.fillRect(pn.x + pn.w - 2, pn.y, 2, pn.h);
    g.fillStyle = "#a2f4e2";
    g.fillRect(pn.x + 2, pn.y + 2, pn.w - 4, 1);
    g.font = 'bold 18px "Courier New", monospace';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#ffe6a6";
    g.fillText("Options", VIEW_W / 2, pn.y + 24);
    drawSlider(g, UI.music, "Music Volume", audio.musicVol, menu.sel === 0);
    drawSlider(g, UI.sfx, "Sound FX Volume", audio.sfxVol, menu.sel === 1);
    drawButton(g, UI.shake, "Screen Shake: " + (comfort.shake ? "ON" : "OFF"), menu.sel === 2, 12);
    drawButton(g, UI.easy, "Easier Mode: " + (comfort.easy ? "ON" : "OFF"), menu.sel === 3, 12);
    drawButton(g, UI.timer, "Run Timer: " + (comfort.timer ? "ON" : "OFF"), menu.sel === 4, 12);
    g.font = 'bold 9px "Courier New", monospace';
    g.textAlign = "center";
    g.fillStyle = "rgba(207,233,227,0.7)";
    g.fillText("Easier Mode gives Kanu 7 hearts instead of 5.", VIEW_W / 2, 236);
    g.fillText("Run Timer shows your run time at the top left while you play.", VIEW_W / 2, 248);
    drawButton(g, UI.back, "Back", menu.sel === 5, 13);
    g.font = 'bold 9px "Courier New", monospace';
    g.textAlign = "center";
    g.fillStyle = "rgba(207,233,227,0.7)";
    g.fillText("Up / Down: row    Left / Right: change    Enter: select    Esc: back", VIEW_W / 2, pn.y + pn.h - 22);
    g.fillText("Gamepad: A jump  X dash  Y bolt  Start pause", VIEW_W / 2, pn.y + pn.h - 10);
  }
  // the non-boss enemies on the right side of the title screen: all six kinds, facing the title, each in its
  // own idle loop. Walkers stay on the ground and step, hop or squish in place; the flyers flap and bob in
  // the air. speed slows the animation down from the gameplay speed, off staggers the loop.
  const TITLE_FOES = [
    { kind: "fox",   fly: false, x: 456, y: 300, dir: -1, speed: 0.50, off: 0.0 },
    { kind: "slime", fly: false, x: 496, y: 300, dir: -1, speed: 0.62, off: 1.3 },
    { kind: "bunny", fly: false, x: 538, y: 300, dir: -1, speed: 0.58, off: 0.6 },
    { kind: "bear",  fly: false, x: 584, y: 300, dir: -1, speed: 0.50, off: 2.1 },
    { kind: "bat",   fly: true,  x: 478, y: 234, dir: -1, speed: 0.52, off: 0.4, bob: 4, bobHz: 2.1 },
    { kind: "bird",  fly: true,  x: 558, y: 248, dir: -1, speed: 0.55, off: 1.1, bob: 4, bobHz: 1.8 },
  ];
  // Levels screen: 13 tiles in a 4-column grid (row 3 holds level 13), then the Back button
  const LV = { cols: 4, x: 63, y: 62, tw: 124, th: 52, gx: 6, gy: 7 };
  function levelTile(i) {
    const col = i % LV.cols, row = Math.floor(i / LV.cols);
    return { x: LV.x + col * (LV.tw + LV.gx), y: LV.y + row * (LV.th + LV.gy), w: LV.tw, h: LV.th };
  }
  function drawShareToast(g, cx, cy) {
    const msg = share.msg;
    g.font = 'bold 10px "Courier New", monospace';
    g.textAlign = "center";
    g.textBaseline = "middle";
    const w = Math.round(g.measureText(msg).width + 24);
    g.fillStyle = "rgba(16,12,26,0.9)";
    g.fillRect(Math.round(cx - w / 2), cy - 9, w, 18);
    g.fillStyle = "#5fdfc3";
    g.fillRect(Math.round(cx - w / 2), cy - 9, w, 1);
    g.fillRect(Math.round(cx - w / 2), cy + 8, w, 1);
    g.fillStyle = "#eafff9";
    g.fillText(msg, cx, cy);
  }
  function drawLevelName(g, name, x, y, maxW) {
    if (g.measureText(name).width <= maxW) { g.fillText(name, x, y + 4); return; }
    const words = name.split(" ");
    for (let k = words.length - 1; k >= 1; k--) {
      const a = words.slice(0, k).join(" "), b = words.slice(k).join(" ");
      if (g.measureText(a).width <= maxW && g.measureText(b).width <= maxW) { g.fillText(a, x, y - 4); g.fillText(b, x, y + 7); return; }
    }
    g.fillText(name, x, y + 4);
  }
  function drawLevels(g) {
    g.fillStyle = "rgba(8,6,16,0.8)";
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    const pn = { x: 56, y: 12, w: 528, h: 328 };
    g.fillStyle = "#1c1630";
    g.fillRect(pn.x, pn.y, pn.w, pn.h);
    g.fillStyle = "#ffd166";
    g.fillRect(pn.x, pn.y, pn.w, 2); g.fillRect(pn.x, pn.y + pn.h - 2, pn.w, 2);
    g.fillRect(pn.x, pn.y, 2, pn.h); g.fillRect(pn.x + pn.w - 2, pn.y, 2, pn.h);
    g.fillStyle = "#a2f4e2";
    g.fillRect(pn.x + 2, pn.y + 2, pn.w - 4, 1);
    g.font = 'bold 18px "Courier New", monospace';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#ffe6a6";
    g.fillText("Levels", VIEW_W / 2, 34);
    g.font = 'bold 9px "Courier New", monospace';
    g.fillStyle = "rgba(207,233,227,0.75)";
    g.fillText("Pick a level you have cleared. Practice runs do not change your save or best time.", VIEW_W / 2, 51);
    for (let i = 0; i < LEVELS.length; i++) {
      const r = levelTile(i), open = isCleared(i), sel = menu.sel === i;
      g.fillStyle = !open ? "rgba(12,10,22,0.9)" : sel ? "#ffd166" : "#120e20";
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = !open ? "#2e2742" : sel ? "#fff3c4" : "#ffd166";
      g.fillRect(r.x, r.y, r.w, 2); g.fillRect(r.x, r.y + r.h - 2, r.w, 2);
      g.fillRect(r.x, r.y, 2, r.h); g.fillRect(r.x + r.w - 2, r.y, 2, r.h);
      g.textAlign = "left";
      g.textBaseline = "middle";
      if (open) {
        g.font = 'bold 12px "Courier New", monospace';
        g.fillStyle = sel ? "#1a1426" : "#ffe6a6";
        g.fillText((i + 1) + "  " + (LEVELS[i].boss ? "BOSS" : "Level"), r.x + 8, r.y + 15);
        g.font = 'bold 9px "Courier New", monospace';
        g.fillStyle = sel ? "#1a1426" : "#cfe9e3";
        drawLevelName(g, LEVELS[i].name, r.x + 8, r.y + 34, r.w - 16);
      } else {
        g.font = 'bold 12px "Courier New", monospace';
        g.fillStyle = "#5d5378";
        g.fillText((i + 1) + "  Locked", r.x + 8, r.y + 15);
        g.font = 'bold 9px "Courier New", monospace';
        g.fillStyle = "#463c62";
        g.fillText("Not cleared yet", r.x + 8, r.y + 34);
      }
    }
    drawButton(g, UI.levelsBack, "Back", menu.sel === LEVELS.length, 12);
    g.font = 'bold 9px "Courier New", monospace';
    g.textAlign = "center";
    g.fillStyle = "rgba(207,233,227,0.7)";
    g.fillText("Arrows: choose    Enter: play    Esc: back", VIEW_W / 2, pn.y + pn.h - 10);
  }
  function renderTitle(g) {
    const t = game.time;
    // cozy dusk sky
    const grad = g.createLinearGradient(0, 0, 0, VIEW_H);
    grad.addColorStop(0, "#171329");
    grad.addColorStop(0.5, "#3b2a5c");
    grad.addColorStop(0.82, "#8a4a78");
    grad.addColorStop(1, "#e0906a");
    g.fillStyle = grad;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    // twinkling pixel stars
    for (let i = 0; i < 90; i++) {
      const sx = (i * 131 + 29) % VIEW_W, sy = (i * 67 + 11) % 190;
      const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.6 + i * 1.9));
      g.fillStyle = "rgba(255,246,214," + (tw * 0.75).toFixed(2) + ")";
      const s = i % 8 === 0 ? 2 : 1;
      g.fillRect(sx, sy, s, s);
    }
    // soft moon on the right
    g.fillStyle = "rgba(255,236,180,0.10)";
    g.beginPath(); g.arc(540, 72, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fff3c9";
    g.beginPath(); g.arc(540, 72, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#f2dfa8";
    g.fillRect(532, 64, 6, 4); g.fillRect(546, 78, 8, 5); g.fillRect(538, 82, 4, 3);
    // two layers of pixel hill silhouettes
    const hill = (baseY, col, seed, amp) => {
      g.fillStyle = col;
      for (let x = 0; x < VIEW_W; x += 4) {
        const y = baseY - Math.round(amp * (0.5 + 0.5 * Math.sin(x * 0.011 + seed)) + amp * 0.35 * Math.sin(x * 0.031 + seed * 2.3));
        g.fillRect(x, y, 4, VIEW_H - y);
      }
    };
    hill(268, "#40295a", 0.6, 34);
    hill(286, "#2c1c42", 2.4, 22);
    // drifting fireflies
    for (let i = 0; i < 14; i++) {
      const fx = 180 + ((i * 173 + Math.sin(t * 0.5 + i) * 30) % 440 + 440) % 440;
      const fy = 170 + Math.sin(t * 0.8 + i * 2.1) * 26 + (i % 4) * 14;
      const fl = 0.3 + 0.7 * Math.abs(Math.sin(t * 2.2 + i));
      g.fillStyle = "rgba(255,225,140," + (fl * 0.8).toFixed(2) + ")";
      g.fillRect(Math.round(fx), Math.round(fy), 2, 2);
    }
    // mossy ground
    g.fillStyle = "#241a34";
    g.fillRect(0, 300, VIEW_W, VIEW_H - 300);
    g.fillStyle = "#3e8f7a";
    g.fillRect(0, 300, VIEW_W, 5);
    g.fillStyle = "#5fdfc3";
    for (let x = 0; x < VIEW_W; x += 4) if ((x * 7 + 3) % 11 < 6) g.fillRect(x, 300, 3, 2);
    g.fillStyle = "#2a1d3c";
    g.fillRect(0, 318, VIEW_W, 2);
    g.fillStyle = "#4a3566";
    for (let i = 0; i < 26; i++) g.fillRect((i * 53 + 17) % VIEW_W, 326 + (i * 29) % 20, 3, 2);
    // the bear on the left, in its idle animation, drawn at double size
    g.fillStyle = "rgba(10,8,20,0.35)";
    g.beginPath(); g.ellipse(116, 302, 46, 8, 0, 0, Math.PI * 2); g.fill();
    g.save();
    g.translate(-92, -302);
    g.scale(2, 2);
    drawPlayer(g);
    g.restore();
    // the non-boss enemies idle on the right side of the screen
    for (const f of TITLE_FOES) {
      drawFoe(g, {
        kind: f.kind, fly: f.fly, x: f.x,
        y: f.fly ? f.y + Math.round(Math.sin((t + f.off) * f.bobHz) * f.bob) : f.y,
        dir: f.dir, t: (t + f.off) * f.speed, aimT: 0, alive: true,
      });
    }
    // title lettering
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = 'bold 30px "Courier New", monospace';
    g.fillStyle = "rgba(12,8,22,0.8)";
    g.fillText("The Kanu Canoe Escape", 322, 60);
    g.fillStyle = "#ffe6a6";
    g.fillText("The Kanu Canoe Escape", 320, 58);
    g.font = 'bold 10px "Courier New", monospace';
    g.fillStyle = "rgba(234,255,249,0.75)";
    g.fillText("Help Kanu regain his power and get home!", 320, 96);
    if (game.state === "options") {
      drawOptions(g);
    } else if (game.state === "levels") {
      drawLevels(g);
    } else {
      const items = titleLayout();
      for (let i = 0; i < items.length; i++) {
        drawButton(g, items[i].r, TITLE_LABELS[items[i].id], menu.sel === i, i === 0 ? 17 : 13);
      }
      g.textAlign = "center";
      const best = readBestTime();
      if (best !== null) {
        g.font = 'bold 10px "Courier New", monospace';
        g.fillStyle = "#ffd166";
        g.fillText("Best time " + fmtTime(best), 320, 110);
      }
      if (savedRun) {
        g.font = 'bold 9px "Courier New", monospace';
        g.fillStyle = "#cfe9e3";
        g.fillText("Continue at Level " + (savedRun.level + 1) + " - " + LEVELS[savedRun.level].name, 320, 124);
      }
      g.font = 'bold 9px "Courier New", monospace';
      g.fillStyle = "rgba(207,233,227,0.75)";
      g.fillText("Up / Down: choose    Enter or Click: select", 320, 292);
      g.fillStyle = "rgba(207,233,227,0.45)";
      g.fillText(LEVELS.length + " levels   10 coins + a rainbow gem each   double jump, duck, dash, lightning", 320, 338);
      if (share.t > 0) drawShareToast(g, 320, 316); // "Link copied!" note after the Share row
    }
  }

  // ------------------------------------------------------------------ level loading
  function makeWalkerDef(grid, rows, c, r) {
    let l = c, rr = c;
    const support = (cc) => rows[r + 1] && rows[r + 1][cc] === "#" && rows[r][cc] !== "#";
    while (l - 1 >= 0 && support(l - 1)) l--;
    while (rr + 1 < COLS && support(rr + 1)) rr++;
    return {
      x: c * TILE + TILE / 2, y: (r + 1) * TILE,
      minX: l * TILE + 10, maxX: (rr + 1) * TILE - 10,
    };
  }

  function enterLevel(idx) {
    if (idx !== game.level) game.lanternsGone = []; // new level: lanterns come back
    game.level = idx;
    game.tokens = 0;
    setMusicTheme(LEVELS[idx].theme); // each theme has its own tempo, key and arrangement
    game.shake = 0; game.hitStop = 0;
    const bossKind = LEVELS[idx].boss;
    const rows = bossKind ? buildBossRows(bossKind) : buildLevelRows(LAYOUT_FOR[idx], (Math.random() * 0x100000000) >>> 0); // fresh layout on every start
    const grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(false));
    const tokens = [], lanterns = [], walkers = [], flyerDefs = [], pickups = [], spikes = [], rockDefs = [];
    let spawn = { x: 24, y: 320 };

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = rows[r][c];
        const cx = c * TILE + TILE / 2, footY = (r + 1) * TILE;
        if (ch === "#") grid[r][c] = true;
        else if (ch === "T") tokens.push({ x: cx, y: footY - 6, taken: false, phase: c * 0.7 + r });
        else if (ch === "L") lanterns.push({ x: cx, y: footY - 8, taken: false, phase: c * 0.9 });
        else if (FOE_CHAR[ch] && (ch === "S" || ch === "R" || ch === "H" || ch === "C")) walkers.push({ kind: FOE_CHAR[ch], ...makeWalkerDef(grid, rows, c, r) });
        else if (ch === "W" || ch === "Y") flyerDefs.push({ kind: FOE_CHAR[ch], x: cx, y: r * TILE + 8 });
        else if (ch === "^") spikes.push({ x: cx, y: footY });
        else if (ch === "D") rockDefs.push({ x: cx, y: r * TILE + 8 });
        else if (ch === "A") pickups.push({ kind: "dash", x: cx, y: footY - 10, phase: c });
        else if (ch === "P") spawn = { x: cx, y: footY };
      }
    }

    lvl.grid = grid;
    lvl.rows = rows;
    lvl.tokens = tokens;
    // hard cap: never more than MAX_LANTERNS lanterns in a level, and keep picked ones used after a restart.
    // In boss arenas the lantern always comes back after a few seconds, so the lightning is never lost for good.
    lvl.lanterns = lanterns.slice(0, MAX_LANTERNS).map((l, i) => {
      l.id = i;
      if (bossKind) { l.respawn = true; l.reT = 0; }
      else if (game.lanternsGone.includes(i)) l.taken = true;
      return l;
    });
    lvl.pickups = pickups;
    // group spike cells into beds (side by side, same row): each bed moves up and down together,
    // and neighbouring beds are out of phase so some are up while others are down
    spikes.sort((a, b) => a.y - b.y || a.x - b.x);
    {
      let bed = -1, lastY = -999, lastX = -999;
      for (const sp of spikes) {
        if (sp.y !== lastY || sp.x - lastX > TILE + 1) bed++;
        lastY = sp.y; lastX = sp.x;
        sp.phase = (bed % 2) * (SPIKE_PERIOD / 2) + ((bed >> 1) % 2) * 0.6 + idx * 0.37;
      }
    }
    lvl.spikes = spikes;
    lvl.rocks = rockDefs.map((rk) => ({ x: rk.x, y0: rk.y, y: rk.y, vy: 0, state: "idle", t: 0, timer: 0 }));
    lvl.spawn = spawn;
    lvl.foes = walkers.map((w) => ({
      kind: w.kind, fly: false, x: w.x, y: w.y, minX: w.minX, maxX: w.maxX,
      dir: Math.random() < 0.5 ? -1 : 1, speed: FOE_DEF[w.kind].speed + idx * 0.015, t: Math.random() * 3, alive: true,
      spearCd: 70 + Math.floor(Math.random() * 90), aimT: 0, voiceCd: 100 + Math.floor(Math.random() * 260),
    })).concat(flyerDefs.map((f) => ({
      kind: f.kind, fly: true, ax: f.x, ay: f.y, x: f.x, y: f.y,
      minX: f.x - FOE_DEF[f.kind].range, maxX: f.x + FOE_DEF[f.kind].range,
      dir: Math.random() < 0.5 ? -1 : 1, speed: FOE_DEF[f.kind].speed + idx * 0.02, t: 0, phase: Math.random() * 6, alive: true,
      aimT: 0, swCd: 40 + Math.floor(Math.random() * 80), swT: 0, swSx: 0, swSy: 0, swTx: 0, swTy: 0, swEx: 0, swEy: 0,
      voiceCd: 140 + Math.floor(Math.random() * 280),
    })));
    lvl.hearts = [];
    lvl.gem = { active: false, used: false, armed: false, x: 0, y: 0 };
    lvl.boss = bossKind ? makeBoss(bossKind) : null;
    lvl.arena = bossKind ? { x0: AX0, x1: AX1 } : null;
    bolts = [];
    spears = [];
    bossShots = [];

    p.x = spawn.x; p.y = spawn.y;
    p.vx = 0; p.vy = 0; p.dashT = 0; p.onGround = true; p.hurtT = 0; p.dropT = 0;
    p.duck = false; p.duckT = 0;
    p.anim = "idle"; p.animT = 0; p.jumpBuf = 0; p.facing = 1;
    const ct0 = camTarget();
    game.cam.x = ct0.x; game.cam.y = ct0.y;

    game.bg[idx] = renderLevelStatic(idx); // rebuild: the layout can change on a restart
    game.fade = 1;
    game.hintT = 4.5;
    toast("Level " + (idx + 1) + " - " + LEVELS[idx].name, 2.6);
    if (game.state === "play" && !game.practice) writeSave(); // remember the run for Continue (practice runs never touch the save)
  }

  // camera aims at the bear, clamped to the level edges
  function camTarget() {
    return {
      x: clamp(p.x - VIEW_W / 2, 0, WW - VIEW_W),
      y: clamp(p.y - VIEW_H / 2 - 12, 0, WH - VIEW_H),
    };
  }

  function findFloorY(x, fromY) {
    const c = Math.floor(x / TILE);
    for (let r = Math.floor(fromY / TILE); r < ROWS; r++) {
      if (c >= 0 && c < COLS && lvl.grid[r][c]) return r * TILE;
    }
    return null;
  }

  // all 10 coins collected: the exit rainbow gem appears where the bear stands
  function openExitGem() {
    if (lvl.gem.active) return;
    const x = clamp(p.x, 30, WW - 30);
    const y = findFloorY(x, p.y - 1) ?? p.y;
    lvl.gem = { active: true, used: false, armed: false, x, y };
    burst(x, y - 22, 26, GEM_COLS.concat(["#ffffff"]), 2.6);
    toast("All " + TOKENS_PER_LEVEL + " coins! A rainbow gem appears!", 3.0);
    sfx("door");
  }

  function fadeToLevel(idx) {
    enterLevel(idx);
  }

  // ------------------------------------------------------------------ ending cutscene
  // plays when the last rainbow gem of the last level is collected:
  // closeup of chibi Kanu -> glows teal -> morphs into his big powered-up form -> big Kanu waves goodbye
  // -> becomes a teal ball of electricity -> shoots up off the screen -> fade to black
  // -> "Thank you for helping Kanu get home" -> results board (time, gems, faints, best time, share line)
  // -> title screen
  const FIN = {
    zoomEnd: 0.8,      // camera pushes in on Kanu for the closeup
    glowStart: 0.35,   // teal glow starts to build
    glowEnd: 1.5,      // teal glow is at full strength
    morphStart: 0.9,   // chibi Kanu flashes teal and morphs into the big Kanu picture
    morphEnd: 1.6,
    waveStart: 1.7,    // big Kanu waves goodbye
    waveEnd: 3.3,
    orbStart: 3.3,     // body turns into a teal ball of electricity
    orbEnd: 3.9,
    upStart: 3.9,      // the ball shoots up and off the screen
    upEnd: 4.7,
    fadeStart: 4.6,    // screen fades to black
    fadeEnd: 5.4,
    textStart: 5.3,    // "Thank you for helping Kanu get home" fades in
    textEnd: 6.5,
    boardStart: 7.4,   // the results board (time, gems, faints, best time, share line) fades in
  };
  const FIN_TEXT = "Thank you for helping Kanu get home";
  function startFinale() {
    game.state = "finale";
    game.finaleT = 0;
    game.finaleCue = 0;
    game.finaleDark = false;
    game.finaleBoard = false; game.finaleNewBest = false; game.finaleBest = 0;
    share.t = 0;
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
    keys.clear();
    canvas.style.cursor = "default";
    startOutroScore(); // ending music: fades the level loop out gently under the farewell score
  }
  function updateFinale() {
    const t = (game.finaleT += STEP);
    const cue = (n, name) => { if (game.finaleCue < n) { game.finaleCue = n; sfx(name); } };
    if (t >= FIN.glowStart) cue(1, "sparkle");
    if (t >= FIN.morphStart) cue(2, "ability"); // power-up sound for the morph into big Kanu
    if (t >= FIN.waveStart) cue(3, "chirp");
    if (t >= FIN.orbStart) cue(4, "bolt");
    if (t >= FIN.upStart) cue(5, "swoosh");
    if (t >= FIN.upStart + 0.2) cue(6, "levelUp");
    if (t >= FIN.fadeStart) cue(7, "heart");
    if (t >= FIN.textStart) cue(8, "chime");
    // the results board: the run is over (no Continue) and the best time stays on this device
    if (t >= FIN.boardStart && !game.finaleBoard) {
      game.finaleBoard = true;
      const prev = readBestTime();
      if (game.practice) {
        // Levels screen practice run: the board shows the time, but the save and the best time stay as they are
        game.finaleNewBest = false;
        game.finaleBest = prev;
      } else {
        clearSave(); // game beaten: the next Start begins a fresh run
        game.finaleNewBest = prev === null || game.runT < prev;
        if (game.finaleNewBest) writeBestTime(game.runT);
        game.finaleBest = game.finaleNewBest ? game.runT : prev;
      }
      sfx(game.finaleNewBest ? "levelUp" : "menuConfirm");
    }
    // Enter, Space, Esc, gamepad A / B or a click on the board goes back to the title screen
    const leave = game.finaleBoard && (press.confirm || press.jump || press.back);
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
    if (leave) { sfx("menuConfirm"); returnToTitle(); }
  }

  // ------------------------------------------------------------------ intro cutscene
  // plays after Start: Kanu runs in from the left, jumps over enemies while the camera follows,
  // slides into a small cave, only his eyes show in the dark, the question fades in, then
  // the game fades into level 1
  const INTRO = {
    jumps: [0.99, 1.93, 2.70], // start time of each jump over an enemy
    jumpDur: 0.54, jumpH: 54,
    runEnd: 4.0,       // Kanu reaches the cave mouth
    slideEnd: 4.9,     // he has slid deep into the dark (long slide, slowing down)
    darkStart: 4.85, darkEnd: 5.35, // the screen sinks into the cave darkness
    eyesStart: 5.35,   // only Kanu's eyes show
    textStart: 5.95, textEnd: 7.05, // "Will you help me power up so I can go home?" fades in
    blackStart: 8.95, blackEnd: 9.55, // fade to black, then level 1 starts
    end: 9.55,
  };
  const INTRO_TEXT = "Will you help me power up so I can go home?";
  function startIntro() {
    game.state = "intro";
    game.introT = 0;
    game.introCue = 0;
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
    keys.clear();
    canvas.style.cursor = "default";
    sfx("menuConfirm");
    startIntroScore();
  }
  function updateIntro() {
    const t = (game.introT += STEP);
    const cue = (n, name) => { if (game.introCue < n) { game.introCue = n; sfx(name); } };
    const [j0, j1, j2] = INTRO.jumps;
    if (t >= j0) cue(1, "jump");
    if (t >= j0 + INTRO.jumpDur) cue(2, "land");
    if (t >= j1) cue(3, "jump");
    if (t >= j1 + INTRO.jumpDur) cue(4, "land");
    if (t >= j2) cue(5, "jump");
    if (t >= j2 + INTRO.jumpDur) cue(6, "land");
    if (t >= INTRO.runEnd) cue(7, "swoosh");
    if (t >= INTRO.eyesStart + 0.15) cue(8, "chirp");
    // Enter / Space / Esc skips the intro
    if (press.confirm || press.jump || press.back) { press.confirm = press.jump = press.back = false; startNewGame(true); return; }
    if (t >= INTRO.end) startNewGame(true);
  }

  function faint() {
    game.hp = 0;
    game.faints++; // a faint in this run (shown on the end screen)
    game.hasLightning = false;
    game.state = "faint";
    game.faintSel = 0; // highlighted choice: Try Again
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
    touchClear();
    sfx("faint");
  }
  // fainted screen: Try Again or Title (Up / Down and Enter, click, tap or gamepad)
  function faintPick(choice) {
    if (choice === 0) { sfx("menuConfirm"); retryLevel(); }
    else { sfx("menuBack"); returnToTitle(); }
  }
  function updateFaint() {
    if (press.menuUp || press.menuDown) { game.faintSel = 1 - game.faintSel; sfx("menuMove"); }
    let pick = -1;
    if (press.confirm || press.jump) pick = game.faintSel; // Enter, Space or gamepad A
    if (press.back) pick = 1; // Esc: back to the title screen
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
    if (pick >= 0) faintPick(pick);
  }
  // Try Again: the same level with a fresh layout and full hearts; gems and abilities are kept
  function retryLevel(quiet) {
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
    keys.clear();
    game.hp = game.maxHp;
    game.hasLightning = false;
    game.lanternsGone = []; // lanterns come back, the same as Continue from the title screen
    game.state = "play";
    canvas.style.cursor = "default";
    touchClear();
    stopOutroScore();
    setMusicPaused(false);
    if (!quiet) sfx("start");
    enterLevel(game.level); // fresh random layout for the same level (also writes the save)
  }

  // leave the run and go back to the start screen (Esc while playing, or the Title choice after fainting)
  function returnToTitle() {
    press.jump = press.dash = press.bolt = press.confirm = press.back = press.pause = false;
    press.menuUp = press.menuDown = press.menuLeft = press.menuRight = false;
    keys.clear();
    touchClear();
    stopOutroScore();
    setMusicPaused(false);
    game.state = "title";
    game.optionsFrom = "title";
    game.fade = 0;
    game.toast = null;
    game.hintT = 0;
    game.hasLightning = false;
    game.hp = game.maxHp;
    menu.sel = 0; menu.drag = -1; menu.down = false;
    p.anim = "idle"; p.animT = 0; p.duck = false; p.hurtT = 0; p.invuln = 0; p.dashT = 0; p.landLock = 0;
    canvas.style.cursor = "default";
  }

  // ------------------------------------------------------------------ player physics
  // Platforms (rows above the floor) are one-way: the bear can jump up through them from below
  // and only lands on them when falling from above. The floor rows stay solid from every side.
  function resolveX() {
    const box = { x: p.x - 7, y: p.y - 32, w: 14, h: 32 };
    const c0 = Math.floor(box.x / TILE), c1 = Math.floor((box.x + box.w - 0.01) / TILE);
    const r0 = Math.floor(box.y / TILE), r1 = Math.floor((box.y + box.h - 0.01) / TILE);
    for (let r = r0; r <= r1; r++) {
      if (r < GROUND_ROW) continue; // one-way platforms never block sideways
      for (let c = c0; c <= c1; c++) {
        if (!solid(c, r)) continue;
        if (p.vx > 0) p.x = c * TILE - 7;
        else if (p.vx < 0) p.x = (c + 1) * TILE + 7.01;
        p.vx = 0;
        return;
      }
    }
  }

  function resolveY(prevVy, prevY) {
    const box = { x: p.x - 7, y: p.y - 32, w: 14, h: 32 };
    const c0 = Math.floor(box.x / TILE), c1 = Math.floor((box.x + box.w - 0.01) / TILE);
    const r0 = Math.floor(box.y / TILE), r1 = Math.floor((box.y + box.h - 0.01) / TILE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!solid(c, r)) continue;
        // one-way platform: pass through when rising or dropping down (Down + jump), and only land when falling from above its top
        if (r < GROUND_ROW && (p.vy <= 0 || prevY > r * TILE + 0.01 || p.dropT > 0)) continue;
        if (p.vy > 0) {
          p.y = r * TILE;
          p.onGround = true;
          p.dropT = 0;
          if (prevVy > 3.2 && p.hurtT <= 0) {
            p.landLock = Math.abs(p.vx) > 0.8 ? 6 : 22;
            sfx("land");
          }
          p.vy = 0;
        } else if (p.vy < 0) {
          p.y = (r + 1) * TILE + 32;
          p.vy = 0;
        }
        return;
      }
    }
  }

  function damagePlayer(srcX) {
    if (p.invuln > 0 || game.state !== "play" || p.hurtT > 0) return;
    p.invuln = 90;
    p.hurtT = 0.5;
    const dir = sign(p.x - srcX) || -p.facing;
    p.vx = dir * 3.4;
    p.vy = -4.4;
    p.onGround = false;
    p.dashT = 0;
    p.hurtAnim = p.anim === "idle" ? "hurt" : "hurt_side";
    p.anim = p.hurtAnim; p.animT = 0;

    if (game.hasLightning) {
      // Mario style: the power-up takes the hit instead of a heart
      game.hasLightning = false;
      burst(p.x, p.y - 20, 16, [LTG.main, LTG.white, LTG.dark], 2.4);
      toast(lvl.boss ? "Ouch! Lightning gone - take the lantern on the top ledge!" : "Ouch! The lightning fizzled away.", 2.6);
      game.hitStop = 2; game.shake = 6;
      sfx("fizzle");
    } else {
      game.hp--;
      burst(p.x, p.y - 20, 10, ["#ffd6c9", "#ff8f8f", "#ffffff"], 2.2);
      game.hitStop = 3; game.shake = 12; // freeze frame and a short screen shake on the snarl
      sfx("roar"); // the snarl is the whole injury sound now
      if (game.hp <= 0) faint();
    }
  }

  function setAnim(key) {
    if (p.anim === key) return;
    p.anim = key;
    p.animT = 0;
  }

  function fireBolt() {
    if (!game.hasLightning || p.boltCd > 0 || p.hurtT > 0) return;
    p.boltCd = BOLT_CD;
    bolts.push({ x: p.x + p.facing * 14, y: p.y - 18, vx: p.facing * BOLT_SPEED, life: BOLT_LIFE, dir: p.facing, seed: Math.floor(Math.random() * 1000) });
    burst(p.x + p.facing * 12, p.y - 18, 6, [LTG.white, LTG.main, LTG.light], 1.6);
    sfx("bolt");
  }

  function foeBox(f) {
    const d = FOE_DEF[f.kind];
    if (f.fly) return { x: f.x - d.w / 2, y: f.y - d.h / 2, w: d.w, h: d.h };
    return { x: f.x - d.w / 2, y: f.y - d.h, w: d.w, h: d.h };
  }

  // rival bears (the big foes) throw a little spear at the player when it is close
  // The throw always aims at standing chest height (SPEAR_AIM_Y above the player's feet), even when the
  // player is ducking now: ducking makes the bear short enough for the spear to fly overhead.
  function throwSpear(f) {
    const sx = f.x + f.dir * 11, sy = f.y - 23;
    const dx = p.x - sx, dy = (p.y - SPEAR_AIM_Y) - sy;
    const T = Math.max(8, Math.abs(dx) / 3.0); // frames to reach the player's column at speed 3
    const vx = dx >= 0 ? 3.0 : -3.0;
    const vy = dy / T - 0.5 * SPEAR_G * T;      // arc so the spear passes through the aim point
    spears.push({ x: sx, y: sy, vx, vy, life: 95 });
    burst(sx, sy, 5, ["#c99a5a", "#dfe6f2", "#ffffff"], 1.2);
    sfx("spear");
  }

  function killFoe(f, colors, how) {
    if (!f.alive) return;
    f.alive = false;
    const d = FOE_DEF[f.kind];
    burst(f.x, f.fly ? f.y : f.y - d.h / 2, 12, colors || d.cols, 2.0);
    sfx(how === "dash" ? "dashKill" : how === "stomp" ? "stomp" : "zapKill");
    // some defeated foes drop a health heart
    if (Math.random() < HEART_DROP_CHANCE) {
      lvl.hearts.push({ x: f.x, y: (f.fly ? f.y : f.y - 10), vy: -1.8, t: 0, rest: false, restY: 0 });
    }
  }

  // ------------------------------------------------------------------ boss fights: state, attacks, shots
  function makeBoss(kind) {
    const b = {
      kind, x: (AX0 + AX1) / 2, y: GROUND_Y, hp: BOSS_DEF[kind].hp, maxHp: BOSS_DEF[kind].hp, phase: 1, state: "enter", t: 0,
      dir: -1, alive: true, invuln: 0, grace: 0, hurtT: 0, cue: 0, bob: 0, pat: 0, vx: 0, vy: 0, vis: true, hintT: 3.2,
    };
    if (kind === "owl") { b.y = 400; b.homeY = 400; }
    return b;
  }
  function bossBox(b) {
    const d = BOSS_DEF[b.kind].box;
    return { x: b.x - d.w / 2, y: b.y - d.top, w: d.w, h: d.h };
  }
  // a boss is soft (dizzy stars over its head) only while it rests: touching it then is a stomp. Lightning
  // works at any time. Any other touch of a boss that is up and attacking hurts.
  function bossStompable(b) {
    if (b.kind === "slime") return b.state === "idle" || b.state === "rest";
    if (b.kind === "golem") return b.state === "stun";
    return b.state === "tired";
  }
  function spawnBossShot(o) { bossShots.push(Object.assign({ t: 0 }, o)); }
  function bossHit(b, how) {
    if (!b.alive || b.invuln > 0 || b.state === "enter" || b.state === "rage" || b.state === "dying") return false;
    b.hp -= 1;
    b.invuln = how === "stomp" ? 0.7 : 0.8;
    b.hurtT = 0.22;
    const bb = bossBox(b);
    burst(bb.x + bb.w / 2, bb.y + bb.h * 0.45, 18, [LTG.white, LTG.main, LTG.light, "#ffffff"], 2.6);
    game.shake = Math.max(game.shake, 8);
    game.hitStop = 2;
    sfx("bossHurt");
    if (b.hp <= 0) bossDie(b);
    else if (b.phase === 1 && b.hp <= b.maxHp / 2) bossRage(b);
    return true;
  }
  // at half health: the boss shakes, glows yellow, clears the arena and comes back faster and meaner
  function bossRage(b) {
    b.phase = 2;
    b.state = "rage"; b.t = 0; b.invuln = 1.05;
    if (b.kind !== "owl") { b.y = GROUND_Y; b.vx = 0; b.vy = 0; b.bob = 0; }
    bossShots.length = 0;
    const bb = bossBox(b);
    burst(bb.x + bb.w / 2, bb.y + bb.h * 0.5, 34, [LTG.white, LTG.main, LTG.light, "#fff1c1"], 3.0);
    game.shake = 12; game.hitStop = 4;
    sfx("bossPhase");
    toast(BOSS_DEF[b.kind].name + " is enraged!", 2.2);
  }
  function bossDie(b) {
    b.alive = false; b.state = "dying"; b.t = 0; b.invuln = 0; b.hurtT = 0;
    bossShots.length = 0;
    for (const f of lvl.foes) if (f.alive && f.summon) { f.alive = false; burst(f.x, f.y - 8, 10, FOE_DEF[f.kind].cols, 2); }
    const bb = bossBox(b);
    burst(bb.x + bb.w / 2, bb.y + bb.h * 0.5, 46, [LTG.white, LTG.main, LTG.light, "#ffe6a6", "#ffffff"], 3.4);
    game.shake = 14; game.hitStop = 4;
    sfx("bossDie");
    toast(BOSS_DEF[b.kind].name + " defeated!", 3.0);
  }

  function updateBoss(b) {
    b.t += STEP;
    if (b.invuln > 0) b.invuln = Math.max(0, b.invuln - STEP);
    if (b.grace > 0) b.grace = Math.max(0, b.grace - STEP);
    if (b.hurtT > 0) b.hurtT = Math.max(0, b.hurtT - STEP);
    // first seconds of a boss fight without lightning: one-line hint to the lantern on the top ledge
    if (b.hintT > 0) {
      b.hintT -= STEP;
      if (b.hintT <= 0 && !game.hasLightning && b.alive) toast("No lightning! Take the lantern on the top ledge.", 3.2);
    }
    if (b.state === "dying") {
      if (Math.floor(b.t * 30) % 3 === 0) {
        const bb = bossBox(b);
        burst(bb.x + Math.random() * bb.w, bb.y + Math.random() * bb.h, 4, [LTG.white, LTG.main, "#ffe6a6"], 2.4);
      }
      if (b.kind === "owl") { b.y = Math.min(GROUND_Y - 46, b.y + 2.6); b.x += Math.sin(b.t * 42) * 2; }
      if (b.t >= 1.25 && b.vis) {
        b.vis = false;
        // the boss is gone: the exit rainbow gem takes its place on the arena floor
        if (!lvl.gem.active && !lvl.gem.used) {
          const gx = clamp(b.x, AX0 + 30, AX1 - 30);
          lvl.gem = { active: true, used: false, armed: false, x: gx, y: GROUND_Y };
          burst(gx, GROUND_Y - 22, 26, GEM_COLS.concat(["#ffffff"]), 2.6);
          toast("A rainbow gem appears! Take it to finish the level!", 3.0);
          sfx("door");
        }
      }
      return;
    }
    if (b.state === "rage") {
      // enraged: a short shaking power-up, then the harder phase starts
      if (b.kind === "owl") { b.y = b.homeY + Math.sin(b.t * 12) * 5; b.x += Math.sin(b.t * 30) * 1.5; }
      const bb = bossBox(b);
      if (Math.floor(b.t * 24) % 4 === 0) burst(bb.x + Math.random() * bb.w, bb.y + Math.random() * bb.h, 3, [LTG.white, LTG.main, "#fff1c1"], 2.2);
      if (b.t >= 1.05) {
        b.t = 0;
        if (b.kind === "slime") { b.state = "idle"; b.idleDur = 0.7; }
        else if (b.kind === "golem") { b.state = "walk"; b.walkDur = 1.0; b.stepT = 0; }
        else { b.state = "fly"; b.flyDur = 0.7; b.flapT = 0; }
      }
      return;
    }
    if (b.kind === "slime") updateSlimeKing(b);
    else if (b.kind === "golem") updateGolem(b);
    else updateOwl(b);
    // contact with Kanu: a boss that rests (dizzy stars: slime at rest, golem stunned, owl tired) is soft, so
    // ANY touch of it is a stomp: Kanu bounces off, the boss takes a hit and the touch never hurts. A boss that
    // is up and attacking hurts on touch. The owl in the air is out of reach: only its dive and its tired low
    // hover can touch Kanu.
    if (b.alive && b.vis && game.state === "play" && !(b.kind === "owl" && b.state !== "dive" && b.state !== "tired")) {
      const bb = bossBox(b), pb = { x: p.x - 7, y: p.y - 32, w: 14, h: 32 };
      if (overlap(pb, bb)) {
        if (bossStompable(b)) {
          p.vy = -8.8; p.onGround = false; p.jumps = 1; p.dashLeft = true; p.landLock = 0; p.dropT = 0;
          burst(p.x, bb.y + 4, 12, [LTG.white, LTG.main, "#ffffff"], 2.0);
          bossHit(b, "stomp");
          b.grace = 0.45; // Kanu is still inside the boss's box while he bounces off: no touch damage during the bounce
        } else if (b.grace <= 0) {
          damagePlayer(b.x);
        }
      }
    }
  }

  // Slime King (cave): flashes, then hops at Kanu or spits goo blobs. Each landing sends splash waves along
  // the floor (jump over them) and leaves him resting for a moment: that is the time to jump on him.
  // Phase 2: faster hops, 4 goo blobs, longer waves, and he spawns two little slimes that chase Kanu.
  function updateSlimeKing(b) {
    const p2 = b.phase === 2;
    const left = AX0 + 58, right = AX1 - 58;
    switch (b.state) {
      case "enter": {
        if (b.cue === 0 && b.t >= 0.35) { b.cue = 1; sfx("slimeSlam"); game.shake = 7; burst(b.x, GROUND_Y - 2, 18, ["#5fdfc3", "#3fb69d", "#a2f4e2"], 2.6); }
        if (b.t >= 0.95) { b.state = "idle"; b.t = 0; b.idleDur = p2 ? 0.7 : 1.25; b.pat = 0; }
        break;
      }
      case "idle": {
        if (b.t >= b.idleDur) { b.state = "flash"; b.t = 0; b.flashDur = p2 ? 0.3 : 0.42; sfx("slimeCharge"); }
        break;
      }
      case "flash": {
        if (b.t >= b.flashDur) {
          const pat = p2 ? ["hop", "spit", "hop", "minis", "spit", "hop"] : ["hop", "hop", "spit"];
          let act = pat[b.pat % pat.length]; b.pat++;
          if (act === "minis" && lvl.foes.filter((f) => f.alive && f.summon).length >= 3) act = "hop";
          b.state = act; b.t = 0;
          if (act === "hop") {
            b.dir = p.x >= b.x ? 1 : -1;
            if (Math.random() < 0.22) b.dir = -b.dir; // sometimes leaps over Kanu
            b.vx = b.dir * (p2 ? 3.0 : 2.45);
            b.vy = p2 ? -10.2 : -9.6;                  // about 74-84 px high: clears the floor but never reaches the mid ledges
            sfx("slimeHop");
          } else if (act === "spit") {
            const n = p2 ? 4 : 2;
            for (let i = 0; i < n; i++) {
              const sx = b.x + (i - (n - 1) / 2) * 12, sy = GROUND_Y - 72;
              const T = 40 + i * 6;
              const tx = clamp(p.x + (i - (n - 1) / 2) * 34, AX0 + 16, AX1 - 16), ty = p.y - 18;
              spawnBossShot({ kind: "goo", x: sx, y: sy, vx: (tx - sx) / T, vy: (ty - sy - 0.5 * 0.24 * T * T) / T, g: 0.24 });
            }
            sfx("slimeSpit");
          } else if (act === "minis") {
            for (const sx of [-1, 1]) {
              lvl.foes.push({
                kind: "slime", fly: false, summon: true, chase: true, x: b.x + sx * 34, y: GROUND_Y, minX: AX0 + 14, maxX: AX1 - 14,
                dir: sx, speed: 0.85, t: Math.random() * 3, alive: true, spearCd: 999, aimT: 0, voiceCd: 220 + Math.floor(Math.random() * 120),
              });
            }
            burst(b.x, GROUND_Y - 36, 18, ["#5fdfc3", "#3fb69d", "#a2f4e2"], 2.4);
            sfx("slimeHop");
            b.state = "idle"; b.t = 0; b.idleDur = p2 ? 0.6 : 0.9;
          }
        }
        break;
      }
      case "spit": {
        if (b.t >= 0.3) { b.state = "idle"; b.t = 0; b.idleDur = p2 ? 0.45 : 0.75; }
        break;
      }
      case "hop": {
        b.vy += 0.62;
        b.x = clamp(b.x + b.vx, left, right);
        b.y += b.vy;
        if (b.y >= GROUND_Y) {
          b.y = GROUND_Y; b.vy = 0; b.vx = 0;
          game.shake = Math.max(game.shake, 8);
          sfx("slimeSlam");
          burst(b.x, GROUND_Y - 2, 16, ["#5fdfc3", "#3fb69d", "#a2f4e2"], 2.6);
          for (const d of [-1, 1]) spawnBossShot({ kind: "wave", style: "goo", x: b.x + d * 36, y: GROUND_Y, dir: d, speed: p2 ? 3.3 : 2.7, life: p2 ? 240 : 160 });
          b.state = "rest"; b.t = 0; b.restDur = p2 ? 0.85 : 1.35; // tired after the hop: jump on him now!
        }
        break;
      }
      case "rest": {
        if (b.t >= b.restDur) { b.state = "idle"; b.t = 0; b.idleDur = p2 ? 0.5 : 0.85; }
        break;
      }
    }
  }

  // Boulder Golem (mountain): walks at Kanu, flashing before each move. Slam sends floor waves both ways,
  // falling rocks and leaves it dizzy (stomp it). Toss lobs boulders in arcs. Charge rolls across the
  // arena and crashes into the wall, which also leaves it dizzy. Phase 2: faster, 3 boulders, 2 rocks, thinner gaps.
  function updateGolem(b) {
    const p2 = b.phase === 2;
    const left = AX0 + 62, right = AX1 - 62;
    // the edge of the ledge Kanu stands on, on the golem's side (null if Kanu is on the floor)
    const ledgeEdgeX = () => {
      if (!(p.onGround && p.y < GROUND_Y - 40)) return null;
      const row = Math.round(p.y / TILE), c0 = Math.floor(p.x / TILE);
      if (row < 0 || row >= lvl.grid.length || !lvl.grid[row][c0]) return null;
      let a = c0, e = c0;
      while (a > 0 && lvl.grid[row][a - 1]) a--;
      while (e < lvl.grid[row].length - 1 && lvl.grid[row][e + 1]) e++;
      return b.x < p.x ? a * TILE + 8 : (e + 1) * TILE - 8;
    };
    switch (b.state) {
      case "enter": {
        if (b.cue === 0 && b.t >= 0.4) { b.cue = 1; sfx("golemStep"); game.shake = 8; burst(b.x, GROUND_Y - 4, 16, ["#c9d7e8", "#9fb0c8", "#5a6478"], 2.4); }
        if (b.t >= 1.0) { b.state = "walk"; b.t = 0; b.walkDur = p2 ? 1.25 : 1.8; b.pat = 0; b.stepT = 0; b.bob = 0; }
        break;
      }
      case "walk": {
        b.dir = p.x >= b.x ? 1 : -1;
        b.x = clamp(b.x + b.dir * (p2 ? 0.95 : 0.62), left, right);
        b.stepT += STEP;
        b.bob = Math.abs(Math.sin(b.stepT * 9)) * 3;
        if (b.stepT >= 0.44) { b.stepT = 0; sfx("golemStep"); game.shake = Math.max(game.shake, 3); }
        if (b.t >= b.walkDur || Math.abs(p.x - b.x) < 64) { b.state = "flash"; b.t = 0; b.flashDur = p2 ? 0.38 : 0.48; b.bob = 0; sfx("golemRumble"); }
        break;
      }
      case "flash": {
        if (b.t >= b.flashDur) {
          const pat = p2 ? ["slam", "charge", "toss", "slam", "charge"] : ["slam", "toss", "charge"];
          let act = pat[b.pat % pat.length]; b.pat++;
          // a charge needs room: up close he slams or tosses instead, so Kanu always has time to reach a ledge
          if (act === "charge" && Math.abs(p.x - b.x) < 190) act = b.lastAct === "slam" ? "toss" : "slam";
          b.lastAct = act;
          b.state = act; b.t = 0;
          if (act === "toss") { b.tossN = p2 ? 3 : 2; b.tossI = 0; b.tossT = 0.1; }
          else if (act === "slam") { b.slamT = 0; }
          else { b.dir = p.x >= b.x ? 1 : -1; sfx("golemCharge"); }
        }
        break;
      }
      case "toss": {
        b.tossT -= STEP;
        if (b.tossT <= 0 && b.tossI < b.tossN) {
          const sx = b.x + (b.tossI % 2 ? 26 : -26), sy = b.y - 96;
          const T = 50 + b.tossI * 8;
          const tx = clamp(p.x + (Math.random() - 0.5) * 26, AX0 + 20, AX1 - 20), ty = p.y - 12;
          spawnBossShot({ kind: "boulder", x: sx, y: sy, vx: clamp((tx - sx) / T, -6, 6), vy: (ty - sy - 0.5 * 0.22 * T * T) / T, g: 0.22 });
          sfx("golemThrow");
          b.tossI++; b.tossT = 0.32;
        }
        if (b.tossI >= b.tossN && b.tossT <= 0) { b.state = "walk"; b.t = 0; b.walkDur = p2 ? 1.0 : 1.45; b.stepT = 0; }
        break;
      }
      case "slam": {
        if (b.slamT === 0 && b.t >= 0.28) {
          b.slamT = 1;
          // Kanu camps on a ledge: one rock aims at the ledge edge on the golem's side, and the golem wakes sooner
          b.slamLedge = p.onGround && p.y < GROUND_Y - 40;
          game.shake = 12; sfx("golemSlam");
          burst(b.x, GROUND_Y - 2, 24, ["#c9d7e8", "#9fb0c8", "#5a6478", "#ffffff"], 2.8);
          for (const d of [-1, 1]) spawnBossShot({ kind: "wave", style: "rock", x: b.x + d * 46, y: GROUND_Y, dir: d, speed: p2 ? 3.9 : 3.1, life: p2 ? 290 : 210 });
          const rocks = p2 ? 2 : 1;
          for (let i = 0; i < rocks; i++) {
            const rx = clamp(p.x + (i === 0 ? 0 : (p.x < (AX0 + AX1) / 2 ? 64 : -64)) + (Math.random() - 0.5) * 20, AX0 + 20, AX1 - 20);
            spawnBossShot({ kind: "rock", x: rx, y: 40, state: "warn", warn: p2 ? 0.5 : 0.66, ty: p.y });
            sfx("rockShake");
          }
          if (b.slamLedge) {
            const edge = ledgeEdgeX();
            if (edge !== null) {
              spawnBossShot({ kind: "rock", x: edge, y: 40, state: "warn", warn: p2 ? 0.5 : 0.66, ty: p.y });
              sfx("rockShake");
            }
          }
        }
        if (b.slamT === 1 && b.t >= 0.28 + 0.3) { b.state = "stun"; b.t = 0; b.stunDur = b.slamLedge ? (p2 ? 0.95 : 1.05) : (p2 ? 1.2 : 1.45); }
        break;
      }
      case "charge": {
        const sp = p2 ? 3.5 : 2.9;
        b.x = clamp(b.x + b.dir * sp, left, right);
        b.bob = Math.abs(Math.sin(b.t * 24)) * 3;
        if (b.x <= left || b.x >= right) {
          b.bob = 0;
          game.shake = 13; game.hitStop = 3;
          sfx("golemSlam");
          burst(b.x, b.y - 50, 20, ["#c9d7e8", "#9fb0c8", "#5a6478", "#ffffff"], 2.8);
          b.state = "stun"; b.t = 0; b.stunDur = p2 ? 1.35 : 1.6; // crashed into the wall: dizzy, stomp it!
        }
        break;
      }
      case "stun": {
        if (b.t >= b.stunDur) { b.state = "walk"; b.t = 0; b.walkDur = p2 ? 0.95 : 1.4; b.stepT = 0; }
        break;
      }
    }
  }

  // Storm Owl (sky): circles the arena, flashing before each attack. The flying owl is out of reach: only
  // its dive and its tired low hover can touch Kanu. Dive swoops at Kanu and leaves it tired hovering low
  // for a short moment (the time to jump on its back). Thunder calls lightning bolts: the first bolt aims
  // at Kanu's column and the rest ring that column (watch the warning columns and step out of them).
  // Feathers fly at Kanu in a quick volley. Phase 2: faster, double dives, 6 bolts, five faster feathers,
  // and shorter rests.
  function updateOwl(b) {
    const p2 = b.phase === 2;
    const minX = AX0 + 70, maxX = AX1 - 70;
    const topY = 372;
    switch (b.state) {
      case "enter": {
        if (b.cue === 0 && b.t >= 0.3) { b.cue = 1; sfx("owlScreech"); }
        b.y += (b.homeY - b.y) * 0.06;
        if (b.t >= 1.0) { b.state = "fly"; b.t = 0; b.flyDur = p2 ? 0.65 : 1.0; b.flapT = 0; b.pat = 0; }
        break;
      }
      case "fly": {
        // circles the arena left and right (it does not sit over Kanu), so the ledges stay safe to stand on
        if (!b.patrolDir) b.patrolDir = p.x >= b.x ? 1 : -1;
        b.x += b.patrolDir * (p2 ? 2.2 : 1.6);
        if (b.x >= maxX) { b.x = maxX; b.patrolDir = -1; }
        else if (b.x <= minX) { b.x = minX; b.patrolDir = 1; }
        const ty = b.homeY + Math.sin(b.t * 2.4) * 10;
        b.y += (ty - b.y) * 0.06;
        b.dir = b.patrolDir;
        b.flapT += STEP;
        if (b.flapT >= 0.32) { b.flapT = 0; sfx("owlFlap"); }
        if (b.t >= b.flyDur) {
          // pick the next attack here so the flash can already show where a dive will land
          const pat = p2 ? ["dive", "dive", "thunder", "feathers", "dive", "thunder", "feathers", "dive"] : ["dive", "thunder", "dive", "feathers"];
          b.nextAct = pat[b.pat % pat.length]; b.pat++;
          if (b.nextAct === "dive") { b.tx = clamp(p.x, AX0 + 44, AX1 - 44); b.ty = clamp(p.y - 34, 430, GROUND_Y - 34); }
          b.state = "flash"; b.t = 0; b.flashDur = p2 ? 0.26 : 0.36; sfx("owlScreech");
        }
        break;
      }
      case "flash": {
        b.y += Math.sin(b.t * 22) * 0.7;
        // a dive aims at Kanu's column and height until the flash ends (the ground marker follows the bear)
        if (b.nextAct === "dive") { b.tx = clamp(p.x, AX0 + 44, AX1 - 44); b.ty = clamp(p.y - 34, 430, GROUND_Y - 34); }
        if (b.t >= b.flashDur) {
          const act = b.nextAct || "dive"; b.nextAct = "";
          b.state = act; b.t = 0;
          if (act === "dive") {
            b.spd = p2 ? 9.0 : 7.6; b.vx = 0; b.vy = 0;
            sfx("owlDive");
          } else if (act === "thunder") {
            b.strikes = p2 ? 6 : 4; b.strikeI = 0; b.strikeT = 0.18; b.tx = clamp(p.x, 430, 850); b.ty = topY;
          } else {
            b.featN = p2 ? 5 : 3; b.featI = 0; b.featT = 0.12; b.tx = clamp(p.x, minX, maxX); b.ty = topY + 10;
          }
        }
        break;
      }
      case "dive": {
        // first it swoops sideways high above the ledges to Kanu's column, then it drops straight down that
        // column (the purple ground marker shows the whole hit column, so a dive near a wall is easy to read)
        const spd = b.spd || 7.6;
        if (b.y < 436 && Math.abs(b.tx - b.x) > 4) {
          b.y += (380 - b.y) * 0.2;
          b.x += Math.sign(b.tx - b.x) * Math.min(Math.abs(b.tx - b.x), spd);
        } else {
          b.x += clamp(b.tx - b.x, -spd, spd);
          b.y += spd;
        }
        b.x = clamp(b.x, AX0 + 44, AX1 - 44);
        if (Math.floor(b.t * 30) % 2 === 0) burst(b.x, b.y + 10, 1, ["#c9a6ff", "#8a6fc0"], 0.8);
        if (b.y >= b.ty) {
          b.state = "tired"; b.t = 0; b.tiredDur = p2 ? 0.85 : 1.1;
          game.shake = Math.max(game.shake, 6);
          burst(b.x, GROUND_Y - 4, 12, ["#fff1c1", "#ffd9a8", "#c9a6ff"], 2.2);
          sfx("owlFlap");
        }
        break;
      }
      case "tired": {
        const tx = clamp(p.x, minX, maxX);
        b.x += (tx - b.x) * 0.006; // drifts toward Kanu only slowly: go to it to stomp it while it is tired
        b.y += (GROUND_Y - 50 + Math.sin(b.t * 6) * 3 - b.y) * 0.2; // drops low and tired: jump on its back or shoot it!
        if (b.t >= b.tiredDur) { b.state = "rise"; b.t = 0; b.riseSy = b.y; b.flapT = 0; }
        break;
      }
      case "rise": {
        const k = Math.min(1, b.t / 0.7);
        b.y = b.riseSy + (b.homeY - b.riseSy) * (k * k * (3 - 2 * k));
        b.flapT += STEP;
        if (b.flapT >= 0.26) { b.flapT = 0; sfx("owlFlap"); }
        if (k >= 1) { b.state = "fly"; b.t = 0; b.flyDur = p2 ? 0.5 : 0.9; }
        break;
      }
      case "thunder": {
        b.x += (b.tx - b.x) * 0.07; b.y += (b.ty - b.y) * 0.07;
        b.flapT += STEP;
        if (b.flapT >= 0.28) { b.flapT = 0; sfx("owlFlap"); }
        b.strikeT -= STEP;
        if (b.strikeT <= 0) {
          if (b.strikeI < b.strikes) {
            let sx;
            if (b.strikeI === 0) {
              // the first bolt aims at Kanu's column; that column is also the centre of the ring
              sx = clamp(p.x, AX0 + 16, AX1 - 16);
              b.ringX = sx; b.ringDir = Math.random() < 0.5 ? -1 : 1;
            } else {
              // the rest ring that column 90, 140 and 190 px out, alternating sides, always on the side with
              // room in the arena: never right on Kanu (90+ px away), but running away can carry Kanu into
              // the next column
              const k = b.strikeI - 1;
              const side = (k % 2 === 0 ? 1 : -1) * b.ringDir;
              const dist = 90 + (k % 3) * 50;
              sx = b.ringX + side * dist;
              if (sx < AX0 + 20 || sx > AX1 - 20 || Math.abs(sx - p.x) < 90) sx = b.ringX - side * dist;
              sx = clamp(sx, AX0 + 20, AX1 - 20);
              if (Math.abs(sx - p.x) < 90) sx = clamp(p.x + (p.x < (AX0 + AX1) / 2 ? 90 : -90), AX0 + 20, AX1 - 20);
            }
            spawnBossShot({ kind: "strike", x: sx, state: "warn", warn: p2 ? 0.44 : 0.6, hit: 0.2 });
            sfx("thunderWarn");
            b.strikeI++;
            b.strikeT = p2 ? 0.28 : 0.42;
          } else {
            b.state = "fly"; b.t = 0; b.flyDur = p2 ? 0.45 : 0.8; b.flapT = 0;
          }
        }
        break;
      }
      case "feathers": {
        b.x += (b.tx - b.x) * 0.08; b.y += (b.ty - b.y) * 0.08;
        b.featT -= STEP;
        if (b.featT <= 0) {
          if (b.featI < b.featN) {
            const dx = p.x - b.x, dy = (p.y - 20) - b.y, L = Math.hypot(dx, dy) || 1;
            const sp = p2 ? 4.4 : 3.6, off = b.featI - (b.featN - 1) / 2;
            spawnBossShot({ kind: "feather", x: b.x + off * 14, y: b.y + 10, vx: (dx / L) * sp + off * 0.55, vy: (dy / L) * sp, life: 3.4 });
            sfx("featherShot");
            b.featI++; b.featT = p2 ? 0.22 : 0.24;
          } else { b.state = "fly"; b.t = 0; b.flyDur = p2 ? 0.45 : 0.8; b.flapT = 0; }
        }
        break;
      }
    }
  }

  // boss attacks: move, check hits on Kanu, and disappear when done
  function updateBossShots() {
    if (!bossShots.length) return;
    const pb = { x: p.x - 7, y: p.y - 32, w: 14, h: 32 };
    const playing = game.state === "play";
    for (let i = bossShots.length - 1; i >= 0; i--) {
      const s = bossShots[i];
      s.t += STEP;
      let dead = false;
      if (s.kind === "goo") {
        s.vy += s.g; s.x += s.vx; s.y += s.vy;
        if (s.y >= GROUND_Y - 4 || s.x < AX0 || s.x > AX1) { dead = true; burst(s.x, Math.min(s.y, GROUND_Y - 4), 8, ["#5fdfc3", "#3fb69d", "#a2f4e2"], 1.9); }
        else if (playing && overlap(pb, { x: s.x - 8, y: s.y - 8, w: 16, h: 16 })) { damagePlayer(s.x - s.vx * 4); dead = true; burst(s.x, s.y, 8, ["#5fdfc3", "#3fb69d"], 1.9); }
      } else if (s.kind === "boulder") {
        s.vy += s.g; s.x += s.vx; s.y += s.vy;
        if (s.y >= GROUND_Y - 10) { dead = true; burst(s.x, GROUND_Y - 8, 12, ["#c9d7e8", "#9fb0c8", "#5a6478", "#ffffff"], 2.2); sfx("rockBreak"); }
        else if (playing && overlap(pb, { x: s.x - 11, y: s.y - 11, w: 22, h: 22 })) { damagePlayer(s.x - s.vx * 6); dead = true; burst(s.x, s.y, 12, ["#c9d7e8", "#9fb0c8", "#5a6478"], 2.2); sfx("rockBreak"); }
      } else if (s.kind === "wave") {
        s.x += s.dir * s.speed; s.life -= s.speed;
        if (s.life <= 0) { dead = true; burst(s.x, GROUND_Y - 8, 6, s.style === "rock" ? ["#c9d7e8", "#9fb0c8"] : ["#5fdfc3", "#3fb69d"], 1.6); }
        else if (playing && Math.abs(p.x - s.x) < 12 && p.y > GROUND_Y - 24) damagePlayer(s.x - s.dir * 10);
      } else if (s.kind === "rock") {
        if (s.state === "warn") {
          s.warn -= STEP;
          if (s.warn <= 0) { s.state = "fall"; s.vy = 3; }
        } else {
          s.vy = Math.min(s.vy + 0.5, 10); s.y += s.vy;
          if (playing && overlap(pb, { x: s.x - 9, y: s.y - 10, w: 18, h: 20 })) { damagePlayer(s.x); dead = true; burst(s.x, s.y, 12, ["#c9d7e8", "#9fb0c8", "#5a6478"], 2.2); sfx("rockBreak"); }
          else if (s.y >= GROUND_Y - 10) { dead = true; burst(s.x, GROUND_Y - 8, 12, ["#c9d7e8", "#9fb0c8", "#5a6478", "#ffffff"], 2.2); sfx("rockBreak"); game.shake = Math.max(game.shake, 5); }
        }
      } else if (s.kind === "strike") {
        if (s.state === "warn") {
          s.warn -= STEP;
          if (s.warn <= 0) {
            s.state = "hit"; s.hitT = s.hit;
            sfx("thunderStrike");
            game.shake = Math.max(game.shake, 6);
            burst(s.x, GROUND_Y - 4, 10, [LTG.white, LTG.main, "#ffe6a6"], 2.4);
            if (playing && Math.abs(p.x - s.x) < 12) damagePlayer(s.x);
          }
        } else {
          s.hitT -= STEP;
          if (s.hitT <= 0) dead = true;
        }
      } else if (s.kind === "feather") {
        s.x += s.vx; s.y += s.vy; s.life -= STEP;
        if (s.life <= 0 || s.x < AX0 || s.x > AX1 || s.y < 30 || s.y > GROUND_Y - 4) dead = true;
        else if (playing && overlap(pb, { x: s.x - 7, y: s.y - 7, w: 14, h: 14 })) { damagePlayer(s.x - s.vx * 5); dead = true; burst(s.x, s.y, 6, ["#c9a6ff", "#8a6fc0", "#ffffff"], 1.6); }
      }
      if (dead) bossShots.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------ update
  function update() {
    pollGamepad(); // gamepad edges become the same press flags the keyboard sets
    // pause screen (and Options opened from it): the game world is frozen, time does not advance
    if (game.state === "pause") { updatePause(); return; }
    if (game.state === "options" && game.optionsFrom === "pause") { updateMenu(); return; }
    if (game.state === "finale") { updateFinale(); return; }
    if (game.state === "intro") { updateIntro(); return; }
    game.time += STEP;
    if (share.t > 0) share.t = Math.max(0, share.t - STEP); // the "Copied!" note fades away
    if (game.state === "play") game.runT += STEP; // run timer: stopped in pause, menus, cutscenes and on the faint screen
    if (game.toast) { game.toast.t -= STEP; if (game.toast.t <= 0) game.toast = null; }
    if (game.hintT > 0) game.hintT -= STEP;
    if (game.fade > 0) game.fade = Math.max(0, game.fade - 0.06);

    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      q.x += q.vx; q.y += q.vy; q.vy += 0.18; q.vx *= 0.98; q.life--;
      if (q.life <= 0) particles.splice(i, 1);
    }

    if (game.state === "title" || game.state === "levels" || game.state === "options") {
      updateMenu();
      return;
    }

    if (game.state === "faint") { updateFaint(); return; }
    // P or Esc while playing: open the pause screen
    if (press.back || press.pause) { pauseGame(); return; }

    // hit feedback: a short freeze frame, then the screen shake dies down
    if (game.hitStop > 0) { game.hitStop--; return; }
    if (game.shake > 0) game.shake = Math.max(0, game.shake - 1);

    if (p.invuln > 0) p.invuln--;
    if (p.dashCd > 0) p.dashCd--;
    if (p.boltCd > 0) p.boltCd--;
    if (p.coyote > 0) p.coyote--;
    if (p.landLock > 0) p.landLock--;
    if (p.dropT > 0) p.dropT--;
    if (p.hurtT > 0) p.hurtT = Math.max(0, p.hurtT - STEP);

    // duck: hold Down while standing on solid ground or a platform
    const down = downHeld();
    if (down && p.onGround && p.hurtT <= 0 && p.dashT <= 0) {
      p.duck = true;
      p.duckT++;
    } else {
      p.duck = false;
      p.duckT = 0;
    }
    // hold Down for 200 ms on a one-way platform: drop down through it (the floor stays solid)
    if (p.duck && p.duckT >= DUCK_DROP_FRAMES && p.y < GROUND_ROW * TILE - 0.5) {
      p.onGround = false;
      p.coyote = 0;
      p.jumpBuf = 0;
      p.dropT = 8;
      p.vy = 1.6;
      p.duck = false;
      p.duckT = 0;
      burst(p.x, p.y - 2, 5, ["#cbb8dd", "#8a76a8"], 0.8);
      sfx("drop");
    }
    const dir = p.duck ? 0 : moveInput();

    // lightning bolt
    if (press.bolt) { fireBolt(); press.bolt = false; }

    // dash
    if (press.dash && p.hurtT <= 0 && game.hasDash && p.dashLeft && p.dashCd <= 0 && p.dashT <= 0) {
      p.dashT = DASH_FRAMES;
      p.dashLeft = false;
      p.dashCd = DASH_CD;
      p.vy = 0;
      burst(p.x - p.facing * 8, p.y - 16, 8, ["#ffd166", "#fff1c1", "#5fdfc3"], 1.4);
      sfx("dash");
    }
    press.dash = false;

    if (p.dashT > 0) {
      p.vx = p.facing * DASH_SPEED;
      p.vy = 0;
      p.dashT--;
    } else if (p.hurtT <= 0) {
      if (dir !== 0) {
        p.facing = dir;
        p.vx += (dir * MOVE - p.vx) * 0.35;
      } else {
        p.vx *= p.onGround ? 0.55 : 0.92;
        if (Math.abs(p.vx) < 0.05) p.vx = 0;
      }
    } else {
      p.vx *= 0.96;
    }

    // jump (short input buffer: a jump pressed during a dash or just before landing still fires)
    if (press.jump) { p.jumpBuf = 14; press.jump = false; }
    if (p.jumpBuf > 0) {
      p.jumpBuf--;
      if (p.hurtT <= 0 && p.dashT <= 0) {
        if (p.onGround || p.coyote > 0) {
          p.duck = false;
          p.duckT = 0;
          p.vy = JUMP;
          p.onGround = false;
          p.coyote = 0;
          p.landLock = 0;
          p.jumps = 1;
          p.jumpBuf = 0;
          burst(p.x, p.y, 5, ["#cbb8dd", "#8a76a8"], 1.0);
          sfx("jump");
        } else if (p.jumps > 0) {
          p.jumps--;
          p.vy = DJUMP;
          p.jumpBuf = 0;
          burst(p.x, p.y - 2, 10, ["#a2f4e2", "#5fdfc3", "#ffffff"], 1.5);
          sfx("djump");
        }
      }
    }
    if (p.dashT <= 0 && !jumpHeld() && p.vy < -3) p.vy = -3;

    if (p.dashT <= 0) p.vy = Math.min(p.vy + GRAV, MAXFALL);

    p.x += p.vx;
    resolveX();
    const wasAir = !p.onGround;
    const prevVy = p.vy;
    const prevY = p.y;
    p.y += p.vy;
    p.onGround = false;
    resolveY(prevVy, prevY);
    // a fresh 200 ms hold is needed before dropping through the next platform
    if (p.onGround && wasAir) p.duckT = 0;

    if (p.x < 8) { p.x = 8; p.vx = Math.max(0, p.vx); }
    if (p.x > WW - 8) { p.x = WW - 8; p.vx = Math.min(0, p.vx); }
    // boss arenas have solid rock walls on both sides
    if (lvl.arena) {
      if (p.x < lvl.arena.x0 + 8) { p.x = lvl.arena.x0 + 8; p.vx = Math.max(0, p.vx); }
      if (p.x > lvl.arena.x1 - 8) { p.x = lvl.arena.x1 - 8; p.vx = Math.min(0, p.vx); }
    }
    if (p.y < 34) { p.y = 34; p.vy = Math.max(0, p.vy); }
    if (p.onGround) {
      p.coyote = 6;
      p.jumps = 1;
      p.dashLeft = true;
    }

    // pit fall: lose a heart (or the lightning) and restart the level
    if (p.y > WH + 44) {
      if (p.invuln > 0) return;
      game.hp--;
      burst(p.x, WH - 8, 10, ["#5fdfc3", "#a2f4e2"], 1.6);
      if (game.hp <= 0) { faint(); return; }
      sfx("pitFall");
      enterLevel(game.level);
      return;
    }

    // boss fight (boss levels): the boss moves and attacks, and its attacks fly around the arena
    if (lvl.boss) updateBoss(lvl.boss);
    updateBossShots();

    // coins: collect 10 to make the exit rainbow gem appear
    for (const t of lvl.tokens) {
      if (t.taken) continue;
      if (Math.abs(p.x - t.x) < 14 && Math.abs(p.y - 16 - t.y) < 20) {
        t.taken = true;
        game.tokens++;
        burst(t.x, t.y, 12, ["#ffe08a", "#ffd166", "#ffffff"], 1.8);
        sfx("token");
        if (game.tokens >= TOKENS_PER_LEVEL) {
          openExitGem();
        } else {
          toast("Coin " + game.tokens + " / " + TOKENS_PER_LEVEL, 1.1);
        }
      }
    }

    // lanterns -> lightning power-up. In boss arenas the lantern returns 6 seconds after it is taken.
    for (const l of lvl.lanterns) {
      if (l.taken) {
        if (l.respawn) {
          l.reT -= STEP;
          if (l.reT <= 0) { l.taken = false; burst(l.x, l.y, 12, [LTG.white, LTG.main, LTG.light], 1.8); sfx("sparkle"); }
        }
        continue;
      }
      if (Math.abs(p.x - l.x) < 16 && Math.abs(p.y - 16 - l.y) < 24) {
        l.taken = true;
        if (l.respawn) l.reT = 6;
        else if (!game.lanternsGone.includes(l.id)) game.lanternsGone.push(l.id);
        game.hasLightning = true;
        burst(l.x, l.y, 20, [LTG.main, LTG.light, LTG.white, "#ffffff"], 2.4);
        sfx("lantern");
        toast("Lantern spark! Press F to fire lightning (lost if hit)", 3.0);
      }
    }

    // ability pickups (Dash Claw)
    for (const pk of lvl.pickups) {
      if (game.dashTaken) continue;
      if (Math.abs(p.x - pk.x) < 16 && Math.abs(p.y - 16 - pk.y) < 22) {
        game.hasDash = true; game.dashTaken = true; toast("Dash Claw!  Press Shift / X to dash", 3.2);
        if (!game.practice) writeSave();
        burst(pk.x, pk.y, 18, ["#ffd166", "#a2f4e2", "#ffffff"], 2.2);
        sfx("ability");
      }
    }

    // spikes: same hit rule as a monster (lightning takes the hit first)
    if (p.invuln <= 0 && game.state === "play") {
      const spb = { x: p.x - 7, y: p.y - 32, w: 14, h: 32 };
      for (const sp of lvl.spikes) {
        if (p.invuln > 0) break;
        const ext = spikeExt(sp, game.time);
        if (ext < 0.5) continue; // sunk into the socket: safe to stand on or walk over
        if (overlap(spb, { x: sp.x - 6, y: sp.y - 9 * ext, w: 12, h: 9 * ext })) damagePlayer(sp.x);
      }
    }

    // falling rocks: shake when the bear walks under, drop through all platforms, break on the ground, respawn later
    for (const rk of lvl.rocks) {
      if (rk.state === "idle") {
        // 0.5 s warning shake, then a quick drop through every platform
        if (game.state === "play" && Math.abs(p.x - rk.x) < 14 && p.y > rk.y0 + 16) { rk.state = "shake"; rk.t = 0.5; sfx("rockShake"); }
      } else if (rk.state === "shake") {
        rk.t -= STEP;
        if (rk.t <= 0) { rk.state = "fall"; rk.vy = 0.6; }
      } else if (rk.state === "fall") {
        rk.vy = Math.min(rk.vy + 0.40, 9.5);
        rk.y += rk.vy;
        if (game.state === "play") {
          const pb = { x: p.x - 7, y: p.y - 32, w: 14, h: 32 };
          if (overlap(pb, { x: rk.x - 6, y: rk.y - 6, w: 12, h: 12 })) damagePlayer(rk.x);
        }
        // rocks pass through every one-way platform and only break on the solid ground (or in a pit)
        const rc = Math.floor(rk.x / TILE), rr = Math.floor((rk.y + 6) / TILE);
        if (rr >= GROUND_ROW && solid(rc, rr) || rk.y > WH + 20) {
          rk.state = "gone"; rk.timer = 2.4;
          burst(rk.x, Math.min(rk.y + 6, WH - 4), 8, ["#d9d2ea", "#a59cc0", "#ffffff"], 1.8);
          sfx("rockBreak");
        }
      } else if (rk.state === "gone") {
        rk.timer -= STEP;
        if (rk.timer <= 0) { rk.state = "idle"; rk.y = rk.y0; rk.vy = 0; }
      }
    }

    // exit rainbow gem: appears after 10 coins, arms once the bear is clear of it, then opens the next level
    if (lvl.gem.active && !lvl.gem.used) {
      const gb = { x: lvl.gem.x - 14, y: lvl.gem.y - 34, w: 28, h: 34 };
      const pb = { x: p.x - 7, y: p.y - 32, w: 14, h: 32 };
      if (!lvl.gem.armed) {
        if (!overlap(pb, gb)) lvl.gem.armed = true;
      } else if (overlap(pb, gb)) {
        lvl.gem.used = true;
        game.gems++;
        if (!game.practice) markCleared(game.level); // remember this level for the Levels screen
        burst(lvl.gem.x, lvl.gem.y - 18, 28, GEM_COLS.concat(["#ffffff"]), 2.8);
        sfx("door");
        if (game.level < LEVELS.length - 1) {
          sfx("levelUp");
          fadeToLevel(game.level + 1);
          return;
        }
        // last level: the ending cutscene plays
        startFinale();
        return;
      }
    }

    // bolts
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.x += b.vx;
      b.life--;
      let dead = b.life <= 0;
      const c = Math.floor(b.x / TILE), r = Math.floor(b.y / TILE);
      if (solid(c, r) && r >= GROUND_ROW) { dead = true; burst(b.x, b.y, 6, [LTG.white, LTG.main], 1.6); }
      if (lvl.arena && (b.x < lvl.arena.x0 || b.x > lvl.arena.x1)) { dead = true; burst(b.x, b.y, 6, [LTG.white, LTG.main], 1.6); }
      for (const f of lvl.foes) {
        if (!f.alive) continue;
        const fb = foeBox(f);
        if (Math.abs(b.x - (fb.x + fb.w / 2)) < 14 && Math.abs(b.y - (fb.y + fb.h / 2)) < 14) {
          killFoe(f, [LTG.white, LTG.main, LTG.light], "bolt");
          dead = true;
        }
      }
      // lightning hits the boss at any time (it only fizzles while the boss is flashing white from a hit or powering up)
      if (!dead && lvl.boss && lvl.boss.alive) {
        const bb = bossBox(lvl.boss);
        if (b.x > bb.x - 4 && b.x < bb.x + bb.w + 4 && b.y > bb.y - 4 && b.y < bb.y + bb.h + 4) {
          dead = true;
          if (!bossHit(lvl.boss, "bolt")) burst(b.x, b.y, 6, [LTG.white, LTG.main], 1.6);
        }
      }
      // lightning also destroys goo blobs, boulders, feathers and falling rocks in the air
      if (!dead) {
        for (let j = bossShots.length - 1; j >= 0; j--) {
          const s = bossShots[j];
          if (s.kind === "wave" || s.kind === "strike") continue;
          if (Math.abs(b.x - s.x) < 14 && Math.abs(b.y - s.y) < 14) {
            dead = true;
            burst(s.x, s.y, 8, [LTG.white, LTG.main, LTG.light], 1.8);
            if (s.kind === "boulder" || s.kind === "rock") sfx("rockBreak");
            bossShots.splice(j, 1);
            break;
          }
        }
      }
      if (dead) bolts.splice(i, 1);
    }

    // spears thrown by rival bears
    for (let i = spears.length - 1; i >= 0; i--) {
      const s = spears[i];
      s.vy += SPEAR_G;
      s.x += s.vx; s.y += s.vy;
      s.life--;
      let dead = s.life <= 0;
      const sc = Math.floor(s.x / TILE), sr = Math.floor(s.y / TILE);
      if (sr >= GROUND_ROW && sr < ROWS && sc >= 0 && sc < COLS && lvl.grid[sr][sc]) {
        dead = true;
        burst(s.x, s.y, 5, ["#d9b98a", "#a58a6a", "#ffffff"], 1.4);
      }
      // ducking lowers the bear's hit box, so a spear aimed at chest height passes over the head
      const pH = p.duck ? DUCK_H : SPEAR_STAND_H;
      if (!dead && game.state === "play" && p.x - 7 < s.x + 4 && p.x + 7 > s.x - 4 && p.y - pH < s.y + 3 && p.y > s.y - 3) {
        damagePlayer(s.x - sign(s.vx) * 12);
        dead = true;
      }
      if (dead || s.x < -20 || s.x > WW + 20 || s.y < -20 || s.y > WH + 20) spears.splice(i, 1);
    }

    // enemy voices: each foe makes its own little sound now and then when Kanu is near
    for (const f of lvl.foes) {
      if (!f.alive) continue;
      if (f.voiceCd > 0) f.voiceCd--;
      if (f.voiceCd <= 0) {
        f.voiceCd = 200 + Math.floor(Math.random() * 260);
        if (f.kind !== "bear" && Math.abs(p.x - f.x) < 230 && Math.abs(p.y - f.y) < 150) sfx(FOE_VOICE[f.kind]);
      }
    }

    // foes: walkers patrol their ledge, flyers sweep back and forth in the air.
    // Rival bears pause, raise their spear and throw it when the player is close and near their height.
    for (const f of lvl.foes) {
      if (!f.alive) continue;
      f.t += STEP;
      if (f.kind === "bear" && !f.fly) {
        if (f.aimT > 0) {
          f.aimT -= STEP;
          if (f.aimT <= 0) { throwSpear(f); f.spearCd = 115 + Math.floor(Math.random() * 45); }
        } else {
          if (f.spearCd > 0) f.spearCd -= 1;
          f.x += f.dir * f.speed;
          if (f.x <= f.minX) { f.x = f.minX; f.dir = 1; }
          if (f.x >= f.maxX) { f.x = f.maxX; f.dir = -1; }
          const dxp = p.x - f.x;
          if (f.spearCd <= 0 && game.state === "play" && Math.abs(dxp) < 165 && Math.abs(dxp) > 22 && Math.abs(p.y - f.y) < 56) {
            f.dir = dxp >= 0 ? 1 : -1;
            f.aimT = 0.5;
            sfx("growl");
          }
        }
      } else if (f.fly) {
        // bat / bird: patrol the air, then swoop down at the bear
        if (f.swT > 0) {
          f.swT++;
          if (f.swT <= SWOOP_DIVE) {
            // dive: swoop down to the pass point right at the bear's column
            const t = f.swT / SWOOP_DIVE;
            const e = t * t * (3 - 2 * t);
            f.x = f.swSx + (f.swTx - f.swSx) * t;
            f.y = f.swSy + (f.swTy - f.swSy) * e;
          } else {
            // pull up and climb back to patrol height, past the bear
            const t = Math.min(1, (f.swT - SWOOP_DIVE) / SWOOP_RISE);
            const e = 1 - (1 - t) * (1 - t);
            f.x = f.swTx + (f.swEx - f.swTx) * e;
            f.y = f.swTy + (f.swEy - f.swTy) * e;
          }
          if (f.swT >= SWOOP_DIVE + SWOOP_RISE) {
            f.swT = 0;
            f.minX = Math.min(f.minX, f.x); f.maxX = Math.max(f.maxX, f.x);
            f.swCd = SWOOP_CD_MIN + Math.floor(Math.random() * SWOOP_CD_RAND);
          }
        } else if (f.aimT > 0) {
          // wind-up: hover and shake, then dive
          f.aimT -= STEP;
          if (f.aimT <= 0) {
            f.dir = p.x >= f.x ? 1 : -1;
            f.swSx = f.x; f.swSy = f.y;
            f.swTx = clamp(p.x + f.dir * 2, 14, WW - 14);
            f.swTy = p.y - SWOOP_Y; // chest height of a standing bear: passes over a ducking bear
            f.swEx = clamp(f.swTx + f.dir * 38, 12, WW - 12);
            f.swEy = f.ay;
            f.swT = 1;
            sfx("swoosh");
          }
        } else {
          f.x += f.dir * f.speed;
          if (f.x <= f.minX) { f.x = f.minX; f.dir = 1; }
          if (f.x >= f.maxX) { f.x = f.maxX; f.dir = -1; }
          f.y = f.ay + Math.sin(f.t * 2.6 + f.phase) * 6;
          if (f.swCd > 0) f.swCd--;
          const dxp = p.x - f.x, dyp = p.y - f.y;
          if (f.swCd <= 0 && game.state === "play" && Math.abs(dxp) < 120 && dyp > SWOOP_Y + 6 && dyp < 140) {
            f.dir = dxp >= 0 ? 1 : -1;
            f.aimT = SWOOP_WINDUP;
            sfx("chirp");
          }
        }
      } else {
        if (f.chase) f.dir = p.x >= f.x ? 1 : -1; // little slimes summoned by the Slime King run at Kanu
        f.x += f.dir * f.speed;
        if (f.x <= f.minX) { f.x = f.minX; f.dir = 1; }
        if (f.x >= f.maxX) { f.x = f.maxX; f.dir = -1; }
      }

      const sb = foeBox(f);
      // flying foes: ducking lowers the bear's hit box so a swoop passes overhead
      const pbH = f.fly ? (p.duck ? DUCK_H : SPEAR_STAND_H) : 32;
      const pb = { x: p.x - 7, y: p.y - pbH, w: 14, h: pbH };
      if (!overlap(pb, sb)) continue;

      if (p.dashT > 0) {
        killFoe(f, undefined, "dash");
      } else if (p.vy > 0.5 && (p.y - 32) < (sb.y + sb.h * 0.55)) {
        killFoe(f, undefined, "stomp");
        p.vy = -7.2;
        p.jumps = 1;
        p.dashLeft = true;
        p.landLock = 0;
      } else {
        damagePlayer(f.x);
      }
    }

    // dropped hearts: fall to the floor or a platform, rest, and heal one heart when touched
    for (let i = lvl.hearts.length - 1; i >= 0; i--) {
      const h = lvl.hearts[i];
      h.t += STEP;
      if (!h.rest) {
        h.vy = Math.min(h.vy + 0.18, 4);
        h.y += h.vy;
        const hc = Math.floor(h.x / TILE), hr = Math.floor((h.y + 8) / TILE);
        if (hr >= 0 && hr < ROWS && h.vy > 0 && solid(hc, hr)) {
          h.y = hr * TILE - 8; h.restY = h.y; h.rest = true;
        } else if (h.y > WH + 20) { lvl.hearts.splice(i, 1); continue; }
      } else {
        h.y = h.restY + Math.sin(game.time * 3 + h.x * 0.1) * 2;
      }
      if (game.state === "play" && Math.abs(p.x - h.x) < 14 && Math.abs(p.y - 16 - h.y) < 22) {
        if (game.hp < game.maxHp) { game.hp++; toast("Heart +1!", 1.6); }
        burst(h.x, h.y, 10, ["#ff9aa5", "#ff5d73", "#ffffff"], 1.6);
        sfx("heart");
        lvl.hearts.splice(i, 1);
      }
    }

    // camera follows the bear with a soft lag
    const ct = camTarget();
    game.cam.x += (ct.x - game.cam.x) * 0.14;
    game.cam.y += (ct.y - game.cam.y) * 0.14;

    // animation state
    let want;
    if (p.hurtT > 0) want = p.hurtAnim;
    else if (p.dashT > 0) want = "jump_side";
    else if (!p.onGround) want = p.vy < 0 ? "jump_side" : "fall_side";
    else if (p.duck) want = "idle";
    else if (Math.abs(p.vx) > 0.45) want = "walk_side";
    else if (p.landLock > 0) want = "land_side";
    else want = "idle";
    setAnim(want);
    p.animT += STEP;
    const a = ANIMS[p.anim];
    if (!a.loop && p.anim === "land_side" && p.animT * a.fps >= FRAMES) p.landLock = 0;
  }

  // ------------------------------------------------------------------ static level rendering
  function renderLevelStatic(idx) {
    const meta = LEVELS[idx];
    const th = THEMES[meta.theme];
    const g = document.createElement("canvas");
    g.width = WW; g.height = WH;
    const c = g.getContext("2d");
    c.imageSmoothingEnabled = false;
    const rng = mulberry32(555 + idx * 131);

    // sky / cave gradient over the whole level
    const grad = c.createLinearGradient(0, 0, 0, WH);
    grad.addColorStop(0, th.tint[0]);
    grad.addColorStop(1, th.tint[1]);
    c.fillStyle = grad;
    c.fillRect(0, 0, WW, WH);

    if (meta.theme === "cave") {
      // big rounded cave shapes along the floor + hanging stalactites along the ceiling
      c.fillStyle = "rgba(255,255,255,0.04)";
      for (let i = 0; i < 26; i++) {
        const x = rng() * WW, w = 36 + rng() * 46, h = 110 + rng() * 130;
        c.beginPath(); c.ellipse(x, WH - 10, w, h, 0, Math.PI, 0); c.fill();
      }
      c.fillStyle = "rgba(10,8,22,0.55)";
      for (let i = 0; i < 40; i++) {
        const x = rng() * WW, w = 8 + rng() * 14, h = 14 + rng() * 46;
        c.beginPath(); c.moveTo(x - w / 2, 0); c.lineTo(x + w / 2, 0); c.lineTo(x, h); c.closePath(); c.fill();
      }
      // glowing mushrooms on the backdrop near the floor
      c.fillStyle = "rgba(162,244,226,0.10)";
      for (let i = 0; i < 18; i++) {
        const x = rng() * WW, y = 560 + rng() * 100, r = 5 + rng() * 7;
        c.fillRect(x - 1, y, 2, r * 2);
        c.beginPath(); c.ellipse(x, y, r * 1.6, r * 0.8, 0, Math.PI, 0); c.fill();
      }
    } else if (meta.theme === "mountain") {
      // moon + stars scattered over the whole sky
      c.fillStyle = "rgba(255,255,255,0.75)";
      c.beginPath(); c.arc(WW - 150, 70, 16, 0, Math.PI * 2); c.fill();
      c.fillStyle = th.tint[0];
      c.beginPath(); c.arc(WW - 142, 64, 14, 0, Math.PI * 2); c.fill();
      for (let i = 0; i < 220; i++) {
        const x = rng() * WW, y = rng() * 420;
        c.fillStyle = "rgba(255,255,255," + (0.15 + rng() * 0.5).toFixed(2) + ")";
        c.fillRect(x, y, 1, 1);
      }
      // layered peaks across the full width
      for (let layer = 0; layer < 3; layer++) {
        c.fillStyle = ["rgba(20,32,60,0.55)", "rgba(28,44,78,0.75)", "rgba(16,26,50,0.92)"][layer];
        c.beginPath();
        c.moveTo(0, WH);
        let x = 0;
        const y0 = 470 + layer * 50;
        let y = y0;
        c.lineTo(0, y);
        while (x < WW) {
          const peakW = 70 + rng() * 80, peakH = 40 + rng() * 70;
          x += peakW;
          y = clamp(y + (rng() - 0.5) * 50, 400 + layer * 40, 600 + layer * 30);
          c.lineTo(x - peakW / 2, y - peakH * 0.4 - layer * 6);
          c.lineTo(x, y);
        }
        c.lineTo(WW, WH);
        c.closePath();
        c.fill();
        // snow caps on the near layer
        if (layer === 2) {
          c.fillStyle = "rgba(255,255,255,0.22)";
          for (let i = 0; i < 18; i++) {
            const sx = 40 + i * 100 + rng() * 30, sy = 520 + rng() * 70;
            c.beginPath(); c.moveTo(sx - 14, sy + 10); c.lineTo(sx, sy - 12); c.lineTo(sx + 14, sy + 10); c.closePath(); c.fill();
          }
        }
      }
    } else if (meta.theme === "tree") {
      // giant trunks behind
      c.fillStyle = "rgba(10,30,34,0.55)";
      for (let i = 0; i < 11; i++) {
        const x = rng() * WW, w = 34 + rng() * 30;
        c.fillRect(x, 0, w, WH);
        c.fillStyle = "rgba(10,30,34,0.35)";
        for (let j = 0; j < 9; j++) c.beginPath(), c.arc(x + w / 2, 60 + j * 76, 18 + rng() * 12, 0, Math.PI * 2), c.fill();
        c.fillStyle = "rgba(10,30,34,0.55)";
      }
      // canopy blobs at the top
      c.fillStyle = "rgba(14,60,52,0.5)";
      for (let i = 0; i < 34; i++) {
        const x = rng() * WW, y = rng() * 60;
        c.beginPath(); c.arc(x, y, 26 + rng() * 24, 0, Math.PI * 2); c.fill();
      }
      // sun beams
      c.fillStyle = "rgba(255,255,220,0.045)";
      for (let i = 0; i < 8; i++) {
        const x = 80 + i * 160;
        c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 46, 0); c.lineTo(x + 150, WH); c.lineTo(x + 70, WH); c.closePath(); c.fill();
      }
    } else {
      // sky: warm sun low on the horizon + clouds across the level
      const sx0 = WW * 0.62, sy0 = WH * 0.58;
      const sun = c.createRadialGradient(sx0, sy0, 10, sx0, sy0, 230);
      sun.addColorStop(0, "rgba(255,236,180,0.85)");
      sun.addColorStop(0.3, "rgba(255,190,120,0.45)");
      sun.addColorStop(1, "rgba(255,190,120,0)");
      c.fillStyle = sun;
      c.fillRect(sx0 - 260, sy0 - 260, 520, 520);
      c.fillStyle = "rgba(255,250,240,0.9)";
      c.beginPath(); c.arc(sx0, sy0, 30, 0, Math.PI * 2); c.fill();
      for (let layer = 0; layer < 3; layer++) {
        c.fillStyle = ["rgba(255,255,255,0.14)", "rgba(255,240,230,0.26)", "rgba(255,255,255,0.4)"][layer];
        for (let i = 0; i < 14; i++) {
          const cx = rng() * WW, cy = 80 + layer * 150 + rng() * 90, s = 16 + rng() * 18;
          for (let k = 0; k < 5; k++) c.beginPath(), c.arc(cx + k * s * 0.7 - s, cy + (k % 2) * 4, s * (0.7 - k * 0.06), 0, Math.PI * 2), c.fill();
        }
      }
    }

    // glowing motes over the full level
    for (let i = 0; i < 190; i++) {
      const x = rng() * WW, y = rng() * (WH - 40);
      const lvl2 = 0.07 + rng() * 0.17;
      c.fillStyle = "rgba(" + th.motes + "," + lvl2.toFixed(3) + ")";
      c.fillRect(x, y, 1, 1);
    }

    // tiles
    for (let r = 0; r < ROWS; r++) {
      for (let col = 0; col < COLS; col++) {
        if (!lvl.grid[r][col]) continue;
        drawTile(c, col * TILE, r * TILE, r === 0 || !lvl.grid[r - 1][col], col, r, th.tile);
      }
    }
    // spike sockets: only the dark slot is static, the spikes themselves move (drawn every frame)
    for (let r = 0; r < ROWS; r++) {
      for (let col = 0; col < COLS; col++) {
        if (lvl.rows[r] && lvl.rows[r][col] === "^") {
          c.fillStyle = "rgba(12,10,22,0.62)";
          c.fillRect(col * TILE + 1, r * TILE + 13, 14, 3);
          c.fillStyle = "rgba(255,255,255,0.10)";
          c.fillRect(col * TILE + 1, r * TILE + 13, 14, 1);
        }
      }
    }
    return g;
  }

  // how far the spikes of a bed stick out at time t: 0 = hidden in the socket, 1 = full height
  function spikeExt(sp, t) {
    let tc = (t + sp.phase) % SPIKE_PERIOD;
    if (tc < 0) tc += SPIKE_PERIOD;
    if (tc < SPIKE_HIDDEN) return 0;
    tc -= SPIKE_HIDDEN;
    if (tc < SPIKE_RISE) return tc / SPIKE_RISE;
    tc -= SPIKE_RISE;
    if (tc < SPIKE_UP) return 1;
    tc -= SPIKE_UP;
    return Math.max(0, 1 - tc / (SPIKE_PERIOD - SPIKE_HIDDEN - SPIKE_RISE - SPIKE_UP));
  }

  function drawSpikeAt(g, x0, yb, pal, ext) {
    const h = 13 * ext; // spike height above the baseline yb
    if (h < 1) return;
    g.fillStyle = pal[1];
    g.beginPath(); g.moveTo(x0 + 1, yb); g.lineTo(x0 + 5, yb - h * 0.82); g.lineTo(x0 + 9, yb); g.closePath(); g.fill();
    g.fillStyle = pal[0];
    g.beginPath(); g.moveTo(x0 + 8, yb); g.lineTo(x0 + 12, yb - h); g.lineTo(x0 + 16, yb); g.closePath(); g.fill();
    if (ext > 0.6) {
      g.fillStyle = pal[2];
      g.fillRect(x0 + 12, yb - h, 1, 3);
      g.fillRect(x0 + 5, yb - h * 0.82, 1, 3);
    }
    g.fillStyle = pal[1];
    g.fillRect(x0, yb - 1, 16, 1);
  }

  function drawTile(c, x, y, mossTop, col, r, pal) {
    const h = ((col * 7 + r * 13) >> 1) & 3;
    c.fillStyle = pal[0];
    c.fillRect(x, y, TILE, TILE);
    c.fillStyle = pal[1];
    c.fillRect(x, y + TILE - 2, TILE, 2);
    c.fillStyle = pal[2];
    c.fillRect(x + TILE - 1, y, 1, TILE);
    c.fillStyle = pal[3];
    c.fillRect(x + 1 + h * 3, y + 7 + (h & 1) * 2, 2, 2);
    if (h === 2) c.fillRect(x + 10, y + 11, 2, 1);
    if (h === 3) c.fillRect(x + 4, y + 12, 3, 1);

    if (mossTop) {
      c.fillStyle = pal[4];
      c.fillRect(x, y, TILE, 4);
      c.fillStyle = pal[5];
      c.fillRect(x, y + 4, TILE, 1);
      c.fillStyle = pal[6];
      for (let i = 0; i < TILE; i += 2) {
        if (((col * 5 + r * 3 + i) >> 1) % 3 !== 0) c.fillRect(x + i, y, 2, 1);
      }
      c.fillStyle = pal[5];
      const dx = (col * 5 + r * 2) % 13;
      c.fillRect(x + dx, y + 5, 2, 2);
      c.fillRect(x + dx + 6, y + 5, 1, 1);
    }
  }

  // ------------------------------------------------------------------ dynamic drawing
  // rainbow gem colours: the exit gem that appears after all 10 coins are collected
  const GEM_COLS = ["#ff5d73", "#ff9f43", "#ffd166", "#5fdfc3", "#4f8fd6", "#a66bff"];
  // diamond-shaped gem drawn from rows of half widths, with rainbow bands that slide across it over time
  function drawGemShape(g, x, y, rows, t, phase) {
    const shift = Math.floor(t * 7 + phase);
    for (let i = 0; i < rows.length; i++) {
      const hw = rows[i];
      for (let sx = -hw; sx < hw; sx += 2) {
        const k = Math.floor((sx + hw) / 2) + i + shift;
        g.fillStyle = GEM_COLS[((k % GEM_COLS.length) + GEM_COLS.length) % GEM_COLS.length];
        g.fillRect(x + sx, y + i, 2, 1);
      }
    }
  }
  function drawExitGem(g, gem, t) {
    const x = Math.round(gem.x), y = Math.round(gem.y - 20 + Math.sin(t * 2.6) * 2);
    // glow
    const rg = g.createRadialGradient(x, y, 2, x, y, 34);
    rg.addColorStop(0, "rgba(255,255,255,0.40)");
    rg.addColorStop(0.55, "rgba(201,166,255,0.24)");
    rg.addColorStop(1, "rgba(201,166,255,0)");
    g.fillStyle = rg;
    g.fillRect(x - 34, y - 34, 68, 68);
    drawGemShape(g, x, y - 7, [4, 9, 12, 12, 12, 11, 10, 9, 8, 7, 5, 3, 2], t, 0);
    // bright facets on the upper left
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.fillRect(x - 6, y - 4, 5, 1);
    g.fillRect(x - 8, y - 3, 2, 1);
    g.fillRect(x - 9, y - 2, 2, 1);
    // twinkles around the gem
    for (let i = 0; i < 3; i++) {
      const a = t * 2 + i * 2.1;
      const sx = x + Math.cos(a) * 22, sy = y + Math.sin(a) * 20;
      g.fillStyle = Math.floor(t * 6 + i) % 2 ? "#ffffff" : GEM_COLS[i % GEM_COLS.length];
      g.fillRect(Math.round(sx), Math.round(sy), 2, 2);
    }
  }
  function drawToken(g, s, t) {
    const bob = Math.round(Math.sin(t * 3 + s.phase) * 2);
    const x = Math.round(s.x), y = Math.round(s.y + bob);
    // soft glow
    const rg = g.createRadialGradient(x, y, 1, x, y, 12);
    rg.addColorStop(0, "rgba(255,209,102,0.35)");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg;
    g.fillRect(x - 12, y - 12, 24, 24);
    // round gold coin with a rune cross
    for (let dy = -5; dy <= 5; dy++) {
      const half = Math.round(Math.sqrt(Math.max(0, 25 - dy * dy)));
      g.fillStyle = dy <= -4 || dy >= 4 ? "#a86a14" : "#c98a1e";
      g.fillRect(x - half, y + dy, half * 2, 1);
    }
    for (let dy = -3; dy <= 3; dy++) {
      const half = Math.round(Math.sqrt(Math.max(0, 10 - dy * dy)));
      g.fillStyle = "#ffd166";
      g.fillRect(x - half, y + dy, half * 2, 1);
    }
    g.fillStyle = "#fff3c4";
    g.fillRect(x - 2, y - 2, 1, 2);
    g.fillRect(x - 3, y - 1, 2, 1);
    g.fillStyle = "#a86a14";
    g.fillRect(x + 1, y + 1, 2, 1);
    g.fillRect(x + 2, y, 1, 2);
  }

  function drawLantern(g, l, t) {
    const bob = Math.round(Math.sin(t * 2.2 + l.phase) * 2);
    const x = Math.round(l.x), y = Math.round(l.y + bob);
    const rg = g.createRadialGradient(x, y, 2, x, y, 22);
    rg.addColorStop(0, LTG.glow + "0.5)");
    rg.addColorStop(1, LTG.glow + "0)");
    g.fillStyle = rg;
    g.fillRect(x - 22, y - 22, 44, 44);
    // hanging cap + hook
    g.fillStyle = LTG.edge;
    g.fillRect(x - 1, y - 12, 2, 3);
    g.fillStyle = LTG.deep;
    g.fillRect(x - 5, y - 9, 10, 2);
    // paper body (teal, like Kanu's markings)
    g.fillStyle = LTG.dark;
    g.fillRect(x - 6, y - 6, 12, 12);
    g.fillStyle = LTG.main;
    g.fillRect(x - 4, y - 5, 8, 10);
    g.fillStyle = LTG.light;
    g.fillRect(x - 2, y - 3, 4, 6);
    g.fillStyle = LTG.deep;
    g.fillRect(x - 4, y - 1, 8, 1);
    // base
    g.fillStyle = LTG.deep;
    g.fillRect(x - 5, y + 6, 10, 2);
    g.fillStyle = LTG.edge;
    g.fillRect(x - 1, y + 8, 2, 3);
  }

  function drawPickup(g, pk, t) {
    const bob = Math.round(Math.sin(t * 2.4 + pk.phase) * 2);
    const x = Math.round(pk.x), y = Math.round(pk.y + bob);
    const rg = g.createRadialGradient(x, y, 1, x, y, 16);
    rg.addColorStop(0, "rgba(255,209,102,0.45)");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg;
    g.fillRect(x - 16, y - 16, 32, 32);
    // gold claw badge (Dash Claw)
    const rows = [3, 5, 6, 6, 6, 5, 3];
    for (let i = 0; i < rows.length; i++) {
      const w = rows[i];
      g.fillStyle = "#c98a1e";
      g.fillRect(x - w, y - 3 + i, w * 2, 1);
    }
    for (let i = 1; i < 6; i++) {
      const w = rows[i] - 2;
      g.fillStyle = "#ffd166";
      g.fillRect(x - w, y - 3 + i, w * 2, 1);
    }
    g.fillStyle = "#7a4a10";
    g.fillRect(x - 3, y - 2, 6, 1);
    g.fillRect(x - 3, y, 7, 1);
    g.fillRect(x - 3, y + 2, 6, 1);
  }

  function drawSlime(g, s) {
    const sq = 1 + 0.1 * Math.sin(s.t * 9);
    const w = 9 / sq, h = 12 * sq;
    const x = Math.round(s.x), yb = Math.round(s.y);
    for (let dy = 0; dy < Math.round(h); dy++) {
      const t = (dy / h) * 2 - 1;
      const half = Math.round(w * Math.sqrt(Math.max(0, 1 - t * t)));
      if (half <= 0) continue;
      g.fillStyle = dy > h * 0.72 ? "#2a8f7c" : "#3fb69d";
      g.fillRect(x - half, yb - Math.round(h) + dy, half * 2, 1);
    }
    g.fillStyle = "#7fe6cf";
    g.fillRect(x - Math.round(w * 0.5), yb - Math.round(h) + 2, 3, 2);
    g.fillStyle = "#141018";
    g.fillRect(x - 4, yb - Math.round(h * 0.55), 2, 3);
    g.fillRect(x + 2, yb - Math.round(h * 0.55), 2, 3);
    g.fillRect(x - 1, yb - Math.round(h * 0.3), 2, 1);
  }

  function blob(g, cx, cy, rx, ry, col) {
    g.fillStyle = col;
    for (let dy = -ry; dy <= ry; dy++) {
      const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / ry) * (dy / ry))));
      if (half > 0) g.fillRect(cx - half, cy + dy, half * 2, 1);
    }
  }

  // small buffer for the foes: they are drawn in normal size, then blitted 15% larger so the
  // pixels stay crisp (nearest neighbour) instead of blending
  const foeBuf = document.createElement("canvas");
  foeBuf.width = 64; foeBuf.height = 64;
  const foeBufG = foeBuf.getContext("2d");

  function drawFoe(g, f) {
    // warning "!" above a flyer that is winding up its swoop
    if (f.fly && f.aimT > 0 && Math.floor(game.time * 16) % 2 === 0) {
      const wx = Math.round(f.x), wy = Math.round(f.y) - 25;
      g.fillStyle = "#ffd166";
      g.fillRect(wx - 1, wy - 7, 3, 5);
      g.fillRect(wx - 1, wy, 3, 2);
    }
    // anchor of the large sprite: feet for walkers, centre for flyers
    const bx = 32, by = f.fly ? 26 : 52;
    foeBufG.setTransform(1, 0, 0, 1, 0, 0);
    foeBufG.clearRect(0, 0, 64, 64);
    const rx = f.x, ry = f.y;
    f.x = bx; f.y = by;
    if (f.kind === "slime") drawSlime(foeBufG, f);
    else if (f.kind === "bear") drawBearFoe(foeBufG, f);
    else if (f.kind === "bunny") drawBunny(foeBufG, f);
    else if (f.kind === "fox") drawFox(foeBufG, f);
    else if (f.kind === "bat") drawBat(foeBufG, f);
    else drawBird(foeBufG, f);
    f.x = rx; f.y = ry;
    const ax = Math.round(f.x), ay = Math.round(f.y);
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(foeBuf, 0, 0, 64, 64,
      Math.round(ax - bx * FOE_SCALE), Math.round(ay - by * FOE_SCALE),
      Math.round(64 * FOE_SCALE), Math.round(64 * FOE_SCALE));
    g.restore();
  }

  function drawBearFoe(g, f) {
    const x = Math.round(f.x), yb = Math.round(f.y);
    const step = Math.sin(f.t * 9) > 0 ? 2 : 0;
    const main = "#7a5238", dark = "#553626", light = "#d9ad82", ink = "#1a1218";
    g.fillStyle = "rgba(10,8,18,0.28)";
    g.fillRect(x - 9, yb - 1, 18, 2);
    // legs
    g.fillStyle = dark;
    g.fillRect(x - 7, yb - 5 - step, 5, 5 + step);
    g.fillRect(x + 2, yb - 5 - (2 - step), 5, 5 + (2 - step));
    // body + belly
    blob(g, x, yb - 9, 8, 6, main);
    blob(g, x, yb - 8, 4, 4, light);
    // ears
    blob(g, x - 7, yb - 24, 3, 3, main);
    blob(g, x + 7, yb - 24, 3, 3, main);
    g.fillStyle = light;
    g.fillRect(x - 8, yb - 24, 2, 1);
    g.fillRect(x + 6, yb - 24, 2, 1);
    // big round head + muzzle + nose
    blob(g, x, yb - 18, 8, 7, main);
    blob(g, x, yb - 15, 4, 3, light);
    g.fillStyle = ink;
    g.fillRect(x - 1, yb - 17, 2, 2);
    // grumpy eyes and brows
    g.fillRect(x - 5, yb - 20, 2, 3);
    g.fillRect(x + 3, yb - 20, 2, 3);
    g.fillRect(x - 6, yb - 22, 3, 1);
    g.fillRect(x + 3, yb - 22, 3, 1);
    g.fillRect(x - 4, yb - 21, 1, 1);
    g.fillRect(x + 3, yb - 21, 1, 1);
    // fur highlight
    g.fillStyle = "#a87a56";
    g.fillRect(x - 4, yb - 25, 3, 1);
    g.fillRect(x + 2, yb - 25, 2, 1);
    // little spear in the paw: held low on the walk, raised high while aiming
    const sd = f.dir >= 0 ? 1 : -1;
    if (f.aimT > 0) {
      const bx = x + sd * 7;
      g.fillStyle = "#c99a5a";
      g.fillRect(bx - 1, yb - 32, 2, 14);
      g.fillStyle = "#dfe6f2";
      g.fillRect(bx - 1, yb - 36, 2, 4);
      g.fillStyle = "#ffffff";
      g.fillRect(bx - 1, yb - 36, 1, 2);
    } else {
      g.fillStyle = "#c99a5a";
      g.fillRect(x + (sd > 0 ? 4 : -13), yb - 17, 9, 2);
      g.fillStyle = "#dfe6f2";
      g.fillRect(x + (sd > 0 ? 13 : -16), yb - 18, 3, 4);
    }
  }

  function drawSpear(g, s) {
    const ang = Math.atan2(s.vy, s.vx);
    g.save();
    g.translate(Math.round(s.x), Math.round(s.y));
    g.rotate(ang);
    // wooden shaft
    g.fillStyle = "#c99a5a";
    g.fillRect(-9, -1, 15, 2);
    g.fillStyle = "#6b4a2a";
    g.fillRect(-9, 0, 15, 1);
    // steel head
    g.fillStyle = "#dfe6f2";
    g.fillRect(6, -2, 3, 4);
    g.fillRect(9, -1, 2, 2);
    g.fillRect(11, 0, 1, 1);
    g.fillStyle = "#ffffff";
    g.fillRect(6, -2, 2, 1);
    // red tuft at the tail
    g.fillStyle = "#ff8f8f";
    g.fillRect(-12, -2, 3, 4);
    g.restore();
  }

  // bunny foe: a cream rabbit with long pink-lined ears, a round white tail and big feet.
  // One pixel per character; the whole sprite turns to face the walking direction.
  const BUNNY_SPR = [
    "......WW......WW....",
    ".....WWWW....WWWW...",
    ".....WppW....WppW...",
    ".....WppW....WppW...",
    ".....WppW....WppW...",
    ".....WppW....WppW...",
    ".....WddW....WddW...",
    ".....WWWW....WWWW...",
    ".....WWWWWWWWWWWW...",
    "....sWWWWWWWWWWWWW..",
    "...sWWWWWWWWWWWWWWW.",
    "...sWWWWWWWWWWwkWWW.",
    "...sWWWWWWWWWWkkWWW.",
    "...sWWWWWWWppWWWWWpp",
    "...sWWWWWWWWWWWWWWd.",
    "....sWWWWWWWWWWWWW..",
    "....WWWWWWWWWWWWWW..",
    ".wwwWWWWssssssWWWWW.",
    "wwwwwWWWWWWWWWWWWWWW",
    "wwwwwWWWWWWWWWWWWWWW",
    "wwwwwWWWWWWWWWWWWWWW",
    "...WwwwwwwwWwwwwwwww",
    "....wwwwwwwWwwwwwwww",
    "....sssssss.ssssssss",
  ];
  const BUNNY_COL = { W: "#f2e9e4", w: "#ffffff", s: "#cdb9b1", p: "#f2a1b5", d: "#d9809a", k: "#1a1218" };
  function drawBunny(g, f) {
    const x = Math.round(f.x), gy = Math.round(f.y);
    const hop = Math.round(Math.abs(Math.sin(f.t * 6)) * 6), yb = gy - hop;
    g.fillStyle = "rgba(10,8,18,0.28)";
    g.fillRect(x - 6, gy - 1, 12, 2);
    const w = BUNNY_SPR[0].length, left = x - Math.round(w / 2), top = yb - BUNNY_SPR.length;
    const flip = f.dir < 0;
    for (let r = 0; r < BUNNY_SPR.length; r++) {
      const row = BUNNY_SPR[r];
      for (let c = 0; c < w; c++) {
        const ch = row[c];
        if (ch === ".") continue;
        g.fillStyle = BUNNY_COL[ch];
        g.fillRect(left + (flip ? w - 1 - c : c), top + r, 1, 1);
      }
    }
  }

  function drawFox(g, f) {
    const x = Math.round(f.x), yb = Math.round(f.y);
    const step = Math.sin(f.t * 12) > 0 ? 1 : 0;
    const main = "#e07a3a", shade = "#b5561f", light = "#fff1e0", ink = "#1a1218";
    g.fillStyle = "rgba(10,8,18,0.28)";
    g.fillRect(x - 8, yb - 1, 16, 2);
    // legs
    g.fillStyle = shade;
    g.fillRect(x - 6, yb - 3 - step, 3, 3 + step);
    g.fillRect(x + 3, yb - 3 - (1 - step), 3, 3 + (1 - step));
    // fluffy tail with a white tip, trailing behind
    const tx = f.dir >= 0 ? -1 : 1;
    blob(g, x + tx * 9, yb - 9, 4, 3, main);
    g.fillStyle = light;
    g.fillRect(x + tx * 11 - 1, yb - 12, 3, 3);
    // body + chest
    blob(g, x, yb - 6, 7, 4, main);
    g.fillStyle = light;
    g.fillRect(x - 2, yb - 7, 4, 4);
    // ears
    const ex = f.dir >= 0 ? 1 : -1;
    g.fillStyle = main;
    g.fillRect(x - 5 + ex, yb - 20, 3, 4);
    g.fillRect(x + 2 + ex, yb - 20, 3, 4);
    g.fillStyle = shade;
    g.fillRect(x - 4 + ex, yb - 19, 1, 2);
    g.fillRect(x + 3 + ex, yb - 19, 1, 2);
    // head + muzzle + nose + eye
    blob(g, x, yb - 12, 6, 5, main);
    g.fillStyle = light;
    g.fillRect(x + (f.dir >= 0 ? 2 : -5), yb - 10, 3, 2);
    g.fillStyle = ink;
    g.fillRect(x + (f.dir >= 0 ? 5 : -6), yb - 11, 1, 1);
    g.fillRect(x + (f.dir >= 0 ? 1 : -2), yb - 13, 2, 2);
  }

  function drawBat(g, f) {
    const x = Math.round(f.x) + (f.aimT > 0 ? (Math.floor(f.t * 40) % 2 ? 2 : -2) : 0), y = Math.round(f.y);
    const flap = Math.sin(f.t * 13) > 0 ? 0 : 3;
    const main = "#6b4a8f", dark = "#3e2a5c", light = "#c9a6ff", ink = "#140f1e";
    // flapping wings
    g.fillStyle = dark;
    g.fillRect(x - 11, y - 2 - flap, 3, 4 + flap);
    g.fillRect(x - 8, y - 1 - flap, 2, 4 + flap);
    g.fillRect(x + 8, y - 2 - flap, 3, 4 + flap);
    g.fillRect(x + 6, y - 1 - flap, 2, 4 + flap);
    // ears + body
    g.fillStyle = main;
    g.fillRect(x - 4, y - 7, 2, 3);
    g.fillRect(x + 2, y - 7, 2, 3);
    blob(g, x, y, 5, 4, main);
    // glowing eyes + fangs
    g.fillStyle = "#ffe08a";
    g.fillRect(x - 3, y - 1, 2, 2);
    g.fillRect(x + 1, y - 1, 2, 2);
    g.fillStyle = ink;
    g.fillRect(x - 2, y, 1, 1);
    g.fillRect(x + 1, y, 1, 1);
    g.fillStyle = light;
    g.fillRect(x - 1, y + 2, 1, 1);
    g.fillRect(x + 1, y + 2, 1, 1);
  }

  function drawBird(g, f) {
    const x = Math.round(f.x) + (f.aimT > 0 ? (Math.floor(f.t * 40) % 2 ? 2 : -2) : 0), y = Math.round(f.y);
    const flap = Math.sin(f.t * 14) > 0 ? 0 : 3;
    const main = "#4f8fd6", dark = "#2f5f9c", belly = "#ffe3b8", beak = "#ffb347", ink = "#141020";
    // tail feathers
    g.fillStyle = dark;
    g.fillRect(x - (f.dir >= 0 ? 9 : -6), y - 1, 3, 3);
    // flapping wings
    g.fillRect(x - 6, y - 5 - flap, 5, 3);
    g.fillRect(x + 1, y - 5 - flap, 5, 3);
    // body + belly
    blob(g, x, y, 6, 5, main);
    g.fillStyle = belly;
    g.fillRect(x - 3, y + 1, 5, 3);
    // head + beak + eye
    const hx = x + (f.dir >= 0 ? 2 : -2);
    blob(g, hx, y - 5, 4, 4, main);
    g.fillStyle = beak;
    g.fillRect(x + (f.dir >= 0 ? 6 : -8), y - 6, 2, 2);
    g.fillRect(x - 1, y + 4, 1, 2);
    g.fillRect(x + 2, y + 4, 1, 2);
    g.fillStyle = ink;
    g.fillRect(x + (f.dir >= 0 ? 3 : -5), y - 7, 1, 2);
  }

  function drawHeartPickup(g, h, t) {
    const x = Math.round(h.x), y = Math.round(h.y);
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    const rg = g.createRadialGradient(x, y, 1, x, y, 14);
    rg.addColorStop(0, "rgba(255,120,140,0.45)");
    rg.addColorStop(1, "rgba(255,120,140,0)");
    g.fillStyle = rg;
    g.fillRect(x - 14, y - 14, 28, 28);
    for (let r = 0; r < HEART.length; r++) {
      for (let c = 0; c < 7; c++) {
        if (HEART[r][c] !== "1") continue;
        g.fillStyle = r < 2 ? "#ffb3bd" : "#ff5d73";
        g.fillRect(x - 7 + c * 2, y - 6 + r * 2, 2, 2);
      }
    }
    g.fillStyle = pulse > 0.5 ? "#ffffff" : "#ffe6ea";
    g.fillRect(x - 4, y - 4, 2, 2);
  }

  function drawRock(g, rk, t) {
    if (rk.state === "gone") return;
    const theme = LEVELS[game.level].theme;
    const pal = theme === "cave" ? ["#6f5f8f", "#43375e", "#c9bce6"]
      : theme === "mountain" ? ["#8f9cb5", "#4f596e", "#eef4ff"]
      : theme === "tree" ? ["#8a5a2b", "#4e3018", "#e0b072"]
      : ["#ffd9a8", "#c98f5a", "#fff4dc"];
    let x = Math.round(rk.x), y = Math.round(rk.y);
    if (rk.state === "shake") x += (Math.floor(t * 60) % 2) ? 1 : -1;
    // small cap it hangs from
    g.fillStyle = "#2a2238";
    g.fillRect(x - 4, y - 10, 8, 2);
    g.fillStyle = pal[1];
    g.fillRect(x - 1, y - 8, 2, 3);
    // rough round stone
    for (let dy = -5; dy <= 5; dy++) {
      const half = Math.round(6 * Math.sqrt(Math.max(0, 1 - (dy / 6) * (dy / 6))));
      g.fillStyle = dy > 2 ? pal[1] : pal[0];
      g.fillRect(x - half, y + dy, half * 2, 1);
    }
    g.fillStyle = pal[2];
    g.fillRect(x - 3, y - 3, 2, 2);
    g.fillRect(x + 1, y - 1, 1, 1);
    g.fillStyle = pal[1];
    g.fillRect(x - 4, y + 2, 3, 1);
    g.fillRect(x, y + 4, 3, 1);
    if (rk.state === "shake") {
      g.fillStyle = "#fff6c9";
      g.fillRect(x - 9, y - 8, 1, 3);
      g.fillRect(x + 8, y - 6, 1, 3);
    }
    // short dust trail above a falling rock so its column stays easy to read
    if (rk.state === "fall") {
      g.fillStyle = pal[1] + "99";
      g.fillRect(x - 2, y - 12, 4, 2);
      g.fillStyle = pal[1] + "55";
      g.fillRect(x + 1, y - 18, 3, 2);
      g.fillRect(x - 3, y - 22, 2, 2);
    }
  }

  function drawBolt(g, b, t) {
    // jagged lightning streak
    const steps = 6;
    let px = b.x - b.dir * 18, py = b.y;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const nx = b.x - b.dir * 18 + b.dir * 18 * k;
      const ny = b.y + Math.sin(i * 2.1 + b.seed + t * 40) * 4;
      g.strokeStyle = LTG.glow + "0.55)";
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      g.strokeStyle = LTG.white;
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      px = nx; py = ny;
    }
    // bright head
    g.fillStyle = "#ffffff";
    g.fillRect(Math.round(b.x) - 2, Math.round(b.y) - 2, 4, 4);
    g.fillStyle = LTG.main;
    g.fillRect(Math.round(b.x) - 3, Math.round(b.y) - 1, 6, 2);
  }

  // big boss sprite: 2x the pixel art (nearest neighbour). It flashes bright white before each attack
  // and while enraged, shudders white when hit, and flickers while it breaks apart.
  const bossBuf = document.createElement("canvas");
  const bossBufG = bossBuf.getContext("2d");
  function drawBoss(g, b) {
    const def = BOSS_DEF[b.kind];
    const img = sheets[def.sheet];
    if (!img) return;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (bossBuf.width !== iw || bossBuf.height !== ih) { bossBuf.width = iw; bossBuf.height = ih; }
    bossBufG.setTransform(1, 0, 0, 1, 0, 0);
    bossBufG.globalCompositeOperation = "source-over";
    bossBufG.clearRect(0, 0, iw, ih);
    bossBufG.imageSmoothingEnabled = false;
    bossBufG.drawImage(img, 0, 0);
    let tint = 0, tintCol = "255,255,255", alpha = 1;
    if (b.state === "flash" && Math.floor(b.t * 16) % 2 === 0) tint = 0.85; // brief flash before every attack
    else if (b.state === "rage") { tint = 0.5 + 0.35 * Math.sin(b.t * 30); tintCol = "255,240,170"; }
    if (b.hurtT > 0 && Math.floor(b.hurtT * 44) % 2 === 0) tint = Math.max(tint, 0.8);
    if (b.state === "dying") { tint = Math.max(0, 0.55 + 0.45 * Math.sin(b.t * 34)); if (Math.floor(b.t * 30) % 2 === 0) alpha = 0.6; }
    if (tint > 0.02) {
      bossBufG.globalCompositeOperation = "source-atop";
      bossBufG.fillStyle = "rgba(" + tintCol + "," + clamp(tint, 0, 1).toFixed(3) + ")";
      bossBufG.fillRect(0, 0, iw, ih);
    }
    const S = 2, w = iw * S, h = ih * S;
    const dx = Math.round(b.x - w / 2);
    const dy = def.anchor === "center" ? Math.round(b.y - h / 2) : Math.round(b.y - (h - def.padBottom) - (b.bob || 0));
    g.save();
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = false;
    g.drawImage(bossBuf, 0, 0, iw, ih, dx, dy, w, h);
    g.restore();
    // warning "!" while it flashes before an attack
    if (b.state === "flash" && Math.floor(game.time * 16) % 2 === 0) {
      const wx = Math.round(b.x), wy = dy - 8;
      g.fillStyle = "#ffd166";
      g.fillRect(wx - 1, wy - 7, 3, 5);
      g.fillRect(wx - 1, wy, 3, 2);
    }
    // dizzy stars over a resting boss (slime at rest, golem stunned, owl tired): its soft moment, when any touch
    // is a safe stomp. The stars sit over the hit box so they match where the touch rule applies.
    if (b.alive && bossStompable(b)) {
      const sx = Math.round(dx + w / 2), sy = Math.round(dy) - 14; // just over the top of the sprite
      for (let i = 0; i < 3; i++) {
        const a = b.t * 5 + i * 2.094;
        const px = Math.round(sx + Math.cos(a) * 20), py = Math.round(sy + Math.sin(a) * 4);
        g.fillStyle = "#3a2420";
        g.fillRect(px - 3, py - 2, 6, 6);
        g.fillStyle = i === 0 ? "#fff1c1" : "#ffd166";
        g.fillRect(px - 2, py - 2, 4, 4);
      }
    }
    // flapping wings on the Storm Owl: a small feather beat that speeds up in phase 2
    if (b.kind === "owl" && b.alive) {
      for (const s of [-1, 1]) {
        const f = Math.sin((b.t || 0) * 18 + (s > 0 ? 1.6 : 0));
        if (f > 0.3) {
          g.fillStyle = "#c9a6ff";
          g.fillRect(dx + (s > 0 ? w - 4 : 2), dy + Math.round(20 + f * 8), 3, 6);
        }
      }
    }
  }

  // Storm Owl dive marker: a purple column of the full dive hit width (owl 84 px + Kanu 14 px = 98 px) with a
  // down arrow where the dive ends. Shown while the owl flashes before a dive and while it dives.
  function drawDiveWarn(g, b, t) {
    if (b.kind !== "owl" || !b.alive || !b.vis) return;
    if (!(b.state === "dive" || (b.state === "flash" && b.nextAct === "dive"))) return;
    const x = Math.round(b.tx), gy = Math.min(GROUND_Y, Math.round(b.ty + 34));
    g.save();
    g.globalAlpha = 0.10 + 0.07 * Math.sin(t * 26);
    g.fillStyle = "#c9a6ff"; g.fillRect(x - 49, 0, 98, gy);
    g.globalAlpha = 0.9;
    g.fillStyle = "#e6d6ff";
    for (let k = 0; k < 7; k++) g.fillRect(x - (49 - k * 7), gy - 2 - (7 - k) * 3, (49 - k * 7) * 2, 3);
    g.restore();
  }

  // boss attacks: goo blobs, boulders, rock waves, falling rocks, lightning strikes and feathers
  function drawBossShot(g, s, t) {
    const x = Math.round(s.x), y = Math.round(s.y);
    if (s.kind === "goo") {
      g.fillStyle = "#173c3a"; g.fillRect(x - 8, y - 7, 16, 14); g.fillRect(x - 7, y - 8, 14, 16);
      g.fillStyle = "#3fb69d"; g.fillRect(x - 6, y - 6, 12, 12);
      g.fillStyle = "#5fdfc3"; g.fillRect(x - 4, y - 4, 6, 5);
      g.fillStyle = "#eafff9"; g.fillRect(x - 3, y - 3, 2, 2);
    } else if (s.kind === "boulder") {
      g.fillStyle = "#3a2420"; g.fillRect(x - 12, y - 10, 24, 20); g.fillRect(x - 10, y - 12, 20, 24);
      g.fillStyle = "#5a7ca8"; g.fillRect(x - 10, y - 10, 20, 20);
      g.fillStyle = "#9fb0c8"; g.fillRect(x - 7, y - 7, 9, 8);
      g.fillStyle = "#46597a"; g.fillRect(x + 1, y + 2, 8, 7);
      g.fillStyle = "#c9d7e8"; g.fillRect(x - 5, y - 5, 4, 3);
    } else if (s.kind === "wave") {
      for (let k = 0; k < 3; k++) {
        const h = 8 + ((Math.floor(t * 20 + k * 1.7) % 3) + 3) % 3 * 2;
        const ox = x + (k - 1) * 7;
        g.fillStyle = s.style === "rock" ? "#3a2420" : "#173c3a";
        g.fillRect(ox - 4, y - h - 1, 8, h + 2);
        g.fillStyle = s.style === "rock" ? (k === 1 ? "#eaf2ff" : "#9fb0c8") : (k === 1 ? "#5fdfc3" : "#3fb69d");
        g.fillRect(ox - 3, y - h + 1, 6, h - 1);
        g.fillStyle = s.style === "rock" ? "#5a6478" : "#a2f4e2";
        g.fillRect(ox - 2, y - h + 2, 2, 3);
      }
    } else if (s.kind === "rock") {
      if (s.state === "warn") {
        // warning: a faint band of the true hit width (rock 18 px + Kanu 14 px = +-16 px) at the spot where the
        // rock will land (the target's height, so it also shows on a ledge), a blinking "!" and a down-arrow
        const gy = Math.min(GROUND_Y, Math.round(s.ty || GROUND_Y));
        g.globalAlpha = 0.10 + 0.07 * Math.sin(t * 14);
        g.fillStyle = "#ffd166"; g.fillRect(x - 16, 0, 32, gy);
        g.globalAlpha = 1;
        if (Math.floor(t * 14) % 2 === 0) {
          g.fillStyle = "#ffd166";
          g.fillRect(x - 1, gy - 36, 3, 6); g.fillRect(x - 1, gy - 28, 3, 3);
          g.fillRect(x - 8, gy - 20, 17, 3); g.fillRect(x - 5, gy - 17, 11, 2); g.fillRect(x - 2, gy - 14, 5, 2);
        }
        g.fillStyle = "rgba(16,12,26,0.5)"; g.fillRect(x - 16, gy - 2, 32, 2);
      } else {
        g.fillStyle = "#3a2420"; g.fillRect(x - 11, y - 9, 22, 18); g.fillRect(x - 9, y - 11, 18, 22);
        g.fillStyle = "#737f96"; g.fillRect(x - 9, y - 9, 18, 18);
        g.fillStyle = "#c9d7e8"; g.fillRect(x - 6, y - 6, 8, 6);
        g.fillStyle = "#454e61"; g.fillRect(x + 1, y + 1, 7, 6);
      }
    } else if (s.kind === "strike") {
      if (s.state === "warn") {
        // telegraph: a faint band of the full hit width (|dx| < 12), a thin blinking beam and sparking ground markers
        g.globalAlpha = 0.10 + 0.08 * Math.sin(t * 30);
        g.fillStyle = LTG.main; g.fillRect(x - 12, Math.max(0, s.y0 || 0), 24, GROUND_Y);
        g.globalAlpha = 0.3 + 0.25 * Math.sin(t * 30);
        g.fillStyle = LTG.main; g.fillRect(x - 1, Math.max(0, s.y0 || 0), 2, GROUND_Y);
        g.globalAlpha = 0.85;
        g.fillStyle = LTG.white;
        for (let k = 0; k < 4; k++) g.fillRect(x - 12 + k * 7, GROUND_Y - 4 - (k % 2) * 4, 3, 3);
        g.globalAlpha = 1;
      } else {
        // the strike: jagged bolt from the sky to the ground
        let px = x, py = 0;
        for (let k = 1; k <= 12; k++) {
          const ny = (GROUND_Y / 12) * k;
          const nx = x + (k === 12 ? 0 : Math.sin(k * 2.7 + s.t * 60) * 9);
          g.strokeStyle = LTG.glow + "0.7)"; g.lineWidth = 9; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
          g.strokeStyle = LTG.white; g.lineWidth = 3; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
          px = nx; py = ny;
        }
        g.fillStyle = "#ffffff"; g.fillRect(x - 5, GROUND_Y - 6, 10, 6);
      }
    } else if (s.kind === "feather") {
      g.fillStyle = "#3a2420"; g.fillRect(x - 7, y - 3, 14, 6); g.fillRect(x - 5, y - 5, 10, 10);
      g.fillStyle = "#c9a6ff"; g.fillRect(x - 6, y - 2, 12, 4);
      g.fillStyle = "#8a6fc0"; g.fillRect(x - 3, y - 4, 7, 2); g.fillRect(x - 3, y + 2, 7, 2);
      g.fillStyle = "#6b4a8f"; g.fillRect(x - 8, y - 1, 3, 2);
    }
  }

  function drawPlayer(g) {
    const a = ANIMS[p.anim];
    const sheet = sheets[a.sheet];
    if (!sheet) return;
    let f = Math.floor(p.animT * a.fps);
    f = a.loop ? f % FRAMES : Math.min(f, FRAMES - 1);
    const dx = Math.round(p.x) - 32, dy = Math.round(p.y) - 62;
    const flip = !(p.anim === "idle" || p.anim === "hurt") && p.facing < 0;
    g.save();
    if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) g.globalAlpha = 0.55;
    if (p.duck) {
      // duck pose: the idle frame squashed down to 65% height, feet stay on the ground
      const dw = 70, dh = 42;
      const ox = Math.round(p.x) - dw / 2, oy = Math.round(p.y) - dh + 1;
      if (flip) {
        g.translate(ox + dw, oy);
        g.scale(-1, 1);
        g.drawImage(sheet, f * SPR, 0, SPR, SPR, 0, 0, dw, dh);
      } else {
        g.drawImage(sheet, f * SPR, 0, SPR, SPR, ox, oy, dw, dh);
      }
    } else if (flip) {
      g.translate(dx + SPR, dy);
      g.scale(-1, 1);
      g.drawImage(sheet, f * SPR, 0, SPR, SPR, 0, 0, SPR, SPR);
    } else {
      g.drawImage(sheet, f * SPR, 0, SPR, SPR, dx, dy, SPR, SPR);
    }
    g.restore();
    // small lightning halo while powered
    if (game.hasLightning) {
      const hx = Math.round(p.x), hy = Math.round(p.y - 20);
      const pulse = Math.floor(game.time * 12) % 2;
      g.fillStyle = pulse ? LTG.white : LTG.main;
      g.fillRect(hx - 22, hy - 2, 3, 2);
      g.fillRect(hx + 19, hy - 2, 3, 2);
      if (Math.floor(game.time * 7) % 3 === 0) {
        g.fillStyle = LTG.light;
        g.fillRect(hx - 26, hy - 6, 2, 2);
        g.fillRect(hx + 24, hy - 8, 2, 2);
      }
    }
  }

  // ------------------------------------------------------------------ HUD + overlays
  const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];
  function drawHeart(g, x, y, full, px) {
    for (let r = 0; r < HEART.length; r++) {
      for (let c = 0; c < 7; c++) {
        if (HEART[r][c] !== "1") continue;
        g.fillStyle = full ? (r < 2 ? "#ff9aa5" : "#ff5d73") : "#3d3350";
        g.fillRect(x + c * px, y + r * px, px, px);
      }
    }
  }

  function drawBadge(g, x, y, on, col, dark, icon) {
    g.fillStyle = "rgba(20,16,30,0.65)";
    g.fillRect(x - 2, y - 2, 18, 18);
    g.fillStyle = on ? col : dark;
    g.fillRect(x - 2, y - 2, 18, 1); g.fillRect(x - 2, y - 2, 1, 18);
    g.fillStyle = on ? "#ffffff" : "#2a2238";
    if (icon === "bolt") {
      // lightning bolt icon
      g.fillRect(x + 7, y + 1, 3, 4); g.fillRect(x + 5, y + 4, 4, 3); g.fillRect(x + 9, y + 5, 4, 2);
      g.fillRect(x + 7, y + 9, 4, 3); g.fillRect(x + 5, y + 8, 3, 3);
    } else if (icon === "dash") {
      g.fillRect(x + 2, y + 4, 9, 2); g.fillRect(x + 4, y + 8, 8, 2); g.fillRect(x + 2, y + 12, 9, 2);
    } else {
      g.fillRect(x + 1, y + 8, 3, 5); g.fillRect(x + 4, y + 4, 3, 5); g.fillRect(x + 7, y, 3, 5); g.fillRect(x + 10, y + 4, 3, 5); g.fillRect(x + 13, y + 8, 3, 5);
    }
  }

  function drawHUD(g) {
    for (let i = 0; i < game.maxHp; i++) drawHeart(g, 10 + i * 17, 10, i < game.hp, 2);

    const bossLvl = !!LEVELS[game.level].boss;
    // coins counter (top right) — boss levels have no coins
    g.font = 'bold 10px "Courier New", monospace';
    g.textAlign = "right";
    g.textBaseline = "middle";
    if (!bossLvl) {
      g.fillStyle = "#ffe6a6";
      g.fillText(game.tokens + " / " + TOKENS_PER_LEVEL, VIEW_W - 10, 15);
      // coin icon
      const cx = VIEW_W - 64, cy = 15;
      for (let dy = -4; dy <= 4; dy++) {
        const half = Math.round(Math.sqrt(Math.max(0, 16 - dy * dy)));
        g.fillStyle = Math.abs(dy) >= 3 ? "#a86a14" : "#ffd166";
        g.fillRect(cx - half, cy + dy, half * 2, 1);
      }
      g.fillStyle = "#fff3c4";
      g.fillRect(cx - 1, cy - 1, 2, 2);
    }
    // rainbow gems collected so far in the run (below the coins)
    drawGemShape(g, VIEW_W - 64, 27, [2, 3, 4, 4, 4, 3, 2, 1], game.time, 0);
    g.fillStyle = "#eafff9";
    g.fillText(game.gems + " / " + LEVELS.length, VIEW_W - 10, 32);

    // level name (top centre); on boss levels the boss name and its health bar instead
    g.font = 'bold 9px "Courier New", monospace';
    g.textAlign = "center";
    g.fillStyle = "rgba(234,255,249,0.75)";
    if (!bossLvl) {
      g.fillText("Level " + (game.level + 1) + "/" + LEVELS.length + "  " + LEVELS[game.level].name, VIEW_W / 2, 14);
    } else {
      g.fillText("Level " + (game.level + 1) + "/" + LEVELS.length + "  BOSS FIGHT", VIEW_W / 2, 9);
      const lb = lvl.boss;
      if (lb && lb.vis) {
        const bx0 = VIEW_W / 2 - 68, by0 = 15;
        g.fillStyle = lb.phase === 2 ? "#ffb08a" : "#ffd166";
        g.fillText(BOSS_DEF[lb.kind].name + (lb.alive ? "" : " defeated!"), VIEW_W / 2, by0 + 3);
        g.fillStyle = "rgba(16,12,26,0.78)";
        g.fillRect(bx0 - 3, by0 + 8, 142, 8);
        const n = lb.maxHp, segW = Math.floor((136 - (n - 1) * 3) / n), segStep = segW + 3;
        for (let i = 0; i < n; i++) {
          const on = i < lb.hp;
          g.fillStyle = on ? (lb.phase === 2 ? "#ff8f6b" : LTG.main) : "rgba(255,255,255,0.16)";
          g.fillRect(bx0 + i * segStep, by0 + 10, segW, 4);
        }
        // marker between phase 1 and phase 2 (half the hits on each side)
        g.fillStyle = "#17121a";
        g.fillRect(bx0 + (n / 2) * segStep - 2, by0 + 8, 2, 8);
      }
    }

    // power badges under the hearts: lightning, dash
    drawBadge(g, 12, 28, game.hasLightning, LTG.light, "#1d5f57", "bolt");
    drawBadge(g, 34, 28, game.hasDash, "#ffd166", "#6b5a2a", "dash");
    // boss fight without lightning: the empty lightning badge pulses with a gold frame (the lantern gives it back)
    if (bossLvl && lvl.boss && lvl.boss.alive && !game.hasLightning) {
      g.globalAlpha = 0.45 + 0.45 * Math.sin(game.time * 7);
      g.fillStyle = "#ffd166";
      g.fillRect(9, 25, 20, 1); g.fillRect(9, 44, 20, 1); g.fillRect(9, 25, 1, 20); g.fillRect(28, 25, 1, 20);
      g.globalAlpha = 1;
    }

    // optional Run Timer (Options: Run Timer ON): small clock box under the power badges
    if (comfort.timer) {
      const tt = "Time " + fmtTime(game.runT);
      g.font = 'bold 10px "Courier New", monospace';
      g.textAlign = "left";
      g.textBaseline = "middle";
      const tw = Math.round(g.measureText(tt).width) + 10;
      g.fillStyle = "rgba(16,12,26,0.66)";
      g.fillRect(6, 52, tw, 16);
      g.fillStyle = "rgba(255,209,102,0.55)";
      g.fillRect(6, 52, tw, 1); g.fillRect(6, 67, tw, 1);
      g.fillStyle = "#ffe6a6";
      g.fillText(tt, 11, 60);
    }

    // toast
    if (game.toast) {
      g.font = 'bold 10px "Courier New", monospace';
      g.textAlign = "center";
      const tw = g.measureText(game.toast.text).width + 20;
      g.fillStyle = "rgba(16,12,26,0.82)";
      g.fillRect(VIEW_W / 2 - tw / 2, 34, tw, 18);
      g.fillStyle = "#ffd166";
      g.fillRect(VIEW_W / 2 - tw / 2, 34, tw, 1);
      g.fillRect(VIEW_W / 2 - tw / 2, 51, tw, 1);
      g.fillStyle = "#eafff9";
      g.fillText(game.toast.text, VIEW_W / 2, 44);
    }

    // control hint (keyboard and gamepad wording; on touch screens the buttons are on screen instead)
    if (game.hintT > 0 && !touchMode) {
      g.globalAlpha = Math.min(1, game.hintT);
      g.fillStyle = "rgba(16,12,26,0.72)";
      g.fillRect(0, VIEW_H - 22, VIEW_W, 22);
      g.font = 'bold 10px "Courier New", monospace';
      g.textAlign = "center";
      g.fillStyle = "#cfe9e3";
      g.fillText("A/D: move   Space: jump x2   S/↓: duck (hold = drop)   Shift: dash   F: lightning   Esc: pause", VIEW_W / 2, VIEW_H - 10);
      g.globalAlpha = 1;
    }
  }

  // top-right HUD buttons: sound on/off, fullscreen, and pause on touch screens
  function drawHudButtons(g) {
    const frame = (r, active) => {
      g.fillStyle = active ? "rgba(255,209,102,0.28)" : "rgba(20,16,30,0.55)";
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = active ? "#ffd166" : "rgba(255,255,255,0.22)";
      g.fillRect(r.x, r.y, r.w, 1); g.fillRect(r.x, r.y + r.h - 1, r.w, 1);
      g.fillRect(r.x, r.y, 1, r.h); g.fillRect(r.x + r.w - 1, r.y, 1, r.h);
    };
    // speaker: waves when sound is on, a red X when muted
    {
      const r = HUD_BTN.mute;
      frame(r, false);
      const cx = r.x + 5, cy = r.y + 12;
      g.fillStyle = audio.muted ? "#8c7fa6" : "#eafff9";
      g.fillRect(cx, cy - 2, 3, 5);
      g.fillRect(cx + 3, cy - 4, 2, 9);
      g.fillRect(cx + 5, cy - 2, 2, 5);
      if (audio.muted) {
        g.fillStyle = "#ff8f8f";
        const xx = cx + 9, yy = cy - 5;
        g.fillRect(xx, yy, 2, 2); g.fillRect(xx + 2, yy + 2, 2, 2); g.fillRect(xx + 4, yy + 4, 2, 2);
        g.fillRect(xx + 4, yy, 2, 2); g.fillRect(xx + 2, yy + 2, 2, 2); g.fillRect(xx, yy + 4, 2, 2);
      } else {
        g.fillStyle = "#5fdfc3";
        g.fillRect(cx + 9, cy - 2, 2, 5);
        g.fillRect(cx + 11, cy - 4, 2, 9);
      }
    }
    // fullscreen: four corner brackets, pointing out to enter and in to leave
    if (fullscreenAvailable()) {
      const r = HUD_BTN.full, on = fullscreenOn();
      frame(r, on);
      g.fillStyle = "#eafff9";
      const x0 = r.x + 5, y0 = r.y + 5, x1 = r.x + r.w - 7, y1 = r.y + r.h - 7; // 12 x 12 corner box
      if (!on) {
        g.fillRect(x0, y0, 4, 1); g.fillRect(x0, y0, 1, 4);
        g.fillRect(x1 - 3, y0, 4, 1); g.fillRect(x1, y0, 1, 4);
        g.fillRect(x0, y1, 4, 1); g.fillRect(x0, y1 - 3, 1, 4);
        g.fillRect(x1 - 3, y1, 4, 1); g.fillRect(x1, y1 - 3, 1, 4);
      } else {
        g.fillRect(x0 + 1, y0 + 1, 4, 1); g.fillRect(x0 + 1, y0 + 1, 1, 4);
        g.fillRect(x1 - 4, y0 + 1, 4, 1); g.fillRect(x1 - 1, y0 + 1, 1, 4);
        g.fillRect(x0 + 1, y1 - 1, 4, 1); g.fillRect(x0 + 1, y1 - 4, 1, 4);
        g.fillRect(x1 - 4, y1 - 1, 4, 1); g.fillRect(x1 - 1, y1 - 4, 1, 4);
      }
    }
    // pause (touch screens only; keyboards and gamepads pause on their own)
    if (touchMode) {
      const r = HUD_BTN.pause;
      frame(r, false);
      g.fillStyle = "#eafff9";
      g.fillRect(r.x + 8, r.y + 6, 3, 12);
      g.fillRect(r.x + 14, r.y + 6, 3, 12);
    }
  }

  // on-screen buttons for touch screens: move / duck on the left, jump / dash / bolt on the right
  function drawTouchControls(g) {
    const box = (r, active) => {
      g.fillStyle = active ? "rgba(255,209,102,0.5)" : "rgba(20,16,30,0.42)";
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = active ? "#fff3c4" : "rgba(234,255,249,0.42)";
      g.fillRect(r.x, r.y, r.w, 2); g.fillRect(r.x, r.y + r.h - 2, r.w, 2);
      g.fillRect(r.x, r.y, 2, r.h); g.fillRect(r.x + r.w - 2, r.y, 2, r.h);
    };
    const label = (r, text, active) => {
      g.fillStyle = active ? "#1a1426" : "rgba(234,255,249,0.92)";
      g.font = 'bold 10px "Courier New", monospace';
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 1);
    };
    const arrow = (r, dir, active) => {
      const cx = Math.round(r.x + r.w / 2), cy = Math.round(r.y + r.h / 2);
      g.fillStyle = active ? "#1a1426" : "rgba(234,255,249,0.92)";
      for (let i = 0; i < 7; i++) {
        if (dir === "left") g.fillRect(cx - 6 + i, cy - i, 2, 2 * i + 1);
        else if (dir === "right") g.fillRect(cx + 4 - i, cy - i, 2, 2 * i + 1);
        else g.fillRect(cx - i, cy - 5 + i, 2 * i + 1, 2);
      }
    };
    const L = TOUCH_BTN.left, R = TOUCH_BTN.right, D = TOUCH_BTN.down, J = TOUCH_BTN.jump;
    box(L, touch.left); arrow(L, "left", touch.left);
    box(R, touch.right); arrow(R, "right", touch.right);
    box(D, touch.down); arrow(D, "down", touch.down);
    box(J, touch.jump); label(J, "JUMP", touch.jump);
    if (game.hasDash) { box(TOUCH_BTN.dash, false); label(TOUCH_BTN.dash, "DASH", false); }
    if (game.hasLightning) { box(TOUCH_BTN.bolt, false); label(TOUCH_BTN.bolt, "BOLT", false); }
  }

  function drawOverlay(g) {
    if (game.fade > 0) {
      g.fillStyle = "rgba(8,6,16," + (game.fade * 0.9).toFixed(2) + ")";
      g.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    if (game.state === "faint") {
      g.fillStyle = "rgba(10,8,18,0.72)";
      g.fillRect(0, 0, VIEW_W, VIEW_H);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#ff9aa5";
      g.font = 'bold 22px "Courier New", monospace';
      g.fillText("Kanu fainted...", VIEW_W / 2, 100);
      g.fillStyle = "#eafff9";
      g.font = 'bold 11px "Courier New", monospace';
      g.fillText("Level " + (game.level + 1) + " - " + LEVELS[game.level].name, VIEW_W / 2, 130);
      drawButton(g, UI.faintAgain, "Try Again", game.faintSel === 0, 15);
      drawButton(g, UI.faintTitle, "Title", game.faintSel === 1, 13);
      g.font = 'bold 9px "Courier New", monospace';
      g.textAlign = "center";
      g.fillStyle = "rgba(207,233,227,0.75)";
      g.fillText("Try Again: full hearts, same level, new layout", VIEW_W / 2, 272);
      g.fillText("Up / Down: choose    Enter or Click: select", VIEW_W / 2, 300);
    }
  }

  // ------------------------------------------------------------------ intro drawing
  const INTRO_GROUND = 272;   // screen y of the ground in the run scene
  const INTRO_RUN = 182;      // Kanu's run speed (px per second) up to the cave
  const INTRO_CAVE = 780;     // world x where the cave wall and its mouth start (screen x 450 once the camera stops)
  const INTRO_HOLE_W = 72, INTRO_HOLE_H = 32; // dark cave mouth in the wall base
  const INTRO_SLIDE = 82;     // how far the slide carries Kanu into the dark
  function introKanu(t) {
    // world x, height above the ground, squash (1 = normal shape, < 1 = sliding in low)
    let x = 20 + INTRO_RUN * Math.min(t, INTRO.runEnd);
    let lift = 0;
    const hd = INTRO.jumpDur / 2;
    for (const j of INTRO.jumps) {
      const u = (t - j - hd) / hd;
      if (Math.abs(u) < 1) lift = Math.max(lift, INTRO.jumpH * (1 - u * u));
    }
    let sq = 1;
    if (t > INTRO.runEnd) {
      // slide: starts as fast as the run and slows to a stop deep inside the cave mouth
      const u = clamp((t - INTRO.runEnd) / (INTRO.slideEnd - INTRO.runEnd), 0, 1);
      x += INTRO_SLIDE * (1 - (1 - u) * (1 - u));
      sq = 1 - 0.55 * Math.min(1, u * 5);
    }
    return { x, lift, sq };
  }
  function introCam(t) {
    // camera follows Kanu, then holds: the cave mouth sits on the right of the screen for the slide
    return clamp(introKanu(t).x - 150, 0, INTRO_CAVE - 450);
  }
  function introBear(t) {
    // rival bear with a spear chasing just behind Kanu; when Kanu slides into the cave it pulls up
    // short at the wall and raises its spear
    const kx = 20 + INTRO_RUN * Math.min(t, INTRO.runEnd);
    const lag = 94 - Math.sin(t * 1.7) * 14;
    if (t <= INTRO.runEnd) return { x: kx - lag, up: false };
    const x0 = kx - (94 - Math.sin(INTRO.runEnd * 1.7) * 14);
    const u = clamp((t - INTRO.runEnd) / 0.45, 0, 1);
    return { x: x0 + (INTRO_CAVE - 34 - x0) * (1 - Math.pow(1 - u, 3)), up: true };
  }
  function drawIntroKanu(g, k, cam, t) {
    // side-view run / jump / fall frames
    let anim = "walk_side";
    const hd = INTRO.jumpDur / 2;
    for (const j of INTRO.jumps) {
      if (t >= j && t < j + hd) anim = "jump_side";
      else if (t >= j + hd && t < j + INTRO.jumpDur) anim = "fall_side";
    }
    if (t > INTRO.runEnd) anim = "walk_side";
    const a = ANIMS[anim];
    const sheet = sheets[a.sheet];
    if (!sheet) return;
    const f = Math.floor(t * a.fps) % FRAMES;
    const sx = Math.round(k.x - cam), sy = Math.round(INTRO_GROUND - k.lift);
    const h = Math.max(8, Math.round(64 * k.sq));
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(sheet, f * SPR, 0, SPR, SPR, sx - 32, sy - h + 2, SPR, h);
    g.restore();
  }
  // one oval eye (used for the eyes in the dark)
  function drawIntroEye(g, x, y, rx, ry) {
    for (let dy = -ry; dy <= ry; dy++) {
      const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / ry) * (dy / ry))));
      if (half > 0) g.fillRect(x - half, y + dy, half * 2, 1);
    }
  }
  function renderIntro(g) {
    const t = game.introT, W = VIEW_W, H = VIEW_H;
    const smooth = (v) => v * v * (3 - 2 * v);
    g.imageSmoothingEnabled = false;
    const k = introKanu(t);
    const cam = introCam(t);
    const gy = INTRO_GROUND;
    const dark = smooth(clamp((t - INTRO.darkStart) / (INTRO.darkEnd - INTRO.darkStart), 0, 1));

    if (dark < 1) {
      // cave backdrop
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#161129"); sky.addColorStop(0.6, "#30264a"); sky.addColorStop(1, "#443459");
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      // far rock pillars (slow parallax)
      g.fillStyle = "#261e3c";
      for (let i = 0; i < 9; i++) {
        const px = Math.round((((i * 130 - cam * 0.35) % (W + 160)) + W + 160) % (W + 160) - 80);
        const ph = 90 + ((i * 53) % 70);
        g.fillRect(px, gy - ph, 46, ph);
        g.fillRect(px + 8, gy - ph - 14, 30, 14);
        g.fillRect(px + 16, gy - ph - 24, 14, 10);
      }
      // nearer rock silhouettes
      g.fillStyle = "#1c1630";
      for (let i = 0; i < 7; i++) {
        const px = Math.round((((i * 170 - cam * 0.65) % (W + 200)) + W + 200) % (W + 200) - 100);
        const ph = 46 + ((i * 37) % 40);
        g.fillRect(px, gy - ph, 70, ph);
      }
      // ground
      g.fillStyle = "#3b2c4e"; g.fillRect(0, gy, W, H - gy);
      g.fillStyle = "#5b4d78"; g.fillRect(0, gy, W, 4);
      g.fillStyle = "#7a6a95"; g.fillRect(0, gy, W, 1);
      const off = Math.floor(cam) % 16;
      g.fillStyle = "rgba(20,14,32,0.5)";
      for (let x = -off; x < W; x += 16) g.fillRect(x, gy + 4, 1, H - gy - 4);
      g.fillRect(0, gy + 24, W, 1);

      // enemies on the path: Kanu jumps over each one
      const foes = [{ kind: "slime", x: 250 }, { kind: "fox", x: 420 }, { kind: "bunny", x: 560 }];
      for (let i = 0; i < foes.length; i++) {
        const f = foes[i];
        drawFoe(g, { kind: f.kind, fly: false, x: Math.round(f.x - cam), y: gy, dir: -1, t: t + i * 0.6, aimT: 0, alive: true });
      }

      // the rival bear chases right behind Kanu, spear in paw (raised once it pulls up at the wall)
      const br = introBear(t);
      if (br.x - cam > -40) {
        drawFoe(g, { kind: "bear", fly: false, x: Math.round(br.x - cam), y: gy, dir: 1, t: t * 1.25, aimT: br.up ? 1 : 0, alive: true });
      }

      // Kanu runs (drawn in front of the enemies)
      drawIntroKanu(g, k, cam, t);

      // cave wall with the dark mouth at its base
      const wx = Math.round(INTRO_CAVE - cam);
      if (wx < W + 120) {
        g.fillStyle = "#3a2f57";
        g.fillRect(wx, gy - 122, W - wx + 40, 122);
        g.fillRect(wx + 20, gy - 148, 96, 26);
        g.fillRect(wx + 48, gy - 166, 44, 18);
        g.fillStyle = "#52447a";
        g.fillRect(wx, gy - 122, 10, 122);
        g.fillStyle = "#2a2142";
        g.fillRect(wx + 6, gy - 114, 4, 110);
        g.fillStyle = "#5a4c82";
        g.fillRect(wx + 30, gy - 140, 22, 3);
        g.fillRect(wx + 60, gy - 100, 16, 3);
        g.fillRect(wx + 24, gy - 156, 18, 3);
        g.fillRect(wx + 52, gy - 164, 14, 2);
        // dark cave mouth: wide rounded arch, left edge at the wall, cut into the base
        for (let dy = 0; dy < INTRO_HOLE_H; dy++) {
          let half = INTRO_HOLE_W / 2;
          if (dy >= INTRO_HOLE_H - 15) {
            const u = (dy - (INTRO_HOLE_H - 15) + 1) / 15;
            half = Math.round((INTRO_HOLE_W / 2) * Math.sqrt(Math.max(0, 1 - u * u)));
          }
          if (half > 0) { g.fillStyle = "#07060d"; g.fillRect(wx + INTRO_HOLE_W / 2 - half, gy - 1 - dy, half * 2, 1); }
        }
      }
      // slide dust kicked up along the cave mouth
      if (t > INTRO.runEnd && t < INTRO.slideEnd + 0.35) {
        const u = clamp((t - INTRO.runEnd) / (INTRO.slideEnd + 0.35 - INTRO.runEnd), 0, 1);
        g.fillStyle = "rgba(180,165,205," + (0.6 * (1 - u)).toFixed(2) + ")";
        for (let i = 0; i < 7; i++) {
          const px = INTRO_CAVE + 6 - cam - u * (16 + i * 12);
          const py = gy - 3 - ((i * 7 + Math.floor(u * 20)) % 10);
          g.fillRect(Math.round(px), Math.round(py), 3, 3);
        }
      }
    }

    // cave darkness
    if (dark > 0) {
      g.fillStyle = "rgba(6,5,11," + dark.toFixed(3) + ")";
      g.fillRect(0, 0, W, H);
    }
    // only Kanu's eyes show in the dark
    const eyes = smooth(clamp((t - INTRO.eyesStart) / 0.5, 0, 1));
    if (eyes > 0) {
      g.save();
      g.globalAlpha = eyes;
      // faint head silhouette around the eyes
      blob(g, W / 2, 180, 54, 46, "#120e20");
      blob(g, W / 2 - 38, 142, 15, 15, "#120e20");
      blob(g, W / 2 + 38, 142, 15, 15, "#120e20");
      // soft teal glow
      const eg = g.createRadialGradient(W / 2, 176, 4, W / 2, 176, 90);
      eg.addColorStop(0, "rgba(162,244,226,0.30)");
      eg.addColorStop(1, "rgba(162,244,226,0)");
      g.fillStyle = eg;
      g.fillRect(W / 2 - 90, 176 - 90, 180, 180);
      // blink twice, and look a little left and right
      let open = 1;
      for (const b of [6.5, 7.75]) { const d = Math.abs(t - b); if (d < 0.09) open = Math.min(open, d / 0.09); }
      const look = Math.round(Math.sin(Math.max(0, t - INTRO.eyesStart - 0.2) * 2.2) * 2.5);
      const ry = Math.max(1, Math.round(9 * open));
      for (const s of [-1, 1]) {
        const ex = Math.round(W / 2 + s * 21), ey = 174;
        g.fillStyle = "#5fdfc3";
        drawIntroEye(g, ex, ey, 10, ry);
        g.fillStyle = "#f4fffb";
        drawIntroEye(g, ex, ey, 8, Math.max(1, ry - 2));
        if (open > 0.35) {
          g.fillStyle = "#141020";
          drawIntroEye(g, ex + look, ey, 4, Math.max(2, Math.round(ry * 0.62)));
        }
        if (open > 0.6) {
          g.fillStyle = "#ffffff";
          g.fillRect(ex + look - 3, ey - 4, 2, 2);
        }
      }
      g.restore();
    }
    // "Will you help me power up so I can go home?" fades in
    const ta = smooth(clamp((t - INTRO.textStart) / (INTRO.textEnd - INTRO.textStart), 0, 1));
    if (ta > 0) {
      g.save();
      g.globalAlpha = ta;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = "rgba(95,223,195,0.8)";
      g.shadowBlur = 8;
      g.fillStyle = "#ffe6a6";
      g.font = 'bold 15px "Courier New", monospace';
      g.fillText(INTRO_TEXT, W / 2, 244);
      g.restore();
    }
    // fade to black; the game then fades into level 1
    const black = smooth(clamp((t - INTRO.blackStart) / (INTRO.blackEnd - INTRO.blackStart), 0, 1));
    if (black > 0) {
      g.fillStyle = "rgba(0,0,0," + black.toFixed(3) + ")";
      g.fillRect(0, 0, W, H);
    }
  }

  // ------------------------------------------------------------------ finale drawing
  // offscreen canvas for the closeup so the teal glow only tints Kanu's own pixels
  let finCanvas = null, finG = null;
  let bigKanuImg = null, finBig = null, finBigG = null;
  function drawFinaleBear(g, t, s, bx, by, glow, alpha, rot) {
    const sheet = sheets.idle;
    if (!sheet) return;
    if (!finCanvas) {
      finCanvas = document.createElement("canvas");
      finCanvas.width = SPR; finCanvas.height = SPR;
      finG = finCanvas.getContext("2d");
    }
    const f = Math.floor(t * 8) % FRAMES;
    finG.clearRect(0, 0, SPR, SPR);
    finG.imageSmoothingEnabled = false;
    finG.globalCompositeOperation = "source-over";
    finG.drawImage(sheet, f * SPR, 0, SPR, SPR, 0, 0, SPR, SPR);
    if (glow > 0) {
      // tint the bear teal, pulsing brighter as the glow builds
      finG.globalCompositeOperation = "source-atop";
      finG.fillStyle = "rgba(95,223,195," + clamp(glow * (0.58 + 0.12 * Math.sin(t * 18)), 0, 1).toFixed(3) + ")";
      finG.fillRect(0, 0, SPR, SPR);
      finG.fillStyle = "rgba(234,255,249," + clamp(glow * 0.35 * (0.5 + 0.5 * Math.sin(t * 9)), 0, 1).toFixed(3) + ")";
      finG.fillRect(0, 0, SPR, SPR);
    }
    g.save();
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = false;
    g.translate(bx, by);
    if (rot) g.rotate(rot);
    g.drawImage(finCanvas, 0, 0, SPR, SPR, -32 * s, -62 * s, SPR * s, SPR * s);
    g.restore();
  }

  // the big powered-up Kanu picture (kanu_big_pixel.png), tinted teal by the glow like the chibi sprite
  function drawFinaleBig(g, t, bx, by, s, glow, alpha, rot) {
    const img = bigKanuImg;
    if (!img || alpha <= 0.001) return;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!finBig || finBig.width !== iw || finBig.height !== ih) {
      finBig = document.createElement("canvas");
      finBig.width = iw; finBig.height = ih;
      finBigG = finBig.getContext("2d");
    }
    finBigG.clearRect(0, 0, iw, ih);
    finBigG.globalCompositeOperation = "source-over";
    finBigG.imageSmoothingEnabled = false;
    finBigG.drawImage(img, 0, 0);
    if (glow > 0) {
      finBigG.globalCompositeOperation = "source-atop";
      finBigG.fillStyle = "rgba(95,223,195," + clamp(glow * (0.5 + 0.1 * Math.sin(t * 18)), 0, 0.85).toFixed(3) + ")";
      finBigG.fillRect(0, 0, iw, ih);
      finBigG.fillStyle = "rgba(234,255,249," + clamp(glow * 0.28 * (0.5 + 0.5 * Math.sin(t * 9)), 0, 1).toFixed(3) + ")";
      finBigG.fillRect(0, 0, iw, ih);
    }
    g.save();
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = false;
    g.translate(bx, by);
    if (rot) g.rotate(rot);
    const w = iw * s, h = ih * s;
    g.drawImage(finBig, 0, 0, iw, ih, -w / 2, -h + 2 * s, w, h); // feet on the same spot as the chibi sprite
    g.restore();
  }

  // teal ball of electricity with crackling arcs around it
  function drawTealOrb(g, x, y, r, t) {
    const R = r * 2.5;
    const rg = g.createRadialGradient(x, y, 1, x, y, R);
    rg.addColorStop(0, "rgba(234,255,249,0.95)");
    rg.addColorStop(0.35, "rgba(95,223,195,0.8)");
    rg.addColorStop(0.7, "rgba(95,223,195,0.28)");
    rg.addColorStop(1, "rgba(95,223,195,0)");
    g.fillStyle = rg;
    g.fillRect(x - R, y - R, R * 2, R * 2);
    // crackling arcs
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.sin(t * 30 + i) * 0.3;
      const len = r * (1.5 + 0.7 * (0.5 + 0.5 * Math.sin(t * 43 + i * 7.3)));
      g.strokeStyle = i % 2 ? "#eafff9" : "#5fdfc3";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7);
      for (let k = 1; k <= 4; k++) {
        const kk = k / 4;
        const aa = a + Math.sin(t * 21 + i * 3 + k) * 0.35 * kk;
        g.lineTo(x + Math.cos(aa) * (r * 0.7 + (len - r * 0.7) * kk), y + Math.sin(aa) * (r * 0.7 + (len - r * 0.7) * kk));
      }
      g.stroke();
    }
    // bright core and ring
    g.fillStyle = "#eafff9";
    g.beginPath(); g.arc(x, y, r * 0.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  }

  function renderFinale(g) {
    const t = game.finaleT;
    const W = VIEW_W, H = VIEW_H;
    const easeOut = (v) => 1 - Math.pow(1 - v, 3);
    const easeIn = (v) => v * v;
    const smooth = (v) => v * v * (3 - 2 * v);
    g.imageSmoothingEnabled = false;
    // the level view sinks into a dark spotlight
    const cx = Math.round(game.cam.x), cy = Math.round(game.cam.y);
    if (game.bg[game.level]) g.drawImage(game.bg[game.level], cx, cy, W, H, 0, 0, W, H);
    const dim = clamp(t / 0.6, 0, 1) * 0.82;
    g.fillStyle = "rgba(10,8,20," + dim.toFixed(3) + ")";
    g.fillRect(0, 0, W, H);

    // closeup: the bear on screen slides to the centre and grows to 4x (eases in and out)
    const k = smooth(clamp(t / FIN.zoomEnd, 0, 1));
    const wx = clamp(p.x - cx, 40, W - 40), wy = clamp(p.y - cy, 70, H - 12);
    const bx = wx + (W / 2 - wx) * k;
    const by = wy + (H / 2 + 118 - wy) * k;
    const s = 1 + 3 * k;

    const glow = clamp((t - FIN.glowStart) / (FIN.glowEnd - FIN.glowStart), 0, 1);
    const orbK = clamp((t - FIN.orbStart) / (FIN.orbEnd - FIN.orbStart), 0, 1);

    if (t < FIN.orbEnd) {
      // teal glow and rising sparks behind the bear
      if (glow > 0) {
        const rr = 120 + 30 * Math.sin(t * 5);
        const rg = g.createRadialGradient(bx, by - 120, 6, bx, by - 120, rr);
        rg.addColorStop(0, "rgba(95,223,195," + (glow * 0.45).toFixed(3) + ")");
        rg.addColorStop(0.6, "rgba(95,223,195," + (glow * 0.2).toFixed(3) + ")");
        rg.addColorStop(1, "rgba(95,223,195,0)");
        g.fillStyle = rg;
        g.fillRect(bx - rr, by - 120 - rr, rr * 2, rr * 2);
        for (let i = 0; i < 16; i++) {
          const ph = (t * 1.3 + i * 0.37) % 1;
          const sx = bx + Math.sin(i * 2.3 + t * 3) * (60 + i * 3);
          const sy = by - 10 - ph * 220;
          g.globalAlpha = clamp(glow * (1 - ph) * 0.9, 0, 1);
          g.fillStyle = i % 3 ? "#5fdfc3" : "#eafff9";
          g.fillRect(Math.round(sx), Math.round(sy), 3, 3);
        }
        g.globalAlpha = 1;
      }
      // the bear: chibi Kanu waves goodbye (soft sway and little hops), then fades as the orb takes over.
      // In the morph window the chibi form flashes bright teal and fades while the big Kanu grows in
      // behind the flash, so the big form takes over for the wave, the glow and the orb.
      let rot = 0, hop = 0;
      if (t >= FIN.waveStart && t < FIN.waveEnd) {
        const wt = t - FIN.waveStart;
        rot = Math.sin(wt * 7) * 0.16;
        hop = -Math.abs(Math.sin(wt * 5)) * 10;
      }
      const morphK = clamp((t - FIN.morphStart) / (FIN.morphEnd - FIN.morphStart), 0, 1);
      const morph = smooth(morphK);
      const fade = 1 - orbK;
      if (morphK < 1) {
        drawFinaleBear(g, t, s * (1 + 0.22 * morph), bx, by + hop, Math.max(glow, morph), (1 - morph) * fade, rot + morph * 0.35);
      }
      if (morphK > 0 && bigKanuImg) {
        const bigS = 1.08 * (0.52 + 0.48 * easeOut(morphK)) * (1 - 0.35 * orbK);
        drawFinaleBig(g, t, bx, by + hop, bigS, Math.max(glow, 1 - morph * 0.6), morph * fade, rot * 0.6);
      }
      // morph flash: a teal burst, a shock ring and flying sparks as the chibi form becomes the big form
      if (morphK > 0 && morphK < 1) {
        const fa = Math.sin(morphK * Math.PI);
        g.save();
        g.globalCompositeOperation = "lighter";
        const R = 50 + morphK * 150, gy = by - 100;
        const rg2 = g.createRadialGradient(bx, gy, 4, bx, gy, R);
        rg2.addColorStop(0, "rgba(234,255,249," + (0.6 * fa).toFixed(3) + ")");
        rg2.addColorStop(0.5, "rgba(95,223,195," + (0.3 * fa).toFixed(3) + ")");
        rg2.addColorStop(1, "rgba(95,223,195,0)");
        g.fillStyle = rg2;
        g.fillRect(bx - R, gy - R, R * 2, R * 2);
        g.strokeStyle = "rgba(234,255,249," + (0.9 * fa).toFixed(3) + ")";
        g.lineWidth = 3;
        g.beginPath();
        g.ellipse(bx, gy, 26 + morphK * 150, 60 + morphK * 170, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2 + 0.3, dd = 30 + morphK * 130;
          g.globalAlpha = clamp(fa * 0.95, 0, 1);
          g.fillStyle = i % 3 ? "#5fdfc3" : "#eafff9";
          g.fillRect(Math.round(bx + Math.cos(a) * dd), Math.round(by - 100 + Math.sin(a) * dd * 1.25), 3, 3);
        }
        g.globalAlpha = 1;
      }
    }

    // teal ball of electricity: grows where the bear was, then shoots up off the top of the screen
    if (t >= FIN.orbStart + 0.15) {
      const rising = t >= FIN.upStart;
      let ox = W / 2, oy = H / 2 + 18;
      if (rising) {
        const uk = clamp((t - FIN.upStart) / (FIN.upEnd - FIN.upStart), 0, 1);
        oy = (H / 2 + 18) - easeIn(uk) * (H / 2 + 18 + 110);
        ox = W / 2 + Math.sin(t * 26) * 5;
      }
      if (t < FIN.upStart || oy > -90) {
        // trail streaks behind the rising ball
        if (rising) {
          for (let i = 0; i < 10; i++) {
            g.globalAlpha = clamp(0.55 - i * 0.05, 0, 1);
            g.fillStyle = i % 2 ? "#5fdfc3" : "#eafff9";
            g.fillRect(Math.round(ox + Math.sin(t * 30 + i) * 7) - 2, Math.round(oy + i * 16 + 12), 4, 12);
          }
          g.globalAlpha = 1;
        }
        const grow = clamp((t - (FIN.orbStart + 0.15)) / (FIN.orbEnd - FIN.orbStart - 0.15), 0, 1);
        drawTealOrb(g, ox, oy, 26 * easeOut(grow) + Math.sin(t * 22) * 2, t);
      }
    }

    // fade to black
    const black = clamp((t - FIN.fadeStart) / (FIN.fadeEnd - FIN.fadeStart), 0, 1);
    if (black > 0) {
      g.fillStyle = "rgba(0,0,0," + smooth(black).toFixed(3) + ")";
      g.fillRect(0, 0, W, H);
    }
    // "Thank you for helping Kanu get home" fades into view, fades out, then the results board fades in
    const tk = clamp((t - FIN.boardStart) / 0.22, 0, 1);
    const bk = clamp((t - FIN.boardStart - 0.16) / 0.4, 0, 1);
    const ta = clamp((t - FIN.textStart) / (FIN.textEnd - FIN.textStart), 0, 1);
    if (ta > 0 && tk < 1) {
      g.save();
      g.globalAlpha = smooth(ta) * (1 - smooth(tk));
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = "rgba(95,223,195,0.9)";
      g.shadowBlur = 12;
      g.fillStyle = "#ffe6a6";
      g.font = 'bold 22px "Courier New", monospace';
      g.fillText(FIN_TEXT, W / 2, H / 2);
      g.restore();
    }
    // results board: total time, gems, faints, best time and a share line
    if (bk > 0) drawFinaleBoard(g, smooth(bk));
  }

  // results board after the ending cutscene: the run's total time, rainbow gems, faints, the best time on
  // this device (with a NEW BEST! tag when this run set it) and a share line with the run time in it
  function drawFinaleBoard(g, a) {
    const W = VIEW_W, cx = W / 2;
    const pn = { x: 150, y: 44, w: 340, h: 264 };
    g.save();
    g.globalAlpha = a;
    g.fillStyle = "rgba(6,5,12,0.62)";
    g.fillRect(0, 0, W, VIEW_H);
    g.fillStyle = "#1c1630";
    g.fillRect(pn.x, pn.y, pn.w, pn.h);
    g.fillStyle = "#ffd166";
    g.fillRect(pn.x, pn.y, pn.w, 2); g.fillRect(pn.x, pn.y + pn.h - 2, pn.w, 2);
    g.fillRect(pn.x, pn.y, 2, pn.h); g.fillRect(pn.x + pn.w - 2, pn.y, 2, pn.h);
    g.fillStyle = "#a2f4e2";
    g.fillRect(pn.x + 2, pn.y + 2, pn.w - 4, 1);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#ffe6a6";
    g.font = 'bold 13px "Courier New", monospace';
    g.fillText(FIN_TEXT, cx, pn.y + 24);
    g.fillStyle = "#3c3357";
    g.fillRect(pn.x + 24, pn.y + 38, pn.w - 48, 1);
    // stat rows: label on the left, value on the right
    const rows = [
      ["Total time", fmtTime(game.runT), 16, "#ffd166"],
      ["Rainbow gems", game.gems + " / " + LEVELS.length, 11, "#eafff9"],
      ["Faints", String(game.faints), 11, "#eafff9"],
      ["Best time", game.finaleBest === null || game.finaleBest === undefined ? "--:--" : fmtTime(game.finaleBest), 11, "#eafff9"],
    ];
    let y = pn.y + 56;
    for (let i = 0; i < rows.length; i++) {
      g.font = 'bold 11px "Courier New", monospace';
      g.textAlign = "left";
      g.fillStyle = "#cfe9e3";
      g.fillText(rows[i][0], pn.x + 38, y);
      g.textAlign = "right";
      g.font = 'bold ' + rows[i][2] + 'px "Courier New", monospace';
      g.fillStyle = rows[i][3];
      g.fillText(rows[i][1], pn.x + pn.w - 38, y);
      if (i === 3 && game.finaleNewBest) {
        // gold tag beside the label when this run set a new best time
        const bw = 64, bx = pn.x + 38 + 66, by = y - 8;
        g.fillStyle = "#ffd166";
        g.fillRect(bx, by, bw, 15);
        g.font = 'bold 9px "Courier New", monospace';
        g.textAlign = "center";
        g.fillStyle = "#1a1426";
        g.fillText("NEW BEST!", bx + bw / 2, y);
      }
      y += i === 0 ? 24 : 21;
    }
    g.fillStyle = "#3c3357";
    g.fillRect(pn.x + 24, pn.y + 134, pn.w - 48, 1);
    // share line + Share button (a practice run from the Levels screen shows a note instead)
    g.textAlign = "center";
    g.fillStyle = "#5fdfc3";
    g.font = 'bold 9px "Courier New", monospace';
    g.fillText(game.practice ? "PRACTICE RUN" : "SHARE THIS", cx, pn.y + 147);
    const box = { x: 160, y: pn.y + 156, w: 320, h: 24 };
    g.fillStyle = "#120e20";
    g.fillRect(box.x, box.y, box.w, box.h);
    g.fillStyle = "#5fdfc3";
    g.fillRect(box.x, box.y, box.w, 1); g.fillRect(box.x, box.y + box.h - 1, box.w, 1);
    g.fillRect(box.x, box.y, 1, box.h); g.fillRect(box.x + box.w - 1, box.y, 1, box.h);
    g.fillStyle = "#eafff9";
    g.font = 'bold 11px "Courier New", monospace';
    g.fillText(game.practice ? "Best time is kept for full runs from Level 1." : "I got Kanu home in " + fmtTime(game.runT) + ". Can you beat it?", cx, box.y + 12);
    if (game.practice) {
      g.fillStyle = "rgba(207,233,227,0.75)";
      g.font = 'bold 9px "Courier New", monospace';
      g.fillText("Press Enter or click to return to the title screen", cx, pn.y + pn.h - 20);
    } else {
      drawButton(g, UI.finaleShare, "Share", false, 13);
      if (share.t > 0) {
        g.fillStyle = "#5fdfc3";
        g.font = 'bold 10px "Courier New", monospace';
        g.textAlign = "center";
        g.fillText(share.msg, cx, pn.y + 226);
      }
      g.fillStyle = "rgba(207,233,227,0.75)";
      g.font = 'bold 9px "Courier New", monospace';
      g.fillText("Enter: title screen    Click: Share or anywhere else", cx, pn.y + pn.h - 20);
    }
    g.restore();
  }

  // ------------------------------------------------------------------ render
  function render() {
    const g = ctx;
    g.imageSmoothingEnabled = false;
    if (game.state === "finale") { renderFinale(g); return; }
    if (game.state === "intro") { renderIntro(g); return; }
    if (game.state === "title" || game.state === "levels" || (game.state === "options" && game.optionsFrom !== "pause")) { renderTitle(g); return; }
    // (touch controls and the small HUD buttons are drawn later, after the HUD)
    const cx = Math.round(game.cam.x), cy = Math.round(game.cam.y);
    const t = game.time;
    // screen shake on a hit: short and sharp, dies down in a few frames; world only, HUD stays still
    const sh = comfort.shake && game.shake > 0 ? game.shake / 12 : 0; // Screen Shake can be turned off in Options
    const shx = sh > 0 ? Math.round(Math.sin(t * 83) * 3.2 * sh) : 0;
    const shy = sh > 0 ? Math.round(Math.cos(t * 71) * 2.6 * sh) : 0;
    g.save();
    g.translate(shx, shy);
    g.drawImage(game.bg[game.level], cx - 8, cy - 8, VIEW_W + 16, VIEW_H + 16, -8, -8, VIEW_W + 16, VIEW_H + 16);
    g.save();
    g.translate(-cx, -cy);
    if (lvl.gem.active && !lvl.gem.used) drawExitGem(g, lvl.gem, t);
    for (const l of lvl.lanterns) if (!l.taken) drawLantern(g, l, t);
    for (const tk of lvl.tokens) if (!tk.taken) drawToken(g, tk, t);
    for (const pk of lvl.pickups) {
      if (!game.dashTaken) drawPickup(g, pk, t);
    }
    for (const h of lvl.hearts) drawHeartPickup(g, h, t);
    {
      const spPal = THEMES[LEVELS[game.level].theme].spike;
      for (const sp of lvl.spikes) drawSpikeAt(g, sp.x - 8, sp.y, spPal, spikeExt(sp, t));
    }
    for (const rk of lvl.rocks) drawRock(g, rk, t);
    // off-screen rock warning: a blinking "!" with a down arrow at the top of the view, above the rock's column
    for (const rk of lvl.rocks) {
      if (rk.state !== "shake" && rk.state !== "fall") continue;
      if (rk.y > cy + 30) continue; // the rock itself is in view
      if (rk.state === "shake" && Math.floor(t * 16) % 2 !== 0) continue;
      const wx = Math.round(clamp(rk.x, cx + 8, cx + VIEW_W - 8));
      const wy = cy + 56; // below the HUD row and the toast strip
      g.fillStyle = "#ffd166";
      g.fillRect(wx - 1, wy, 3, 6);
      g.fillRect(wx - 1, wy + 8, 3, 3);
      g.fillRect(wx - 3, wy + 14, 7, 2);
      g.fillRect(wx - 2, wy + 16, 5, 2);
      g.fillRect(wx - 1, wy + 18, 3, 2);
      g.fillRect(wx, wy + 20, 1, 2);
    }
    for (const f of lvl.foes) if (f.alive) drawFoe(g, f);
    if (lvl.boss) drawDiveWarn(g, lvl.boss, t);
    if (lvl.boss && lvl.boss.vis) drawBoss(g, lvl.boss);
    for (const s of bossShots) drawBossShot(g, s, t);
    for (const b of bolts) drawBolt(g, b, t);
    for (const s of spears) drawSpear(g, s);
    drawPlayer(g);

    for (const q of particles) {
      g.globalAlpha = Math.max(0, Math.min(1, q.life / 14));
      g.fillStyle = q.col;
      g.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size);
    }
    g.globalAlpha = 1;
    g.restore();
    g.restore();

    drawHUD(g);
    if (game.state === "play") {
      drawHudButtons(g);
      if (touchMode) drawTouchControls(g);
    }
    drawOverlay(g);
    if (game.state === "pause") drawPause(g);
    else if (game.state === "options") drawOptions(g);
  }

  // ------------------------------------------------------------------ boot
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load " + src));
      img.src = src;
    });
  }

  async function boot() {
    try {
      await Promise.all(Object.entries(SHEET_FILES).map(async ([k, file]) => {
        sheets[k] = await loadImage(file);
      }));
    } catch (e) {
      errBox.style.display = "flex";
      errBox.textContent = "A sprite sheet failed to load. Serve this folder with the kanu_*.png files next to index.html. (" + e.message + ")";
      return;
    }
    // the big Kanu picture for the ending cutscene; the game still starts if it is missing
    try { bigKanuImg = await loadImage("kanu_big_pixel.png"); } catch (e) { bigKanuImg = null; }
    savedRun = readSave(); // a saved run puts "Continue" on the start screen
    clearedLevels = readCleared(); // levels cleared in normal runs: the Levels screen replays them
    game.state = "title"; // the start screen comes first; Start begins a new run at level 1 (enterLevel must not save it)
    enterLevel(0);
    game.fade = 0;
    menu.sel = 0;
    p.anim = "idle";
    p.animT = 0;

    let last = performance.now(), acc = 0;
    function frame(now) {
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.1) dt = 0.1;
      acc += dt;
      let guard = 0;
      while (acc >= STEP && guard++ < 8) { update(); acc -= STEP; }
      render();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // small debug handle (read state / jump between levels from the console)
  window.__kanu = {
    game, p, lvl, enterLevel, buildLevelRows, buildBossRows, makeBoss, BOSS_DEF, LEVELS, THEMES, LAYOUTS,
    get bossShots() { return bossShots; },
    menu, audio, UI, SFX, sfx, unlockAudio, setMusicVol, setSfxVol, setSlider, startNewGame, startMusic,
    continueGame, clearSave, writeSave, readSave, get savedRun() { return savedRun; },
    setMuted, toggleMute, toggleFullscreen, fullscreenAvailable, autoPause, touchPress, touchRelease, touchHit, touchClear,
    HUD_BTN, TOUCH_BTN, touch, get touchMode() { return touchMode; }, set touchMode(v) { touchMode = !!v; },
    pauseGame, resumeGame, restartLevelFromPause, setMusicPaused, startIntro, startFinale, startOutroScore, setMusicTheme,
    comfort, setShake, setEasy, faint, retryLevel, updateFaint,
    FIN, fmtTime, readBestTime, writeBestTime, drawFinaleBoard, returnToTitle,
    share, shareGame, copyText, SHARE_URL, GAME_TITLE, titleLayout, titlePick, openLevels, leaveLevels,
    startLevelFromMenu, levelTile, markCleared, isCleared, readCleared, setTimer,
    get clearedLevels() { return clearedLevels; },
    playMusicStep, musicStepDur, MUSIC_VARIANTS,
    get bolts() { return bolts; },
    get spears() { return spears; },
    step(n) { for (let i = 0; i < n; i++) update(); render(); },
  };

  boot();
})();
