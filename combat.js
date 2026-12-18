// ============================================================================
// Combats (étape 4) du lecteur RPG Maker 95. Chargé par lecteur.html après rpg95.js ; utilise l'état G et les
// fonctions du lecteur (fenêtres, messages, transitions, effets d'écran).
// Entrée : 0x434332 (commande 4 et rencontres aléatoires) ; un tour : 0x42CBBB. Formules et messages lus dans l'exe,
// décrits dans FORMAT.md (section « Combats »). ⬜ = pas encore repris, ❓ = hypothèse.
// ============================================================================
const rnd = n => n > 0 ? Math.floor(Math.random() * n) : 0;            // rand() % n (0x44FA70)
const jitter = (v, d) => v + rnd(2 * d + 1) - d;                        // v ± d au hasard
const sleepMs = ms => new Promise(r => setTimeout(r, ms));

// Durée d'un message (0x42B2F1) : secondes × délai des messages du projet (en dixièmes), au moins un dixième
function msgTenths(sec) { const n = Math.trunc(G.rpg.msgWait * sec); return sec > 0 && n === 0 ? 1 : n; }
// Message de combat : fenêtre du haut (y = 32), laissée affichée jusqu'au message suivant
async function bmsg(text, sec = 0.5) {
  G.msg = { x: MSG.x, y: MSG.yTop, w: MSG.w, h: MSG.h, text };
  await waitTenths(msgTenths(sec));
}

// ---------- Données ----------
// Monstre en combat (0x422B13) : copie de sa fiche de CHARA.DAT (PV, PM, vitesse, défense, attaque, EXP, or,
// objet laissé, efficacité des magies, actions) ; états et compteur de sommeil remis à 0
function newMonster(id, x, y) {
  const m = G.monsters[id];
  if (!m) return null;
  const v = new DataView(m.raw.buffer, m.raw.byteOffset, 0xb8), h = o => v.getInt16(o, true);
  return { isMon: true, mon: id, name: m.name, x, y, pic: monsterPic(id),
    hp: m.hp, maxHp: m.hp, mp: m.mp, maxMp: m.mp, speed: m.speed, dfn: m.dfn, atk: m.atk, luck: h(0x16),
    exp: m.exp, gold: m.gold, drop: m.w26 & 0xffff, res: m.res, acts: m.acts, state: 0, sleep: 0,
    dy: 0, blink: 0, alpha: 1 };
}
// Image d'un monstre (MONSTPIC.DAT) : pixels 8 bits de bas en haut et leur palette ; couleur transparente = le
// pixel en haut à gauche (0x417641)
function monsterPic(id) {
  if (!G.monPicCache) G.monPicCache = new Map();
  if (G.monPicCache.has(id)) return G.monPicCache.get(id);
  let c = null;
  const p = G.monPics && G.monPics[id];
  if (p && p.w && p.h) {
    const u8 = new Uint8Array(G.monPicBuf), pal = u8.subarray(p.pal, p.pal + 1024);
    c = newCanvas(p.w, p.h);
    const g = c.getContext('2d'), im = g.createImageData(p.w, p.h);
    const key = u8[p.pix + (p.h - 1) * p.w];
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const k = u8[p.pix + (p.h - 1 - y) * p.w + x], o = (y * p.w + x) * 4;
      im.data[o] = pal[k * 4 + 2]; im.data[o + 1] = pal[k * 4 + 1]; im.data[o + 2] = pal[k * 4]; im.data[o + 3] = k === key ? 0 : 255;
    }
    g.putImageData(im, 0, 0);
  }
  G.monPicCache.set(id, c);
  return c;
}

// ---------- Dessin ----------
// Décor (bg%02d.bmp) et monstres. Comme les images plein écran, ils gardent leurs couleurs sur un Windows en couleurs
// réelles ❓ ; les effets de palette (éclairs, poison) les teintent directement.
function drawBattle() {
  const b = G.battle;
  if (b.bg) ctx.drawImage(b.bg, 0, 0);
  for (const m of b.mons) {
    if (m.gone || !m.pic || (m.blink & 1)) continue;
    ctx.globalAlpha = m.alpha;
    ctx.drawImage(m.pic, m.x, m.y + m.dy);
    ctx.globalAlpha = 1;
  }
  if (b.anim) for (const l of b.anim) ctx.drawImage(l.img, l.sx, 0, 128, 128, l.x, l.y, 128, 128);
  // Teinte de palette (effets d'écran des sorts sur l'équipe, commande 29) : le décor et les monstres sont des images
  // copiées telles quelles (0x41703B) ; sur un écran en couleurs réelles (Windows 11, vidéo du jeu original), les effets
  // de palette ne les touchent pas, alors qu'en 256 couleurs (Windows 95) ils les teintent. Option « Couleurs 256 ».
  if ($('pal256').checked) tintDirect();
}
function tintDirect() {
  const mix = G.palMix, cur = mix ? mix.to : G.pal;
  if (!mix && palSame(cur, PAL_ID)) return;
  const im = ctx.getImageData(0, 0, SCREEN_W, SCREEN_H), d = im.data, cache = new Map();   // lu dans buf, écrit dans fin (voir lecteur.html)
  for (let i = 0; i < d.length; i += 4) {
    const key = d[i] | (d[i + 1] << 8) | (d[i + 2] << 16);
    let o = cache.get(key);
    if (!o) {
      o = palColor(cur, d[i], d[i + 1], d[i + 2]);
      if (mix) { const f = palColor(mix.from, d[i], d[i + 1], d[i + 2]); o = o.map((x, j) => f[j] + Math.trunc((x - f[j]) / mix.n) * mix.k); }
      cache.set(key, o);
    }
    d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
  }
  fctx.putImageData(im, 0, 0); finDone = true;
}
// Fenêtre de l'équipe (20, 362, 600 × 100) : en-têtes Name / Hp / Mp / Status soulignés, « * » devant le personnage
// Combattants : les 4 premiers de l'équipe dans l'ordre (vérifié par l'utilisateur sur l'exe avec plus de 4
// personnages). Les suivants ne combattent pas ; ils gagnent la moitié de l'EXP à la victoire (0x42D498).
function fighters() { return partyChars().slice(0, 4); }
// qui choisit, PV et PM, état en gris. Positions relevées sur la vidéo du jeu original.
// Interface moderne (option du menu Système) : même fenêtre, une ligne de 22 px par combattant, sans en-têtes :
// nom, jauge de PV rouge et de PM bleue avec leurs valeurs, état en gris ; la ligne du personnage qui choisit est
// surlignée comme une ligne choisie des menus.
const BROW = 22;
function drawBattleStatusM(w) {
  const b = G.battle, x = w.x, y = w.y, tr = $('transp').checked;
  ui.font = SMALL; ctx.font = SMALL;               // ctx sert à mesurer les textes (fitText)
  fighters().forEach((c, i) => {
    const ty = y + 6 + i * BROW, on = i === b.cur;
    if (on) { ui.fillStyle = tr ? 'rgba(255,255,255,0.3)' : '#000080'; ui.fillRect(x + 4, ty - 1, w.w - 8, BROW); }
    const t = (s, tx) => on && !tr ? (ui.fillStyle = '#fff', ui.fillText(s, tx, ty + 3)) : drawText(s, tx, ty + 3);
    t(fitText(c.name, 112), x + 12);
    t(TX('HP', 'PV'), x + 130); gaugeBar(x + 156, ty + 1, 100, c.hp, c.maxHp, '#e02828');
    ui.textAlign = 'right'; t(`${c.hp}/${c.maxHp}`, x + 326); ui.textAlign = 'left';
    t(TX('MP', 'PM'), x + 336); gaugeBar(x + 362, ty + 1, 62, c.mp, c.maxMp, '#2f6bff');
    ui.textAlign = 'right'; t(`${c.mp}/${c.maxMp}`, x + 486); ui.textAlign = 'left';
    if (c.hp <= 0 || c.state) {                    // état : gris clair ombré (le gris de greyText se perd sur la neige)
      const st = fitText(stateName(c), 92);
      if (tr) { ui.fillStyle = '#000'; ui.fillText(st, x + 499, ty + 4); ui.fillStyle = '#d0d0d0'; ui.fillText(st, x + 498, ty + 3); }
      else if (on) { ui.fillStyle = '#c0c0c0'; ui.fillText(st, x + 498, ty + 3); }
      else greyText(st, x + 498, ty + 3);
    }
  });
  ctx.font = FONT;
  ui.font = FONT;
}
function drawBattleStatus(w) {
  if (modernUI()) { drawBattleStatusM(w); return; }
  const b = G.battle, chars = fighters(), x = w.x, y = w.y;
  drawText(TX('Name', 'Nom'), x + 85, y + 9); drawText(TX('Hp', 'PV'), x + 247, y + 9); drawText(TX('Mp', 'PM'), x + 346, y + 9); drawText(TX('Status', 'État'), x + 485, y + 9);
  ui.fillStyle = $('transp').checked ? '#fff' : '#000'; ui.fillRect(x + 11, y + 26, 586, 1);
  chars.forEach((c, i) => {
    const ty = y + 29 + i * 17;
    if (i === b.cur) drawText('*', x + 20, ty);
    drawText(c.name, x + 63, ty);
    ui.textAlign = 'right';
    drawText(`${c.hp}/`, x + 255, ty); drawText(String(c.maxHp), x + 299, ty);
    drawText(`${c.mp}/`, x + 356, ty); drawText(String(c.maxMp), x + 400, ty);
    ui.textAlign = 'left';
    greyText(stateName(c), x + 481, ty);
  });
}
// Nom de l'état affiché (STRINGS 20 à 26) : inconscient, puis le premier état présent ❓ (ordre de priorité à vérifier)
function stateName(c) {
  if (c.hp <= 0) return STR(26) || STR(20);
  for (let k = 0; k < 5; k++) if (c.state & (1 << k)) return STR(21 + k);
  return STR(20);
}

// ---------- Animations ----------
async function monsterBlink(m) {                // touché : 4 images de 40 ms, caché une sur deux (0x427976)
  for (let f = 0; f < 4; f++) { m.blink = f; showFrame(); await busyWait(40); }
  m.blink = 0; showFrame();
}
async function monsterStep(m, back) {           // 0x42A0F2 : l'ennemi avance (bruit zap64.wav) puis recule ; durée d'une image ❓
  if (!back) SON.se('zap64.wav', 0, 0);
  for (const dy of back ? [34, 28, 18, 7, 0] : [-8, -12, -6, 6, 30]) { m.dy = dy; showFrame(); await busyWait(30); }
}
// 0x427DD3 : la scène est redessinée sans le monstre, puis la transition n° fx (0x418050) passe de l'une à l'autre
// dans le seul rectangle du monstre. Battu (0x427976, 0x4296A6) : effet n° 3 ; en fuite (0x42C56E) : effet 0, il
// disparaît d'un coup (vidéo : « Goblins'est echappé. »).
// Effet 3 sur un rectangle plus étroit que l'écran : blocs de 4 px (2 px si jeu + 0x824 ❓), dans l'ordre du bas vers
// le haut, chaque bloc échangé avec un autre pris au hasard parmi les 8 rangées suivantes. L'exe les copie sans
// attente ; la vidéo de l'Imp battu montre la désagrégation sur trois images (~80 ms) : le lecteur l'étale ainsi.
async function monsterVanish(m, fx = 3) {
  if (fx === 3 && m.pic) {
    const B = 4, w = m.pic.width, h = m.pic.height, cols = Math.floor(w / B), N = cols * Math.floor(h / B), ord = [];
    const pic = document.createElement('canvas'); pic.width = w; pic.height = h; const x = pic.getContext('2d');
    x.drawImage(m.pic, 0, 0);
    for (let i = 0; i < N; i++) ord.push(N - 1 - i);
    for (let i = 0; i < N; i++) { const j = Math.min(i + rnd(cols * 8), N - 1); [ord[i], ord[j]] = [ord[j], ord[i]]; }
    const orig = m.pic; m.pic = pic;
    const steps = 3;
    for (let k = 0; k < steps; k++) {
      for (let i = Math.floor(N * k / steps); i < Math.floor(N * (k + 1) / steps); i++) x.clearRect((ord[i] % cols) * B, Math.floor(ord[i] / cols) * B, B, B);
      showFrame(); await busyWait(27);
    }
    m.pic = orig;
  }
  m.gone = true; showFrame();
}

// ---------- Animations des coups et des magies (anm*.bmp) ----------
// Les 100 animations ne sont pas dans les données du jeu : l'exe les construit au démarrage (0x42A34B) à partir de
// tables fixes. Chaque image anmNN.bmp est une bande d'images de 128 × 128 ; par fichier (jeu + 0x2C0A + n° × 24) :
// placement (−1 au hasard, −2 centré sur le monstre, −3 au-dessus, −4 calé en bas), nombre de passages, départ au
// hasard (−1) et bruitage.
const ANM_POS = [-2, -2, -4, -1, -4, -4, -1, -3, -3, -3, -3, -1, -1, -2, -4, -4, -2, -2, -2, -2, -2, -3, -2, -1, -2, -2, -2, -2, -4, -4, -2, -3, -2, -4, -2, -3, -1, -3, -3, -2, -4, -2];   // 0x462AF0
const ANM_LOOPS = [1, 1, 1, 2, 1, 1, 2, 1, 1, 1, 1, 1, 1, 2, 1, 2, 1, 1, 1, 2, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1];   // 0x462B98
const ANM_RAND = [0, -1, 0, 0, 0, 0, 0, 0, -1, -1, -1, -1, -1, 0, 0, 0, 0, 0, 0, -1, -1, -1, -1, -1, -1, -1, -1, 0, 0, 0, -1, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1];   // 0x462C40
const ANM_SE = [0, 18, 19, 15, 16, 28, 24, 32, 21, 23, 22, 8, 8, 25, 48, 48, 48, 52, 33, 27, 29, 14, 43, 3, 34, 18, 33, 52, 16, 16, 16, 46, 46, 46, 46, 34, 25, 46, 13, 8, 18, 2];   // 0x462A48
const ANM_FILES = [1, 40, 4, 2, 35, 6, 7, 5, 8, 10, 29, 9, 11, 12, 36, 13, 21, 20, 27, 32, 16, 16, 15, 14, 30, 28, 3, 2, 35, 6, 7, 5, 23, 10, 29, 9,
  11, 12, 36, 13, 21, 20, 27, 32, 16, 16, 15, 14, 19, 22, 34, 18, 24, 26, 20, 20, 20, 14, 33, 16, 31, 14, 14, 14, 37, 37];   // 0x462CE8 : fichier de l'animation n (n mod 66)
// Bruitages (SYS\SE), table de noms en 0x461AEC
const SE_NAMES = ['flamer', 'sword', 'metal', 'sword3', 'arrowhit', 'ropewhip', 'fastarw', 'kyudo', 'ninjahit', 'shot1', 'knock', 'punch', 'whack',
  'banger', 'boom', 'noizehit', 'snarehit', 'powerup', 'electro', 'bomb', 'explos3', 'electrix', 'thunder', 'thunder2', 'monster', 'monster2', 'crunch',
  'magic', 'paku', 'sludge', 'arrrg', 'monster3', 'swordhai', 'glsmash', 'mizu', 'close', 'creak', 'creak2', 'creakdoa', 'doashut3', 'doorshut',
  'footstep', 'footstp3', 'latch', 'obakedoa', 'warpout', 'wibble', 'hitpoint', 'healer', 'refresh1', 'zap64', 'zapper', 'error'];
function seLog(k) { if (G.battle) G.battle.lastSE = SE_NAMES[k] + '.wav'; SON.se(SE_NAMES[k] + '.wav', 0, 0); }   // 0x42A720 : sans réglages
// Une animation (jeu + 0x4FA + n × 100) : 10 couches pour 24 ≤ n < 48, sinon 1 ; 100 ms par image (1 ms pour le coup
// d'arme, n° 99) ; durée minimale 10 images si une couche part au hasard, sinon 3 ; effet d'écran quand elle vise l'équipe
function animRecord(n) {
  const count = n >= 24 && n < 48 ? 10 : 1, file = n === 99 ? 0 : ANM_FILES[n % 66];
  let effect, color;
  if (n < 48) {
    const k = n % 24;
    [effect, color] = k < 4 ? [6, [180, 0, 0, 0]] : k < 8 ? [6, [0, 0, 180, 0]] : k < 12 ? [1, [180, 180, 0, 0]]
      : k < 16 ? [1, [180, 180, 180, 0]] : k < 20 ? [6, [130, 0, 0, 0]] : [6, [180, 180, 180, 0]];
  } else [effect, color] = n <= 56 ? [1, [130, 130, 130, 1]] : [6, [180, 180, 180, 0]];
  return { count, files: new Array(count).fill(file), total: ANM_RAND[file] === -1 && count > 1 ? 10 : 3, delay: n === 99 ? 1 : 100, effect, color };
}
// N° d'animation d'une magie (0x42A66B) : donné dans l'ordre des magies selon leur type (type 0 : 0 à 19 en boucle,
// type 1 : 24 à 47, type 11 : 20 à 23, type 12 : 44 à 48, types 2 à 10 : type + 46, types 13 à 21 : type + 44),
// ajouté au mot haut du premier mot de la magie
function magicAnim(id) {
  if (!G.magicAnims) {
    let c0 = 0, c1 = 24, c11 = 20, c12 = 44;
    G.magicAnims = G.magic.map(m => {
      const t = m.a;
      let n;
      if (t === 0) { n = c0++; if (c0 >= 20) c0 = 0; }
      else if (t === 1) { n = c1++; if (c1 >= 48) c1 = 24; }
      else if (t === 11) { n = c11++; if (c11 >= 24) c11 = 20; }
      else if (t === 12) { n = c12++; if (c12 > 48) c12 = 44; }
      else n = t <= 10 ? t + 46 : t + 44;
      return (m.b | n) & 0xffff;
    });
  }
  return G.magicAnims[id] || 0;
}
// anmNN.bmp, couleur transparente = le pixel en haut à gauche (0x4176FC avec −1)
async function anmImage(f) {
  if (!G.anmCache) G.anmCache = new Map();
  if (!G.anmCache.has(f)) {
    const file = G.folder.get(`anm${String(f).padStart(2, '0')}.bmp`);
    let c = null;
    if (file) {
      const img = await RPG95.loadImage(file), g = img.getContext('2d'), im = g.getImageData(0, 0, img.width, img.height), d = im.data;
      const [r, gg, bb] = [d[0], d[1], d[2]];
      for (let i = 0; i < d.length; i += 4) if (d[i] === r && d[i + 1] === gg && d[i + 2] === bb) d[i + 3] = 0;
      g.putImageData(im, 0, 0); c = img;
    }
    G.anmCache.set(f, c);
  }
  return G.anmCache.get(f);
}
// Jouer une animation (0x42A760) : target = n° du monstre visé, ou −1 pour une couche par monstre (0 à 9) ;
// actor = combattant qui agit (+100 pour un monstre) : une couche posée sur lui est décalée de 30 px vers le bas
async function playAnim(n, target, actor) {
  const b = G.battle, rec = animRecord(n), layers = [];
  let maxT = rec.total, k = target === -1 ? 0 : target;
  for (let i = 0; i < rec.count; i++) {
    const f = rec.files[i], img = await anmImage(f);
    if (!img) { log(`<b>Fichier introuvable</b> : anm${String(f).padStart(2, '0')}.bmp`); return; }   // 0x42294F
    const frames = Math.max(1, Math.trunc(img.width / 128)), total = frames * ANM_LOOPS[f];
    let mode = ANM_POS[f], x = 0, y = 0, ok = true;
    if (rec.count === 1 && mode === -1) mode = -2;
    if (mode === -1) { y = rnd(120) + 120; x = rnd(512); }
    else {
      const m = b.mons[k];
      if (!m || m.hp <= 0 || !m.pic) ok = false;
      else {
        const w = m.pic.width, h = m.pic.height;
        x = m.x + Math.trunc((w - 128) / 2);
        y = mode === -2 ? m.y + Math.trunc((h - 128) / 2) : mode === -3 ? m.y - 32 : m.y + h + 8 - 128;
        x = Math.max(0, Math.min(SCREEN_W - 128, x)); y = Math.max(0, Math.min(SCREEN_H - 128, y));
        if (k === actor - 100) y += 30;
      }
      if (target === -1) k = (k + 1) % 10;
    }
    maxT = Math.max(maxT, total);
    let start = ANM_RAND[f];
    if (start === -1) start = i === 0 ? 0 : i === rec.count - 1 ? maxT - total : rnd(maxT - total + 1);
    layers.push({ img, frames, total, x, y, ok, start, se: ANM_SE[f] });
  }
  for (let t = 0; t <= maxT; t++) {
    b.anim = [];
    if (t < maxT) {
      let se = false;
      for (const l of layers) {
        const f = t - l.start;
        if (!l.ok || f < 0 || f >= l.total) continue;
        if (f === 0 && !se) { seLog(l.se); se = true; }
        b.anim.push({ img: l.img, sx: (f % l.frames) * 128, x: l.x, y: l.y });
      }
    }
    showFrame();
    await busyWait(rec.delay);
  }
  b.anim = null;
}

// ---------- Coups ----------
// Dégâts (0x427976) : bruit punch.wav ; l'équipe : tremblement ; un monstre : clignote ; message ; PV ;
// à 0 PV, inconscient (équipe) ou battu (monstre : EXP, or, peut-être un objet, puis il disparaît)
async function damage(C, dmg) {
  const b = G.battle;
  SON.se('punch.wav', 0, 0);
  if (C.isMon) await monsterBlink(C); else await screenEffect(2, G.pal);
  dmg = Math.min(dmg, C.hp);
  await bmsg(`${C.name} ${dmg} ${STR(C.isMon ? 87 : 86)}`, 0.5);
  C.hp -= dmg;
  if (C.hp > 0) return;
  if (!C.isMon) { C.state = 0; await bmsg(cat(C.name, STR(45)), 0.5); return; }
  await bmsg(cat(C.name, STR(88)), 0.2);
  b.exp += C.exp; b.gold += C.gold;
  const luck = Math.max(0, ...fighters().map(c => c.luck));
  if (b.drop < 0 && rnd(100) < (C.drop >> 8) + Math.trunc(luck / 10)) b.drop = C.drop & 0xff;
  await monsterVanish(C);
}
// Un coup (0x429CCC) : esquive, dégâts = attaque − défense / 2 ± un cinquième, sommeil × 1,5, coup critique
async function hit(A, C, mode) {
  if (C.hp <= 0) { await bmsg(cat(C.name, STR(48)), 0.5); return; }
  if (!(C.state & 0x10) && C.speed - A.speed > 10 && rnd(100) < 50) { await bmsg(cat(C.name, STR((C.isMon ? 80 : 73) + rnd(3))), 0.5); return; }
  let dmg = A.atk - Math.trunc(C.dfn / 2);
  dmg = jitter(dmg, Math.max(1, Math.trunc(dmg / 5)));
  if (C.state & 0x10) { if (dmg <= 0) dmg = rnd(3); dmg = Math.trunc(dmg * 1.5); }
  if (dmg <= 0) { await bmsg(cat(C.name, STR((C.isMon ? 83 : 76) + rnd(3))), 0.5); return; }
  if ((!A.isMon && rnd(100) < Math.trunc(A.luck / 10) + 5) || (A.isMon && mode === 2)) { await bmsg(STR(C.isMon ? 71 : 72), 0.5); dmg *= 2; }
  await damage(C, dmg);
}

// ---------- Magies et objets en combat ----------
function sideOf(t) { return t >= 100 ? G.battle.mons : fighters(); }
function targetOf(t) { return t >= 100 ? G.battle.mons[t - 100] : fighters()[t]; }
// Une magie (0x428A9C) : t < 100 = n° dans l'équipe, t ≥ 100 = n° du monstre + 100
async function battleMagic(A, id, t, fromItem, zone) {
  const b = G.battle, m = G.magic[id], type = m.a, power = m.d;
  if (!fromItem) {
    await bmsg(`${A.name} ${m.name} ${STR(60)}`, 0.5);
    if (A.state & 4) { await bmsg(STR(61), 0.5); return; }
    if (m.c > A.mp) { await bmsg(STR(62), 0.5); return; }
    A.mp -= m.c;
  }
  // Animation (0x428C6C) : sur les monstres, les images anm*.bmp (tous pour les types 1 et 12) ; sur l'équipe,
  // le bruitage et l'effet d'écran de l'animation
  const n = magicAnim(id), actor = A.isMon ? 100 + b.mons.indexOf(A) : fighters().indexOf(A);
  if (t >= 100) await playAnim(n, type === 12 || type === 1 ? -1 : t - 100, actor);
  else {
    const r = animRecord(n);
    if (type !== 20 && type !== 21) seLog(ANM_SE[r.files[0]]);
    await screenEffect(r.effect, r.color);
  }
  await busyWait(200);
  if (type === 20 || type === 21) {                           // 0x429A98 : téléportation ou fuite hors du combat
    if (b.noEscape) { await bmsg(STR(63), 0.5); return; }
    const z = zoneDest(type === 20 ? zone : (G.flags.w3f0 || 0));
    if (!z) { await bmsg(STR(64), 0.5); return; }
    b.fled = 2; b.jump = z; return;
  }
  // 0x428DA0 : la valeur de l'accessoire protège des magies 0 à 10 (fiche +4, remplie en 0x42281C et 0x426A88)
  const eff = tg => { let e = tg.res[id]; if (!tg.isMon && id <= 10) e = Math.min(200, Math.max(0, e - equipStat(tg, 4))); return e; };
  const amount = tg => { const e = eff(tg); let a = Math.trunc(power * e / 100); if (e > 0) a = jitter(a, Math.max(1, Math.trunc(a / 5))); return a; };
  if (type === 1 || type === 12) {                            // tout le camp visé, chacun avec son efficacité
    for (const tg of sideOf(t)) {
      if (tg.hp <= 0 || tg.gone) continue;
      const a = amount(tg);
      if (a <= 0) { await bmsg(cat(tg.name, STR(66)), 0.5); continue; }
      if (type === 1) await damage(tg, a);
      else { const o = tg.hp; tg.hp = Math.min(tg.hp + a, tg.maxHp); if (o !== tg.hp) await bmsg(TX(`${tg.name} got some Mp! `, `${tg.name} récupère des PV !`), 0.5); }   // texte de l'exe (0x464777), bien qu'il s'agisse des PV
    }
    return;
  }
  const one = targetOf(t);
  if (!one) return;
  if (one.hp <= 0 && type !== 16) { await bmsg(STR(65), 0.5); return; }
  const a = type === 16 ? 0 : amount(one);
  if (type !== 16 && a <= 0 && type !== 7 && type !== 15) { await bmsg(cat(one.name, STR(66)), 0.5); return; }
  const chance = () => rnd(100) < eff(one);
  switch (type) {
    case 0: await damage(one, a); break;
    case 2: case 3: case 4: case 5: case 6: {                 // poison, paralysie, mutisme, confusion, sommeil
      const bit = 1 << (type - 2), k = 30 + 3 * (type - 2);
      if (!chance()) await bmsg(cat(one.name, STR(66)), 0.5);
      else if (one.state & bit) await bmsg(cat(one.name, STR(k + 1)), 0.5);
      else { one.state |= bit; await bmsg(cat(one.name, STR(k)), 0.5); }
      break;
    }
    case 7:                                                   // mort
      if (!chance()) { await bmsg(cat(one.name, STR(66)), 0.5); break; }
      one.hp = 0; await bmsg(cat(one.name, STR(45)), 0.5);
      if (one.isMon) await monsterVanish(one); else one.state = 0;
      break;
    case 8: case 9: case 10: case 17: case 18: case 19: {      // baisse ou hausse de l'attaque, de la défense, de la vitesse
      const up = type >= 17, f = ['atk', 'dfn', 'speed'][(type - (up ? 17 : 8))];
      one[f] = Math.max(0, Math.min(9999, one[f] + (up ? a : -a)));
      const txt = $('fr').checked
        ? (up ? ['Force de %s en hausse !!!', 'Défense de %s en hausse !!!', 'Vitesse de %s en hausse !!!'] : ['Attaque de %s en baisse !!!', 'Défense de %s en baisse !!!', 'Vitesse de %s en baisse !!!'])
        : (up ? ["%s's Power Up!!!    ", "%s's Defence Up!!!  ", "%s's Speed Up!!!    "] : ["%s's Attack Down!!! ", "%s's Defence Down!!!", "%s's Speed Down!!!  "]);
      await bmsg(txt[type - (up ? 17 : 8)].replace('%s', one.name), 0.5);
      break;
    }
    case 11: { const o = one.hp; one.hp = Math.min(one.hp + a, one.maxHp); await bmsg(o === one.hp ? cat(one.name, STR(67)) : TX(`${one.name} got some Hp! `, `${one.name} récupère des PV !`), 0.5); break; }
    case 13: { const o = one.mp; one.mp = Math.min(one.mp + a, one.maxMp); await bmsg(o === one.mp ? cat(one.name, STR(67)) : TX(`${one.name} Mp is Max!!! `, `${one.name} récupère des PM !`), 0.5); break; }
    case 14:
      if (!chance()) await bmsg(cat(one.name, STR(66)), 0.5);
      else if (!(one.state & 1)) await bmsg(cat(one.name, STR(67)), 0.5);
      else { one.state &= ~1; await bmsg(cat(one.name, STR(32)), 0.5); }
      break;
    case 15: if (!chance()) await bmsg(cat(one.name, STR(66)), 0.5); else await purify(one); break;
    case 16:
      if (one.hp > 0) { await bmsg(cat(one.name, STR(67)), 0.5); break; }
      if (!chance()) { await bmsg(cat(cat(STR(47), one.name), STR(48)), 0.5); break; }
      one.hp = Math.max(1, Math.min(one.maxHp, Math.floor(Math.min(power, 100) * one.maxHp / 100) + rnd(7) - 3));
      if (one.isMon) { one.gone = false; one.alpha = 1; }
      await bmsg(cat(one.name, STR(46)), 0.5);
      break;
  }
}
// Un objet (0x4283B1) : types 6 à 17 comme dans le menu, ≥ 18 la magie n° type − 18 sans coût
async function battleItem(A, id, t) {
  const it = G.items[id];
  if (!it || G.inventory[id] <= 0) { await bmsg(STR(122), 0.5); return; }
  await bmsg(`${A.name} ${it.name} ${STR(121)}`, 0.5);
  if (it.b <= 5) { await bmsg(STR(64), 0.5); return; }
  G.inventory[id]--;
  if (it.b >= 18) { if (t < 0) await bmsg(STR(64), 0.5); else await battleMagic(A, it.b - 18, t, true); return; }
  const ch = targetOf(t);
  if (ch) await itemEffect(it, ch);
}

// ---------- Choix des commandes (0x4240CE) ----------
const canChoose = c => c.hp > 0 && !(c.state & 0x12);      // ni inconscient, ni paralysé, ni endormi (0x427747)
// Liste de cibles (0x42DD9B) : 160 px de large, centrée en hauteur sur la souris (y = 250 au clavier)
async function pickTarget(list, x) {
  if (modernUI()) return pickTargetM(list);
  const t = G.lastClick && performance.now() - G.lastClick.t < 600 ? G.lastClick.y : 250;
  const h = list.length * MROW + 4, y = Math.max(0, Math.min(SCREEN_H - h, Math.round(t - h / 2 - 10)));
  const w = menuWin({ x, y, w: 160, items: list.map(([name]) => name) });
  const k = await pick(w);
  closeWin(w);
  return k < 0 ? -1 : list[k][1];
}
// Interface moderne : la cible se désigne sur l'écran. Monstres : flèche au-dessus du monstre et son nom dans une
// fenêtre en haut ; flèches du clavier ou clic sur le monstre. Alliés : la ligne du personnage dans la fenêtre de
// l'équipe, entourée.
async function pickTargetM(list) {
  if (!list.length) return -1;
  const mon = list[0][1] >= 100, saved = G.msg; G.msg = null;
  const monOf = e => G.battle.mons[e[1] - 100];
  const w = menuWin({ x: 92, y: 10, w: 456, h: 34, items: list.map(e => e[0]), placed: true, horiz: true, bare: !mon,
    draw: mon ? drawMonTarget : drawAllyTarget });
  w.list = list;
  if (mon) w.itemAt = (px, py) => list.findIndex(e => { const m = monOf(e); return m.pic && px >= m.x && px < m.x + m.pic.width && py >= m.y && py < m.y + m.pic.height; });
  else { w.x = 20; w.y = 362; w.w = 600; w.h = 100; w.itemAt = (px, py) => { if (px < 20 || px >= 620) return -1; const r = Math.floor((py - 368) / BROW); return r >= 0 && r < list.length ? r : -1; }; }
  const k = await pick(w);
  closeWin(w); G.msg = saved;
  return k < 0 ? -1 : list[k][1];
}
function drawMonTarget(w) {
  const e = w.list[w.sel], m = e && G.battle.mons[e[1] - 100];
  if (!m) return;
  ui.textAlign = 'center'; drawText(m.name, w.x + w.w / 2, w.y + 8); ui.textAlign = 'left';
  const cx = m.x + (m.pic ? m.pic.width / 2 : 32), ty = Math.max(48, m.y - 16 + Math.round(Math.sin(performance.now() / 160) * 3));
  ui.beginPath(); ui.moveTo(cx - 10, ty); ui.lineTo(cx + 10, ty); ui.lineTo(cx, ty + 13); ui.closePath();
  ui.fillStyle = '#fff'; ui.fill(); ui.strokeStyle = '#000'; ui.lineWidth = 1.5; ui.stroke();
}
function drawAllyTarget(w) {
  const i = w.list[w.sel] ? w.list[w.sel][1] : -1;
  if (i < 0) return;
  ui.strokeStyle = $('transp').checked ? '#fff' : '#000080'; ui.lineWidth = 3;
  ui.strokeRect(w.x + 3, w.y + 5 + i * BROW, w.w - 6, BROW);
}
function monsterTargets(x) {                                 // monstres debout, de gauche à droite
  return G.battle.mons.map((m, i) => [m.name, 100 + i, m]).filter(e => e[2].hp > 0 && !e[2].gone).sort((p, q) => p[2].x - q[2].x);
}
const allyTargets = () => fighters().map((c, i) => [c.name, i]);
// Cible d'une magie (0x433A62) : type < 11 les ennemis (type 1 : tous), sinon l'équipe (12 et 21 : tous ; 20 : zone)
async function magicTarget(type) {
  if (type < 11) return type === 1 ? { target: 100 } : { target: await pickTarget(monsterTargets(), 180) };
  if (type === 12 || type === 21) return { target: 0 };
  if (type === 20) { const z = await pickZone(); return z < 0 ? { target: -1 } : { target: 0, zone: z }; }
  return { target: await pickTarget(allyTargets(), 180) };
}
async function chooseCommands(b) {
  const chars = fighters();
  b.acts = chars.map(() => ({ action: -1 }));
  let i = chars.findIndex(canChoose);
  if (i < 0) return;
  const mod = modernUI();                                     // interface moderne : colonne au-dessus de l'équipe, à gauche
  const cmd = menuWin(Object.assign({ items: [STR(5), STR(1), STR(0), STR(6), STR(7)], placed: true },
    mod ? { x: 20, y: 248, w: 160 } : { x: 13, y: 286, w: 504 }));
  // listes de sorts et d'objets : sous le message du haut (32 à 124) et au-dessus de l'équipe (362) en moderne
  const LIST = mod ? { x: 190, y: 130, w: 280, h: 210 } : { x: 80, y: 170, w: 240, h: 210 };
  while (i < chars.length) {
    const A = chars[i];
    b.cur = i; cmd.sel = 0;
    cmd.disabled = new Set(A.state & 4 ? [1] : []);           // muet : « Magie » grisée ⬜
    const k = await pick(cmd);
    if (k < 0) {                                              // Échap : personnage précédent qui peut agir (0x4357C9)
      let j = i - 1; while (j >= 0 && !canChoose(chars[j])) j--;
      if (j >= 0) i = j;
      continue;
    }
    let rec = null;
    if (k === 0) { const t = await pickTarget(monsterTargets(), 90); if (t < 0) continue; rec = { action: 0, target: t }; }
    else if (k === 1) {
      const ids = knownMagic(A);
      if (!ids.length) { await notice(STR(94)); continue; }
      const w = menuWin(Object.assign({ rows: 8, paged: true, placed: true, items: ids.map(id => [G.magic[id].name, String(G.magic[id].c)]) }, LIST));
      const m = await pick(w);
      if (m < 0) { closeWin(w); continue; }
      const tg = await magicTarget(G.magic[ids[m]].a);
      closeWin(w);
      if (tg.target < 0) continue;
      rec = { action: 1, magic: ids[m], target: tg.target, zone: tg.zone };
    } else if (k === 2) {
      const ids = G.inventory.map((n, id) => n > 0 && G.items[id] && G.items[id].b >= 6 ? id : -1).filter(id => id >= 0);   // 0x426B6E (mode 7)
      if (!ids.length) { await notice(STR(92)); continue; }
      const w = menuWin(Object.assign({ rows: 8, paged: true, placed: true, items: ids.map(id => [G.items[id].name, String(G.inventory[id])]) }, LIST));
      const m = await pick(w);
      if (m < 0) { closeWin(w); continue; }
      const it = G.items[ids[m]];
      const tg = it.b >= 18 && G.magic[it.b - 18] ? await magicTarget(G.magic[it.b - 18].a) : { target: await pickTarget(allyTargets(), 180) };
      closeWin(w);
      if (tg.target < 0) continue;
      rec = { action: 2, item: ids[m], target: tg.target, zone: tg.zone };
    } else if (k === 3) rec = { action: 3 };
    else { b.auto = true; break; }                            // Auto Battle : jusqu'à la fin du combat
    b.acts[i] = rec;
    let j = i + 1; while (j < chars.length && !canChoose(chars[j])) j++;
    i = j;
  }
  closeWin(cmd);
  b.cur = -1;
}
// Auto Battle (0x423FAC) : chaque personnage attaque l'ennemi le plus faible (50 %), le plus fort (20 %) ou au hasard
function autoCommands(b) {
  const chars = fighters();
  b.acts = chars.map(c => {
    const alive = b.mons.map((m, i) => [m, i]).filter(([m]) => m.hp > 0);
    if (!canChoose(c) || !alive.length) return { action: -1 };
    const r = rnd(100);
    let e;
    if (r < 50) e = alive.reduce((p, q) => q[0].hp < p[0].hp ? q : p);
    else if (r < 70) e = alive.reduce((p, q) => q[0].hp > p[0].hp ? q : p);
    else e = alive[rnd(alive.length)];
    return { action: 0, target: 100 + e[1] };
  });
}
// Soins automatiques en Auto Battle (0x42B616) : si des alliés sont à ¼ (sinon ½) de leurs PV, une magie de soin
// connue et payable dont la puissance est la plus proche des PV qui manquent
function autoHeal(A, rec) {
  const chars = fighters(), alive = chars.map((c, i) => [c, i]).filter(([c]) => c.hp > 0);
  const q = alive.filter(([c]) => c.hp <= c.maxHp / 4), h = alive.filter(([c]) => c.hp <= c.maxHp / 2), grp = q.length ? q : h;
  if (!grp.length) return rec;
  const cand = t => knownMagic(A).filter(id => G.magic[id].a === t && G.magic[id].c <= A.mp);
  let type = 11, list = grp.length === 1 ? cand(11) : [];
  if (!list.length) { type = 12; list = cand(12); }
  if (!list.length) return rec;
  const need = Math.max(...grp.map(([c]) => c.maxHp - c.hp));
  const best = list.reduce((p, id) => Math.abs(G.magic[id].d - need) < Math.abs(G.magic[p].d - need) ? id : p);
  const worst = grp.reduce((p, e) => e[0].maxHp - e[0].hp > p[0].maxHp - p[0].hp ? e : p);
  return { action: 1, magic: best, target: type === 11 ? worst[1] : 0 };
}

// ---------- Actions ----------
// Un personnage (0x42B8BF)
async function partyAct(b, i) {
  const chars = fighters(), A = chars[i];
  let rec = b.acts[i];
  if (!rec || rec.action < 0 || A.hp <= 0) return;
  if (A.state & 2) { await bmsg(cat(A.name, STR(49)), 0.5); return; }
  if (A.state & 0x10) { await bmsg(cat(A.name, STR(50)), 0.5); return; }
  rec = Object.assign({}, rec);
  if (A.state & 8) {                                          // confus : action et cible au hasard
    await bmsg(cat(A.name, STR(51)), 0.5);
    if (rnd(100) < 75) {
      const km = knownMagic(A).filter(id => G.magic[id].c <= A.mp);
      if (rnd(100) < 40 && km.length) { rec.action = 1; rec.magic = km[rnd(km.length)]; } else rec.action = 0;
      rec.target = rnd(100) < 40 ? rnd(chars.length) : 100 + rnd(b.mons.length);
    }
  } else if (b.auto && !(A.state & 4)) rec = autoHeal(A, rec);
  // Cible tombée : celle du même camp à qui il manque le plus de PV (sauf magies 1, 12, 16, 20, 21 et réveil)
  const tg = rec.target !== undefined ? targetOf(rec.target) : null;
  const mt = rec.action === 1 ? G.magic[rec.magic].a : -1, it = rec.action === 2 ? G.items[rec.item].b : -1;
  if (tg && tg.hp <= 0 && rec.action !== 3 && ![20, 21, 1, 12, 16].includes(mt) && it !== 10) {
    const side = sideOf(rec.target), base = rec.target >= 100 ? 100 : 0;
    let best = -1;
    side.forEach((c, k) => { if (c.hp > 0 && (best < 0 || c.maxHp - c.hp > side[best].maxHp - side[best].hp)) best = k; });
    if (best >= 0) rec.target = base + best;
  }
  if (rec.action === 0) {
    await bmsg(TX(`${A.name} Attack`, `${A.name} attaque !`), 0.5);   // exe : « %sAttack », sans espace
    if (rec.target >= 100) await playAnim(99, rec.target - 100, 0);   // 0x42BF1F : animation n° 99 sur le monstre
    await hit(A, targetOf(rec.target), 0);
  } else if (rec.action === 1) await battleMagic(A, rec.magic, rec.target, false, rec.zone);
  else if (rec.action === 2) await battleItem(A, rec.item, rec.target);
  else if (rec.action === 3) {                                // fuite
    await bmsg(cat(A.name, STR(123)), 0.5);
    if (b.noEscape) { await bmsg(STR(124), 0.5); return; }
    let minP = 99, maxM = 0, luck = 0;
    for (const c of chars) { if (c.hp !== 0 && c.speed < minP) minP = c.speed; luck = Math.max(luck, c.luck); }
    for (const m of b.mons) if (m.hp > 0) maxM = Math.max(maxM, m.speed);
    let chance = maxM < minP ? 95 : Math.floor(minP * 100 / Math.max(1, maxM)) - 10;
    chance = Math.max(0, chance + Math.trunc(luck / 10));
    if (rnd(100) < chance) b.fled = 1;
    else await bmsg(STR(125), 0.5);
  }
}
// Un monstre (0x42C114)
async function monsterAct(b, k) {
  const M = b.mons[k], chars = fighters();
  if (M.hp <= 0) return;
  if (M.state & 2) { await bmsg(cat(M.name, STR(49)), 1.0); return; }
  if (M.state & 0x10) { await bmsg(cat(M.name, STR(50)), 1.0); return; }
  let conf = null;
  if (M.state & 8) {                                          // confus : un personnage ou un monstre au hasard
    await bmsg(cat(M.name, STR(51)), 1.0);
    conf = rnd(100) < 50 ? chars[rnd(chars.length)] : b.mons[rnd(b.mons.length)];
  }
  const acts = []; for (const a of M.acts) { if (!a) break; acts.push(a); }
  let act = acts.length ? acts[rnd(acts.length)] : 1;
  if (act >= 10 && (!G.magic[act - 10] || G.magic[act - 10].c > M.mp)) act = 1;   // PM insuffisants : attaque
  if (act >= 1 && act <= 3) {                                // attaque, attaque forte, deux attaques
    await monsterStep(M, false);
    let T = conf;
    if (!T) {
      const alive = chars.filter(c => c.hp > 0), r = rnd(100);
      if (r < 30) T = alive[0];
      else if (r < 60 && alive.length >= 2) T = alive[1];
      else if (r < 90) T = alive[rnd(alive.length)];
      else T = alive.reduce((p, c) => c.hp < p.hp ? c : p, alive[0]);
    }
    for (let n = 0; n < (act === 3 ? 2 : 1) && T; n++) {
      if (n && T.hp <= 0) break;
      await bmsg(n ? STR(126) : TX(`${M.name} hit!!`, `${M.name} frappe !!`), 0.5);
      if (T.isMon) await playAnim(99, b.mons.indexOf(T), 100 + k);   // 0x42C48D : monstre confus qui frappe un monstre
      await hit(M, T, act);
    }
    await monsterStep(M, true);
  } else if (act === 4) await bmsg(cat(M.name, STR(127)), 0.5);    // défense : sans effet
  else if (act === 5) { await bmsg(cat(M.name, STR(128)), 0.5); M.hp = 0; await monsterVanish(M, 0); }   // fuite : ni EXP ni or
  else if (act >= 10) {
    const id = act - 10;
    let t;
    if (G.magic[id].a >= 11) { let best = -1; b.mons.forEach((m, i) => { if (m.hp > 0 && (best < 0 || m.hp < b.mons[best].hp)) best = i; }); t = 100 + Math.max(0, best); }
    else { const alive = chars.map((c, i) => [c, i]).filter(([c]) => c.hp > 0); t = alive.length ? alive[rnd(alive.length)][1] : 0; }
    await battleMagic(M, id, t, false);
  }
}
// Fin d'un tour (0x42C96A) : poison de l'équipe (éclair rouge, 5 PV), réveil (1 chance sur 3 pour l'équipe, 1 sur 2
// pour les monstres), poison des monstres
async function endOfTurn(b) {
  for (const c of fighters()) if (c.hp > 0 && (c.state & 1)) {
    await bmsg(cat(c.name, STR(132)), 0.5);
    await screenEffect(0, [255, 0, 0, 0]);
    await damage(c, 5);
  }
  for (const c of [...fighters(), ...b.mons]) if (c.hp > 0 && (c.state & 0x10)) {
    if (c.sleep > 0) { c.sleep--; continue; }
    if (rnd(c.isMon ? 2 : 3) === 0) { c.state &= ~0x10; await bmsg(cat(c.name, STR(44)), 1.0); }
  }
  for (const m of b.mons) if (m.hp > 0 && (m.state & 1)) { await bmsg(cat(m.name, STR(132)), 1.0); await damage(m, 5); }
}
const partyDown = () => fighters().every(c => c.hp <= 0 || (c.state & 2));   // 0x423F48 : plus personne debout
const monstersDown = b => b.mons.every(m => m.hp <= 0);                        // 0x423EE2

// Un tour (0x42CBBB) : ordre selon la vitesse + hasard(10), l'équipe d'abord à égalité
async function battleTurn(b) {
  const order = [];
  fighters().forEach((c, i) => order.push({ side: 0, i, key: c.speed + rnd(10) }));
  b.mons.forEach((m, i) => order.push({ side: 1, i, key: m.speed + rnd(10) }));
  order.sort((p, q) => q.key - p.key);
  for (const o of order) {
    if (o.side === 0) await partyAct(b, o.i); else await monsterAct(b, o.i);
    if (b.fled) return;
    if (partyDown()) break;
  }
  if (partyDown()) { await waitTenths(2 * G.rpg.msgWait); b.result = 'defeat'; return; }
  if (monstersDown(b)) { await victory(b); b.result = 'victory'; return; }
  await endOfTurn(b);
  if (partyDown()) { await waitTenths(2 * G.rpg.msgWait); b.result = 'defeat'; return; }
  if (monstersDown(b)) { await victory(b); b.result = 'victory'; return; }
  G.msg = { x: MSG.x, y: MSG.yTop, w: MSG.w, h: MSG.h, text: STR(131) };   // « Dépéche toi. »
}

// ---------- Victoire et montée de niveau ----------
async function victory(b) {
  SON.sys(G.sysMusic, 9, 0);                                  // musique de victoire (0x42CD1B)
  const chars = fighters(), alive = chars.filter(c => c.hp > 0);
  let text = b.gold > 0 ? `+${b.gold} ${G.rpg.goldUnit} !\n` : '';
  if (b.exp > 0) text += alive.length === 1 ? TX(`${alive[0].name} got ${b.exp} pts. of EXP!`, `${alive[0].name} gagne ${b.exp} pts d'EXP !`)
    : alive.length < chars.length ? TX(`You got ${b.exp} pts. of SUPPA-EXP!!!`, `Vous gagnez ${b.exp} pts de SUPER-EXP !!!`)
    : TX(`All got ${b.exp} pts. of EXP!!!     `, `Tous gagnent ${b.exp} pts d'EXP !!!`);
  if (text) await bmsg(text.trim(), 1.0);
  G.gold = Math.min(G.gold + b.gold, 99999999);
  G.chars.forEach((c, i) => { [c.atk, c.dfn, c.speed] = b.saved[i]; });   // hausses et baisses des magies oubliées
  await levelUp(b.exp);
  if (b.drop >= 0 && G.items[b.drop]) {
    await bmsg(STR(129), 1.0);
    await bmsg(cat(G.items[b.drop].name, STR(130)), 1.0);
    G.inventory[b.drop] = Math.min((G.inventory[b.drop] || 0) + 1, G.rpg.itemMax || 99);
  }
  G.refresh = true;
  await sleepMs(3000);
}
// 0x42D498 : EXP (la moitié à partir du 5e), niveau = plus grand N avec 10 × (N − 1)² ≤ EXP, caractéristiques selon
// les tables du .RPG, PV et PM max recalculés, messages de 2 s, magies apprises
async function levelUp(exp) {
  const chars = partyChars();
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c.hp <= 0) continue;
    c.exp = Math.min(100000, c.exp + (i >= 4 ? Math.trunc(exp / 2) : exp));
    let L = 1; while (L < 100 && 10 * L * L <= c.exp) L++;
    const oldL = c.level;
    if (L <= oldL) continue;
    SON.sys(G.sysMusic, 10, 0);                               // musique de montée de niveau (0x42D588)
    const raw = G.rpg.characters[c.id].raw, old = { ...c };
    for (const [f, off] of [['pw', 0x43], ['def', 0xa7], ['int', 0x10b], ['speed', 0x16f], ['luck', 0x1d3]])
      c[f] = Math.max(0, Math.min(9999, c[f] + raw[off + L] - raw[off + oldL]));
    if (c.int !== old.int) c.maxMp = 10 * (c.int - 1) + rnd(5);
    if (c.def !== old.def) c.maxHp = 10 * c.def + rnd(5);
    c.level = L;
    recalc(c);
    c.hp = Math.min(c.hp, c.maxHp); c.mp = Math.min(c.mp, c.maxMp);
    await bmsg(TX(`${c.name} LEVEL UP!!!       `, `${c.name} monte de niveau !!!`), 0.7);
    const fr = $('fr').checked, lab = (en, f) => fr ? f : en;
    const line = (l, f) => old[f] === c[f] ? '' : fr ? `${l} : ${c[f] > old[f] ? '+' : '-'}${Math.abs(c[f] - old[f])} pts\n`
      : c[f] > old[f] ? `${l} increased by ${c[f] - old[f]} pts\n` : `${l} decreased by ${old[f] - c[f]} pts.\n`;
    const pages = [`${lab('LEVEL', 'NIVEAU')} ${oldL} -> ${L} !!!\n` + line(lab('Max Hp', 'PV max'), 'maxHp') + line(lab('Max Mp', 'PM max'), 'maxMp') + line(lab('Pw', 'Force'), 'pw'),
      line(lab('Atak', 'Attaque'), 'def') + line('Int.', 'int') + line(lab('Speed', 'Vitesse'), 'speed') + line(lab('Lu', 'Chance'), 'luck'),
      line(lab('AttPwr', 'Puis.Att'), 'atk') + line(lab('DefPwr', 'Puis.Déf'), 'dfn')];
    for (const p of pages) if (p.trim()) await bmsg(p.trim(), 2.0);
    for (let n = oldL + 1; n <= L; n++)
      for (let id = 0; id < 100; id++) if (c.magic[id] === n && G.magic[id]) await bmsg(`${c.name} ${G.magic[id].name} ${STR(133)}`, 1.0);
  }
}

// ---------- Déroulement (0x434332) ----------
async function startBattle(group, noEscape) {
  const grp = G.eparty && G.eparty[group];
  if (!grp || !grp.mons.length || G.battle) return;
  const b = G.battle = { group, noEscape: !!noEscape, mons: [], bg: null, show: false, exp: 0, gold: 0, drop: -1,
    fled: 0, auto: false, cur: -1, acts: [], result: null, saved: G.chars.map(c => [c.atk, c.dfn, c.speed]) };
  G.menuOpen = true;                                          // le moteur de la carte s'arrête
  G.keys.clear(); G.tapped.clear();
  log(`<b>Combat</b> : groupe ${group + 1}`);
  // 0x43437D : la musique en cours est mise de côté et arrêtée ; bruitage système n° 7, puis musique de combat n° 8
  SON.save(); SON.stop();
  SON.sys(G.sysMusic, 7, 1);
  SON.sys(G.sysMusic, 8, 0);
  let status = null;
  try {
    await screenEffect(1, [200, 200, 200, 0]);                // éclair blanc (0x419A79)
    await transition(G.sysTrans[1], true);                    // transition « début de combat »
    G.scr = 3;
    const f = G.folder.get(`bg${String(grp.bg + 1).padStart(2, '0')}.bmp`);
    b.bg = f ? await RPG95.loadImage(f) : null;
    b.mons = grp.mons.map(e => newMonster(e.mon, e.x, e.y)).filter(Boolean);
    await sleepMs(300);
    b.show = true;
    G.msg = { x: MSG.x, y: MSG.yTop, w: MSG.w, h: MSG.h, text: STR(70) };   // « A l'attaque! »
    status = menuWin({ x: 20, y: 362, w: 600, h: 100, items: [], cursor: false, draw: drawBattleStatus });
    G.wins.push(status);
    while (!b.result && !b.fled) {
      if (b.auto) autoCommands(b);
      else if (fighters().some(canChoose)) await chooseCommands(b);
      else b.acts = [];
      await battleTurn(b);
    }
  } catch (e) { console.error(e); log('<b>Erreur pendant le combat</b>', String(e && e.stack || e)); }
  // Fin : vers le noir (transition « fin de combat », ou mosaïque après une téléportation), puis la carte
  G.msg = null; G.wins = []; if (G.wait && G.wait.menu) G.wait = null;
  try {
    await transition(b.fled === 2 ? 13 : G.sysTrans[2], true);
    SON.stop();                                               // 0x43455C
    b.show = false; G.battle = null;
    for (const c of G.chars) if (c.hp <= 0) { c.hp = 0; c.state = 0; }
    if (b.result === 'defeat') { G.defeat = true; return; }
    SON.restore(false);                                       // 0x4345B9 : la musique d'avant le combat reprend
    if (b.fled === 2) { await zoneJump(b.jump); return; }
    G.scr = 0;
    await transition(G.sysTrans[1], false, screenShotBlack());   // 0x418050 : la carte réapparaît
  } finally {
    G.battle = null; G.menuOpen = false; G.refresh = true;
  }
}
function screenShotBlack() { const c = newCanvas(), g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, SCREEN_W, SCREEN_H); return c; }
// Défaite (0x4206FB) : le script de EVE99999.DAT (page 1) se joue sans événement ; s'il ne termine pas la partie,
// la carte réapparaît (0x420734)
async function afterDefeat() {
  G.defeat = false;
  const d = await eventData(99999);
  if (d) await runScript(d, 0, null, 'défaite (eve99999)');
  if (!G.over && G.map) SON.sys(G.sysMusic, G.map.music, 0);   // 0x420746 : la partie continue, musique de la carte
  if (!G.over && G.scr !== 0) { G.scr = 0; await transition(G.sysTrans[1], false, screenShotBlack()); }
}

// ---------- Rencontres aléatoires (0x420D28) ----------
// Couche des zones (0x41F584) : la carte, puis ses zones filles (liste +0x2F / +0x2D) sur leur rectangle
function buildZoneMap(m) {
  const z = new Int16Array(m.w * m.h).fill(m.idx);
  const byIdx = new Map(G.rpg.maps.map(mm => [mm.idx, mm]));
  let n = m.child || 0, guard = 0;
  while (n > 0 && guard++ < 1000) {
    const c = byIdx.get(n);
    if (!c) break;
    n = c.next || 0;
    if (c.type !== 2 || c.rx >= m.w || c.ry >= m.h) continue;
    const x1 = Math.min(c.rx + c.rw, m.w), y1 = Math.min(c.ry + c.rh, m.h);
    for (let y = c.ry; y < y1; y++) for (let x = c.rx; x < x1; x++) z[y * m.w + x] = c.idx;
  }
  return z;
}
function encounterStep(h) {
  if (!G.map || !G.eparty) return;
  G.encCount = Math.min((G.encCount || 0) + 1, 10000);
  if (h.cls >= 5 || h.move === 7) return;
  if (!G.zoneMap || G.zoneMap.length !== G.map.w * G.map.h) G.zoneMap = buildZoneMap(G.map);
  const cell = h.y * G.map.w + h.x, zone = G.zoneMap[cell];
  if (zone !== G.encZone) { G.encCount = 0; G.encZone = zone; return; }
  const zm = G.rpg.maps.find(m => m.idx === zone);
  if (!zm || !zm.enc) return;
  const ord = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = 0; i < 10; i++) { const j = rnd(10); [ord[i], ord[j]] = [ord[j], ord[i]]; }
  const atr = atrAt(G.map.tiles[cell]);
  for (const k of ord) {
    const v = zm.enc[k], grp = v & 0x1ff, rate = v >> 9;
    if (!grp || !rate) continue;
    let thr = jitter(rate, Math.max(1, Math.trunc(rate / 10)));
    if (h.cls === 1 || h.cls === 2) thr *= 2;
    const e = G.eparty[grp - 1];
    if (thr <= G.encCount && e && atr === e.w2) {
      G.encCount = 0;
      startBattle(grp - 1, 0).then(() => G.defeat ? afterDefeat() : null);
      return;
    }
  }
}
