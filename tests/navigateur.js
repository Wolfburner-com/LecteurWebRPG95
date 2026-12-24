// Tests de non-régression du moteur, lancés par tests/lancer.py dans un navigateur sans fenêtre.
// Chaque test ouvre le vrai lecteur (lecteur.html, ou la publication générée) dans un cadre, avec les fichiers du jeu
// servis par le lanceur, puis le pilote au clavier comme un joueur. Le hasard du lecteur est remplacé par une suite
// fixe : un même test rejoue toujours la même partie.
'use strict';

const PARAMS = new URLSearchParams(location.search);
const FILTRE = (PARAMS.get('filtre') || '').toLowerCase();
const AVEC_SAV1 = PARAMS.get('sauvegarde') === '1';
const TESTS = [];
const test = (nom, fn, o = {}) => TESTS.push({ nom, fn, ...o });

// ---------------------------------------------------------------- outils
class Echec extends Error {}
const pause = ms => new Promise(r => setTimeout(r, ms));
function vrai(c, msg) { if (!c) throw new Echec(msg); }
function egal(obtenu, attendu, msg) {
  const a = JSON.stringify(obtenu), b = JSON.stringify(attendu);
  if (a !== b) throw new Echec(`${msg} :\n  obtenu  ${a.slice(0, 400)}\n  attendu ${b.slice(0, 400)}`);
}
function memes(a, b, msg) {                  // objets égaux, avec la liste des champs qui diffèrent
  const diff = Object.keys({ ...a, ...b }).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (diff.length) throw new Echec(`${msg} : champs différents ${diff.map(k => `${k} (${JSON.stringify(a[k]).slice(0, 120)} ≠ ${JSON.stringify(b[k]).slice(0, 120)})`).join(', ')}`);
}
async function attendre(cond, msg, ms = 30000) {
  const t = performance.now();
  for (;;) {
    let ok = false;
    try { ok = cond(); } catch (e) { ok = false; }
    if (ok) return;
    if (performance.now() - t > ms) throw new Echec(`délai de ${ms / 1000} s dépassé : ${msg}`);
    await pause(50);
  }
}
function alea(graine) {                      // suite pseudo-aléatoire fixe (mulberry32)
  return () => {
    graine |= 0; graine = graine + 0x6D2B79F5 | 0;
    let t = Math.imul(graine ^ graine >>> 15, 1 | graine);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const envoyer = (chemin, corps) => fetch(chemin, { method: 'POST', body: corps }).catch(() => {});
const journal = ligne => { console.log(ligne); return envoyer('/journal', ligne); };

// ---------------------------------------------------------------- fichiers du jeu, lus une fois
let FICHIERS = null, SAV1 = null;
async function fichiersDuJeu() {
  if (!FICHIERS) {
    const noms = await (await fetch('/jeu/liste.json')).json();
    FICHIERS = await Promise.all(noms.map(async n => {
      const f = new File([await (await fetch('/jeu/' + encodeURIComponent(n))).blob()], n);
      Object.defineProperty(f, 'webkitRelativePath', { value: 'Jeu/' + n });
      return f;
    }));
  }
  return FICHIERS;
}
async function sauvegardeOriginale() {
  if (!SAV1) SAV1 = new Uint8Array(await (await fetch('/donnees/sav1.sav')).arrayBuffer());
  return SAV1;
}
const fichier = nom => FICHIERS.find(f => f.name.toLowerCase() === nom.toLowerCase());

// ---------------------------------------------------------------- le lecteur dans un cadre
let cadre = null;
async function ouvrir(adresse, { moderne = false, graine = 1 } = {}) {
  if (cadre) cadre.remove();
  localStorage.clear();
  localStorage.setItem('rpg95-banque', 'synth');        // pas de banque de 32 Mo à chaque test (essayée dans la publication)
  if (moderne) localStorage.setItem('rpg95-moderne', '1');
  cadre = document.createElement('iframe');
  const charge = new Promise(r => cadre.onload = r);
  cadre.src = adresse;
  document.body.append(cadre);
  await charge;
  const w = cadre.contentWindow, erreurs = [];
  w.addEventListener('error', e => erreurs.push(`${e.message} (${String(e.filename).split('/').pop()}:${e.lineno})`));
  w.addEventListener('unhandledrejection', e => erreurs.push('promesse : ' + (e.reason && e.reason.stack || e.reason)));
  const ce = w.console.error.bind(w.console);
  w.console.error = (...a) => { erreurs.push(a.map(x => x && x.stack || String(x)).join(' ')); ce(...a); };
  w.Math.random = alea(graine);
  const sonde = w.document.createElement('script');
  const chargee = new Promise((r, x) => { sonde.onload = r; sonde.onerror = () => x(new Echec('sonde des tests bloquée')); });
  sonde.src = '/app/tests/sonde.js';
  w.document.head.append(sonde);
  await chargee;
  const L = {
    w, erreurs,
    ev: expr => w.eval(expr),                            // variables du lecteur (pas dans la publication : eval interdit)
    get G() { return w.__sonde.G(); },
    get SON() { return w.__sonde.SON(); },
    async touche(code, apres = 150) {
      const o = { key: code, code, bubbles: true };
      w.dispatchEvent(new w.KeyboardEvent('keydown', o)); await pause(40);
      w.dispatchEvent(new w.KeyboardEvent('keyup', o)); await pause(apres);
    },
    menu() { const G = L.G; return G && G.wait && G.wait.menu; },
    async choisir(i) { L.menu().sel = i; await L.touche('Enter', 300); },
    libre() {                                            // sur la carte, le joueur a la main
      const G = L.G;
      return G && G.map && G.scr === 0 && !G.trans && !G.script && !G.msg && !G.wait && !G.menuOpen && !G.battle;
    },
    erreursDuJournal() {                                 // erreurs attrapées par le lecteur lui-même (panneau Scripts)
      return [...w.document.querySelectorAll('#log .e')].map(d => d.textContent).filter(t => /Erreur|Sauvegarde impossible/.test(t));
    },
  };
  return L;
}
async function accueil(o) {
  const L = await ouvrir('/app/lecteur.html', o);
  L.w.openFolder(await fichiersDuJeu());
  await attendre(() => L.G && L.G.choice, "écran d'accueil");
  return L;
}
async function choisirAccueil(L, libelle) {
  const i = L.G.choice.items.indexOf(libelle);
  vrai(i >= 0, `« ${libelle} » absent de l'accueil (${L.G.choice.items})`);
  L.G.choice.sel = i;
  await L.touche('Enter', 300);
}
async function partieDeSav1(o) {             // accueil → Charger → captures/Sav1.sav, jusqu'au joueur libre
  const L = await accueil(o), octets = await sauvegardeOriginale();
  L.w.chooseFile = async () => new L.w.File([octets], 'Sav1.sav');
  await choisirAccueil(L, 'Charger');
  await attendre(() => L.libre(), 'partie chargée', 30000);
  return L;
}
async function ouvrirMenu(L) {
  await L.touche('Escape', 400);
  await attendre(() => L.menu() && L.menu().items.includes('Système'), 'menu Échap');
}
async function revenirAuMenu(L) {            // Échap jusqu'aux rubriques du menu principal
  for (let n = 0; n < 8 && !(L.menu() && L.menu().items.includes('Système')); n++) await L.touche('Escape', 350);
  vrai(L.menu() && L.menu().items.includes('Système'), 'retour au menu principal impossible');
}
const figer = L => L.ev('G.menuOpen = true');            // le moteur de la carte s'arrête (les personnages ne bougent plus)

// ---------------------------------------------------------------- tests

test('Lecture de tous les fichiers du jeu (rpg95.js)', async () => {
  await fichiersDuJeu();
  const rpg = RPG95.parseRPG(await FICHIERS.find(f => /\.rpg$/i.test(f.name)).arrayBuffer());
  vrai(rpg.title && rpg.maps.length, 'titre ou cartes absents du .RPG');
  vrai(rpg.maps.some(m => m.idx === rpg.start.map), 'carte de départ absente');
  const eves = FICHIERS.filter(f => /^eve\d{5}\.dat$/i.test(f.name));
  vrai(eves.length, 'aucun eveNNNNN.dat');
  const mal = [];
  for (const f of eves) {
    const e = RPG95.parseEvent(await f.arrayBuffer());
    if (!e || e.end !== e.size) mal.push(`${f.name} (${e ? `${e.end}/${e.size}` : 'illisible'})`);
  }
  egal(mal, [], 'événements qui ne sont pas lus exactement jusqu\'à leur fin');
  const lire = async (n, fn) => fichier(n) ? fn(await fichier(n).arrayBuffer()) : null;
  const strings = await lire('strings.dat', RPG95.parseStrings);
  if (strings) egal(strings.length, 150, 'lignes de STRINGS.DAT');
  for (const [n, fn] of [['item.dat', RPG95.parseTable], ['magic.dat', RPG95.parseTable], ['chara.dat', RPG95.parseMonsters],
    ['eparty.dat', RPG95.parseParties], ['monstpic.dat', RPG95.parseMonsterPics]]) {
    const r = await lire(n, fn);
    if (r) vrai(r.length > 0, `${n} vide`);
  }
});

test("Écran d'accueil", async () => {
  const L = await accueil();
  for (const x of ['Nouveau', 'Charger']) vrai(L.G.choice.items.includes(x), `« ${x} » absent : ${L.G.choice.items}`);
  vrai(!L.G.choice.items.includes('Continuer'), '« Continuer » sans partie gardée');
  return L;
});

test('Publication : protections du serveur, logo, banque et accueil', async () => {
  const r = await fetch('/pub/', { cache: 'no-store' });
  vrai(r.headers.get('content-security-policy'), 'pas de politique de sécurité du contenu');
  egal(r.headers.get('x-content-type-options'), 'nosniff', 'nosniff');
  const L = await ouvrir('/pub/');
  await attendre(() => L.G && L.G.picture && L.G.picture.prompt, 'invitation sous le logo', 60000);
  await L.touche('Enter', 300);
  await attendre(() => L.G.choice && L.G.choice.items.includes('Nouveau'), 'accueil de la publication', 60000);
  await attendre(() => L.SON.bankName || L.SON.bankError, 'banque d\'instruments', 60000);
  egal(L.SON.bankError || null, null, 'erreur de la banque');
  egal(L.SON.bankName, 'banque.sf2', 'banque utilisée');
  await choisirAccueil(L, 'Nouveau');
  await attendre(() => L.G.map, 'première carte', 30000);
  await pause(1000);
  const rapports = await (await fetch('/csp-rapports')).json();
  egal(rapports, [], 'infractions à la politique de sécurité du contenu');
  return L;
});

test("Nouvelle partie : l'introduction jusqu'au joueur libre", async () => {
  const L = await accueil();
  await choisirAccueil(L, 'Nouveau');
  const t = performance.now();
  while (!L.libre()) {
    vrai(performance.now() - t < 180000, `introduction non terminée (carte ${L.G.map && L.G.map.name})`);
    if (L.G.msg || L.G.choice) await L.touche('Enter', 250); else await pause(200);
  }
  egal(L.G.map.name, 'Under Bankiz City', 'carte où le joueur prend la main');
  vrai(L.ev('SON.music.name'), 'pas de musique');
  return L;
}, { jeu: 'Wolf' });

test('Sauvegarde du jeu original : lecture', async () => {
  const L = await partieDeSav1(), G = L.G, s = L.ev('saveData()');
  journal(`    Sav1 : carte ${s.map} (${s.x}, ${s.y}), or ${s.gold}, équipe ${s.party.map(a => a.charIndex)}, `
    + `${s.switches.length} interrupteurs, ${s.inventory.filter(q => q).length} objets, `
    + `fiches ${JSON.stringify(s.party.map(a => s.chars[a.charIndex]).map(c => [c.level, c.hp, c.maxHp, c.mp, c.maxMp, c.exp]))}`);
  egal({ carte: s.map, x: s.x, y: s.y, or: s.gold, equipe: s.party.map(a => a.charIndex) }, REFERENCE_SAV1.position, 'position, or et équipe');
  egal(s.switches.length, REFERENCE_SAV1.interrupteurs, 'nombre d\'interrupteurs');
  egal(s.party.map(a => s.chars[a.charIndex]).map(c => [c.level, c.hp, c.maxHp, c.mp, c.maxMp, c.exp]), REFERENCE_SAV1.fiches, 'niveau, PV, PM et EXP de l\'équipe');
  egal(s.inventory.filter(q => q).length, REFERENCE_SAV1.objets, 'nombre d\'objets différents');
  vrai(G.map.name, 'carte sans nom');
  return L;
}, { sav1: true });

test('Sauvegarde au format du lecteur : aller-retour', async () => {
  const L = await partieDeSav1();
  figer(L);
  const s1 = L.ev('saveData()');
  await L.w.applySave(JSON.parse(JSON.stringify(s1)));
  figer(L);
  memes(L.ev('saveData()'), s1, 'partie relue différente');
  return L;
}, { sav1: true });

test('Sauvegarde au format du jeu original : aller-retour', async () => {
  const L = await partieDeSav1(), octets = await sauvegardeOriginale();
  figer(L);
  const ecrit = L.ev('writeOriginalSave()');
  egal(RPG95.cstr(ecrit.subarray(0, 30)), 'RPGMakr95', 'en-tête');
  egal(RPG95.cstr(ecrit.subarray(30, 35)), '1.23', 'version');
  // le fichier écrit, relu, donne la même partie que le vrai fichier du jeu original
  const avant = L.w.originalSave(octets), apres = L.w.originalSave(ecrit);
  vrai(apres, 'fichier écrit illisible');
  const musique = m => m && { ...m, name: String(m.name || '').split(/[\\/]/).pop().toLowerCase() };   // dossier retiré (0x434890)
  for (const s of [avant, apres]) { s.music = musique(s.music); s.sysMusic = (s.sysMusic || []).map(m => ({ ...m, file: String(m.file || '').split(/[\\/]/).pop().toLowerCase() })); }
  memes(apres, avant, 'partie relue différente du fichier original');
  await L.w.applySave(apres);
  vrai(L.G.map && L.G.map.idx === avant.map, 'carte après chargement');
  return L;
}, { sav1: true });

test('Emplacements de sauvegarde et « Continuer »', async () => {
  const L = await partieDeSav1();
  L.ev('G.flags.f46a260 = 1');                           // sauvegarde libre permise, quelle que soit la carte
  await ouvrirMenu(L);
  await L.choisir(5);                                    // Système
  await L.choisir(0);                                    // Sauvegarder
  await attendre(() => L.menu() && L.menu().items.length === 5, 'écran des emplacements');
  await L.choisir(0);                                    // emplacement 1
  await attendre(() => localStorage.getItem(`rpg95-partie:${L.G.rpgName}:1`), 'partie gardée dans le navigateur');
  const gardee = JSON.parse(localStorage.getItem(`rpg95-partie:${L.G.rpgName}:1`)).s;
  await attendre(() => L.menu() && L.menu().items.includes('Système'), 'retour au menu');
  await L.choisir(5);
  await L.choisir(7);                                    // Quitter : retour à l'accueil
  await attendre(() => L.G.choice, 'accueil');
  egal(L.G.choice.items[0], 'Continuer', 'première ligne de l\'accueil');
  await choisirAccueil(L, 'Continuer');
  await attendre(() => L.libre(), 'partie reprise');
  egal([L.G.map.idx, L.G.hero.x, L.G.hero.y, L.G.gold], [gardee.map, gardee.x, gardee.y, gardee.gold], 'partie reprise');
  return L;
}, { sav1: true });

for (const moderne of [false, true]) {
  test(`Menu Échap, interface ${moderne ? 'moderne' : 'classique'} : chaque rubrique s'ouvre et se ferme`, async () => {
    const L = await partieDeSav1({ moderne });
    await ouvrirMenu(L);
    vrai(!!L.G.modern === moderne, 'interface du menu');
    const main = L.menu();
    for (let i = 0; i < 5; i++) {
      if (main.hidden.has(i) || main.disabled.has(i)) continue;
      L.menu().sel = i;
      await L.touche('Enter', 600);                      // la rubrique s'ouvre (sans rien utiliser ni équiper)
      vrai(!L.menu() || !L.menu().items.includes('Système') || L.menu() !== main, `rubrique ${main.items[i]} non ouverte`);
      await revenirAuMenu(L);
    }
    await L.choisir(5);                                  // Système, puis retour
    vrai(L.menu() && L.menu().items.includes('Version'), 'menu Système');
    await revenirAuMenu(L);
    await L.touche('Escape', 500);
    await attendre(() => !L.G.menuOpen, 'menu fermé');
    return L;
  }, { sav1: true });
}

test('Crédits (Système → Version) : 6 lignes, jusqu\'à une touche', async () => {
  const L = await partieDeSav1();
  await ouvrirMenu(L);
  await L.choisir(5);
  await L.choisir(6);
  await attendre(() => L.G.msg, 'fenêtre des crédits');
  const m = L.G.msg;
  egal(m.lines, 6, 'nombre de lignes');
  for (const t of ['www.wolfburner.com', 'Licence MIT', 'github.com/Wolfburner-com/LecteurWebRPG95', 'Don Miguel et Stifu'])
    vrai(m.text.includes(t), `« ${t} » absent des crédits`);
  L.ev('ctx.font = FONT');
  egal(L.ev(`wrapLines(G.msg.text, G.msg.w - 2 * PAD_X).length`), 6, 'lignes après découpage (aucune ligne coupée)');
  await pause(5000);
  vrai(L.G.msg === m, 'les crédits doivent rester affichés');
  await L.touche('KeyA', 400);
  vrai(!L.G.msg, 'une touche doit fermer les crédits');
  vrai(L.menu() && L.menu().items.includes('Système'), 'retour au menu principal');
  return L;
}, { sav1: true });

test('Combat automatique jusqu\'à la fin', async () => {
  const L = await partieDeSav1({ graine: 7 });
  vrai(L.ev('G.eparty.length') > 0, 'aucun groupe de monstres');
  // équipe renforcée par les commandes 19 (niveau 30) et 16 (PV au maximum) : le combat va jusqu'à la victoire
  const equipe = L.ev('G.party.map(a => a.charIndex)');
  const cmds = equipe.flatMap(i => [{ op: 19, p1: 30, p2: 30, p3: (i + 1) << 1 }, { op: 16, p1: 9999, p2: 9999, p3: (i + 1) << 1 }]);
  await L.w.runScript({ pages: [{ cmds: [...cmds.map(c => ({ level: 0, ...c })), { op: 0 }] }], strings: [], texts: [] }, 0, null, 'test');
  L.w.startBattle(0);
  await attendre(() => L.G.battle, 'début du combat');
  const b = L.G.battle;
  b.auto = true;                                         // Auto Battle
  const t = performance.now();
  while (L.G.battle) {
    vrai(performance.now() - t < 240000, 'combat trop long');
    if (L.G.msg || (L.G.wait && !L.G.wait.until)) await L.touche('Enter', 200); else await pause(200);
  }
  journal(`    combat : ${b.result || (b.fled ? 'fuite' : '?')}, ${b.exp} EXP, ${b.gold} or`);
  egal(b.result, 'victory', 'issue du combat');
  vrai(b.exp > 0, 'pas d\'EXP gagnée');
  await attendre(() => L.libre(), 'retour sur la carte', 30000);
  return L;
}, { sav1: true });

test('Commandes de script absentes de Wolf (11, 16 à 19, 22)', async () => {
  const L = await partieDeSav1();
  figer(L);
  const ch = () => L.ev('G.chars[0]');
  const qui = (n, add = 0) => (n << 1) | add;           // p3 : personnage n (0 = l'équipe) et « ajouter »
  const script = cmds => ({ pages: [{ cmds: [...cmds.map(c => ({ level: 0, ...c })), { op: 0 }] }], strings: [], texts: [] });
  const jouer = async cmds => { await L.w.runScript(script(cmds), 0, null, 'test'); figer(L); };
  await jouer([{ op: 19, p1: 10, p2: 10, p3: qui(1) }]);
  egal(ch().level, 10, 'commande 19 : niveau');
  await jouer([{ op: 11, p1: 1234, p2: 1234, p3: qui(1) }]);
  egal(ch().exp, 1234, 'commande 11 : EXP affectée');
  await jouer([{ op: 11, p1: 6, p2: 6, p3: qui(1, 1) }]);
  egal(ch().exp, 1240, 'commande 11 : EXP ajoutée');
  await jouer([{ op: 16, p1: 5, p2: 5, p3: qui(1) }]);
  egal(ch().hp, Math.min(5, ch().maxHp), 'commande 16 : PV');
  await jouer([{ op: 17, p1: 0, p2: 0, p3: qui(1) }]);
  egal(ch().mp, 0, 'commande 17 : PM');
  await jouer([{ op: 18, p1: 1, p2: 5 }]);
  egal(ch().magic[5], 1, 'commande 18 : magie apprise');
  await jouer([{ op: 22, p1: 1, p2: 1 }]);
  vrai(ch().state & 1, 'commande 22 : poison');
  await jouer([{ op: 22, p1: 1, p2: 0 }]);
  egal(ch().state, 0, 'commande 22 : guérison');
  return L;
}, { sav1: true });

// ---------------------------------------------------------------- référence de captures/Sav1.sav (jeu original)
// Valeurs lues dans la sauvegarde de Wolf : si le chargement change, ce test le signale.
const REFERENCE_SAV1 = {
  position: { carte: 3, x: 38, y: 22, or: 45, equipe: [7] },
  interrupteurs: 1, objets: 3,
  fiches: [[1, 70, 70, 30, 30, 0]],                     // niveau, PV, PV max, PM, PM max, EXP
};

// ---------------------------------------------------------------- déroulement
(async () => {
  const resultats = [];
  await fichiersDuJeu();
  const wolf = FICHIERS.some(f => f.name.toLowerCase() === 'wolf.rpg');   // tests écrits pour le jeu de l'auteur
  for (const t of TESTS) {
    if (FILTRE && !t.nom.toLowerCase().includes(FILTRE)) continue;
    const ligne = document.createElement('div');
    document.getElementById('resultats').append(ligne);
    let etat = 'ok', detail = '';
    const debut = performance.now();
    if ((t.jeu === 'Wolf' || t.sav1) && !wolf) { etat = 'passé'; detail = 'test propre au jeu Wolf'; }
    else if (t.sav1 && !AVEC_SAV1) { etat = 'passé'; detail = 'pas de sauvegarde du jeu original'; }
    else {
      let L = null;
      try {
        L = await t.fn();
        if (L) {
          await pause(200);
          const e = [...L.erreurs, ...L.erreursDuJournal()];
          if (e.length) throw new Echec('erreurs du lecteur :\n  ' + e.slice(0, 5).join('\n  '));
        }
      } catch (e) {
        etat = 'échec';
        detail = e instanceof Echec ? e.message : (e && e.stack || String(e));
      }
    }
    const s = ((performance.now() - debut) / 1000).toFixed(1);
    ligne.className = { ok: 'ok', 'échec': 'echec', 'passé': 'passe' }[etat];
    ligne.textContent = `${etat === 'ok' ? '✔' : etat === 'passé' ? '–' : '✘'} ${t.nom} (${s} s)`;
    if (detail) { const p = document.createElement('pre'); p.textContent = detail; ligne.append(p); }
    resultats.push({ nom: t.nom, etat, detail, secondes: +s });
    await journal(`  ${etat === 'ok' ? 'ok    ' : etat === 'passé' ? 'passé ' : 'ÉCHEC '} ${t.nom} (${s} s)${detail ? '\n        ' + detail.replace(/\n/g, '\n        ') : ''}`);
  }
  if (cadre) cadre.remove();
  localStorage.clear();
  await envoyer('/resultats', JSON.stringify(resultats));
})();
