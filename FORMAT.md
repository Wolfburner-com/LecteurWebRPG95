# Format des fichiers RPG Maker 95 (moteur 1.23, traduction Don Miguel)

Tout ce qui suit a été reconstitué en lisant le code de `game.exe`, plus exactement
`game_engl_123.exe` (dossier BUGFIX), qui est identique à `Wolfdemo2.exe` à 34 octets de texte près.
Le `SYS\game.exe` d'origine est compressé : ne pas l'utiliser pour l'analyse.

Légende : ✅ vérifié sur Wolf · ❓ hypothèse · ⬜ pas encore décodé

## game_engl_123.exe : repères

| Élément | Valeur |
|---|---|
| Format | PE32 i386, Borland C++ ; ImageBase 0x400000 |
| Sections | CODE VA 0x410000 (fichier 0x600) · DATA VA 0x460000 (fichier 0x43E00) |
| fopen / fread / fgets / fclose | 0x44D1D4 / 0x44D460 (buf, taille, nb, fp) / 0x44CE60 / 0x44CD48 |
| Chargeur du .RPG | fonction 0x41BC94 |
| Chargeur d'un eveNNNNN.dat | fonction 0x41DF04 |
| Choix de l'image d'une page | 0x41E145 (et 0x41DB93) |
| Copie des champs de la page active | 0x41E206 |
| Seuil de version | double 0.96 à 0x41C1C8 |
| Boucle principale (clavier, tops, déplacements) | 0x41FFEB … 0x420703 |

Désassemblage : `objdump -d -M intel --no-show-raw-insn game_engl_123.exe`, ou `tools/desasm.py` (Capstone) sur `Wolfdemo2.exe`, mêmes adresses.

## Fichier .RPG ✅ (lu de bout en bout sur Wolf.RPG, 373 066 octets)

Chaînes en Windows-1252. « ligne » = texte terminé par `\n` (lu par fgets).

| Taille | Contenu |
|---|---|
| 30 | titre, "RPG Maker 95" |
| 5 | version, "1.23" |
| N × (4 + 4 + ligne) | musiques système : N = 12 si version ≥ 0.96, sinon 11. Deux u32 (défaut 0x000A0032 et 0xA0 : volume/pan ? ❓) puis le nom du fichier (parfois un chemin absolu `C:\RPG95\Wolf\x.mid` : ne garder que le nom) |
| 12 | → 0x46EBB4 ⬜ |
| 21 | → 0x46A270 ⬜ |
| 4 | → 0x46A26C ⬜ |
| 4 | → 0x46A268 : drapeaux (bit 0 → 0x46A24C, bit 1 → 0x46A25C/60) ⬜ |
| 0x1D28 | 8 personnages × 933 octets → 0x461D60 (voir plus bas) |
| 200 | → 0x46A2C0 : inventaire de départ, 100 × u16 (nombre de chaque objet) ✅ (copié en 0x4228F2) |
| 4 | → 0x46A388 : or de départ ✅ (0x42291D) |
| 12 | → 0x46A290 : départ, u32 carte, x, y ✅ (Wolf : carte 3, case 5, 3 ; lu en 0x42EA90 et 0x421840) |

Personnage (933 octets) : +0 u32 image dans chara.bmp ✅, +4 u32 présent dans l'équipe au départ ✅ (0x4217FA ; Wolf : seul le n° 7, « Wolfburner »), +8 nom (chaîne terminée par 0) ✅, le reste ⬜.

Ensuite, jusqu'à la fin du fichier, une suite d'entrées :

| Taille | Contenu |
|---|---|
| 4 | u32 numéro d'entrée (index dans un tableau de 0x65 octets par carte) |
| 0x51 | en-tête (voir plus bas) |

Si `type == 2`, c'est une **zone** (sous-région nommée d'une carte, sans données) : on passe à l'entrée suivante.
Sinon, c'est une **carte** :

| Taille | Contenu |
|---|---|
| 4 lignes | noms des 4 planches de tuiles (en général MCHIP0 à MCHIP3) |
| variable | couche 1 : tuiles |
| variable | couche 2 : événements |

En-tête de 0x51 octets :

| Offset | Contenu |
|---|---|
| 0x00 | nom (≈ 0x15 octets, terminé par 0) ✅ |
| 0x15 | u32 ❓ (0, 1 ou 2) |
| 0x19 | u32 type : 0 = carte bornée, 1 = carte qui **boucle** sur ses bords (déplacements et caméra modulo la taille, 0x41D5F2), 2 = zone ✅ |
| 0x1D | 8 octets, souvent FF ⬜ |
| 0x25 | u16 largeur ✅ |
| 0x27 | u16 hauteur ✅ |
| 0x29… | ⬜ (dans les zones : rectangle sur la carte parente ❓) |

**Couche 1 (tuiles)** : on lit des u16 jusqu'à remplir largeur × hauteur cases.
`tuile = v & 0x3FF`, répétée `(v >> 10) + 1` fois.
Numéro de tuile : `planche = tuile >> 8` (index dans les 4 noms), `case = tuile & 0xFF`.

**Couche 2 (événements)** : on lit des u16 jusqu'à couvrir toutes les cases.
Si `v & 0x8000` : sauter `(v & 0x7FFF) + 1` cases vides. Sinon : la case contient l'événement n° `v`
(fichier `eve%05d.dat`), puis on avance d'une case.

## Planches de tuiles ✅

- `mchip0..3.bmp` : 256 × 1024 px en 8 bits, soit 8 colonnes × 32 lignes de tuiles 32×32. Tuile k : `x = (k % 8) * 32`, `y = (k / 8) * 32`.
- `MCHIPn.ATR` : 256 octets, 1 par tuile (chargés en 0x46A604 + n × 0x100). C'est le **type de sol**, de 0 à 13. Un acteur passe sur une tuile si le bit `ATR` du masque de sa classe (champ +0x4A) est à 1 ✅ (0x41D76F). Masques en 0x461D70 :

  | Classe | Masque | ATR praticables |
  |---|---|---|
  | 0 (héros à pied, défaut) | 0x0C8F | 0, 1, 2, 3, 7, 10, 11 |
  | 1 | 0x0481 | 0, 7, 10 |
  | 2 | 0x0004 | 2 |
  | 3 | 0x0030 | 4, 5 |
  | 4 | 0x0060 | 5, 6 |
  | 5 | 0x3DFF | tout sauf 9 |
  | 6 | 0x3FFF | tout |

  Les classes 1 à 6 servent sans doute aux véhicules ❓. Vérifié sur Wolf : le lit du départ a l'ATR 11, les murs autour l'ATR 12.
- Les tuiles de décor sont opaques.

## chara.bmp ✅

- 1024 × 512 px, 64 personnages. Chacun occupe un bloc de 2 colonnes (2 images d'animation) × 4 lignes (directions).
- Personnage c : `x = (c % 16) * 64`, `y = (c / 16) * 128`. Direction d, ligne d : 0 haut, 1 droite, 2 bas, 3 gauche. Image f : `+ f * 32` en x.
- Couleur transparente : RVB (8, 33, 82), le pixel (0,0). Il faut comparer la **couleur**, pas l'index de palette, qui varie d'un BMP à l'autre.

## eveNNNNN.dat (événements)

Le fichier commence par un u32 = 0x88 (taille de l'en-tête), sinon il est refusé.
L'en-tête fait 0x88 octets à partir de l'offset 0 du fichier ; l'objet en mémoire reçoit
les octets 12 à 99 (0x58 octets) à partir de son offset 0x77 (offset objet = offset fichier + 0x6B).
Chaque champ « par page » a 4 valeurs, une par page.

| Offset fichier | Objet | Contenu |
|---|---|---|
| 12 | 0x77 | u8 × 4 : déclenchement : 0 touche d'action, 1 contact ✅ (0x4216AF), 2 automatique ✅ (0x4203A4) |
| 16 | 0x7B | u32 × 4 : conditions de la page ✅ (0x41E083) : bit 0 objet possédé, bit 1 or, bit 2 interrupteur, bit 3 personnages dans l'équipe |
| 32 | 0x8B | u8 × 4 → +0x52 : 25 normal, 26 ⬜, 27 invisible (pas dessiné, ne bouge pas, traverse tout) ✅ |
| 36 | 0x8F | u8 × 4 → +0x3E : plan, 0 sous le héros, 1 à son niveau, 2 au-dessus ✅ (ordre de dessin 0x42E642) |
| 40 | 0x93 | u8 × 4 → +0x22 : déplacement, 0 immobile, 1 s'approche du héros, 2 s'en éloigne, 3 au hasard ✅ (0x41D42D) ; 5 = dirigé au clavier (héros) |
| 44 | 0x97 | u8 × 4 → +0x4E : animation, 18 à 24 (voir « Animation ») ✅ |
| 48 | 0x9B | u8 × 4 → +0x42 : lenteur, nombre de tops par sous-pas (héros : 2) ✅ |
| 52 | 0x9F | u8 × 4 → +0x4A : classe de passage (masques ATR) ✅ |
| 56 | 0xA3 | u16 × 4 : objet de la condition bit 0 ✅ |
| 64 | 0xAB | u8 × 4 : personnages de la condition bit 3 (bit n = personnage n, comparé à 0x46DC28) ✅ |
| 68 | 0xAF | u32 × 4 : or minimum de la condition bit 1 ✅ |
| 84 | 0xBF | u16 × 4 : interrupteur de la condition bit 2 (tableau de bits 0x46DBA8) ✅ |
| 92 | 0xC7 | u16 × 4 : **image de la page** ✅ |
| 100 | 0xCF | 4 pointeurs (déchets mémoire sauvegardés tels quels ; remplacés au chargement par les 4 trajets) |
| 116–135 | | ⬜ |

**Image de la page** ✅ : si `g < 0x100`, personnage `g & 63` de chara.bmp, direction `g >> 6`.
Sinon, tuile `g - 0x100` de la carte, dessinée avec transparence (même couleur clé que chara.bmp).

**Choix de la page** ✅ (0x41E083) : on teste les pages 4, 3, 2 ; la première dont toutes les conditions cochées sont vraies l'emporte, sinon la page 1. Une page sans aucune condition cochée n'est jamais choisie. Conditions : bit 0 nombre de l'objet > 0 (inventaire + objets équipés), bit 1 or ≥ valeur, bit 2 interrupteur activé, bit 3 tous les personnages demandés sont dans l'équipe.

Après l'en-tête (offset 0x88) : 4 chaînes (u8 longueur + octets), le **trajet** de chaque page ✅ (copié en +0x6A en 0x41E1BE, lu en 0x41D239), puis le
**script** de l'événement ⬜ (prochaine grosse étape).

**Trajet** (un octet par ordre) ✅ : 0-3 un pas (haut, droite, bas, gauche), 4-7 se tourner, 8-15 relatif (8 pas dans la direction du héros, 9 à l'opposé, 10 en avant, 11 en arrière ; 12-15 pareil mais se tourner), 16 en avant, 17 attendre un pas, 18-24 change l'animation (+0x4E), 25-27 change la visibilité (+0x52), 28 fin, 29 recommencer, 30-31 repartir à l'envers (31 : en boucle). On y voit des blocs de taille fixe, avec des
restes de mémoire non initialisée, et les textes en clair (ex. « Tu lis : La Maison de Sulayman… »,
« C:\Rpg95\Wolf\Happytown.mid »). Le fichier se termine souvent par l'octet 0x1A.

## Moteur : déplacements ✅ (sauf mention)

Chaque personnage à l'écran (héros, compagnons, événements) est un objet de 0x6E octets (constructeur 0x41C72C).

| Champ | Contenu |
|---|---|
| +0x04 / +0x08 | case x / y |
| +0x0C / +0x10 | case visée |
| +0x18 | n° d'événement (0 pour l'équipe) |
| +0x1A | direction à afficher au prochain dessin (-1 = aucune) |
| +0x1E | direction : 0 haut, 1 droite, 2 bas, 3 gauche |
| +0x22 | type de déplacement (5 = clavier) |
| +0x26 | ordre en cours : 0-3 pas, 4-7 se tourner, 0x11 attendre, -1 rien |
| +0x2A | image : < 0x100 perso de chara.bmp, sinon tuile + 0x100 |
| +0x32 | sous-pas en cours |
| +0x36 / +0x3A | compteur et étape d'animation |
| +0x3E, +0x42, +0x4A, +0x4E, +0x52 | plan, lenteur, classe, animation, visibilité (copiés de la page) |
| +0x46 | compteur de tops |
| +0x56 | délai avant de pouvoir être déclenché |
| +0x5A / +0x5E / +0x62 / +0x66 / +0x6A | trajet : longueur, position, mode (0x1C = pas de trajet), sens (+1/-1), octets |
| +0x6E | événement suivant (liste en 0x461AE8) |
| +0x76 | page active |

- **Horloge** : la boucle avance d'un « top » quand `GetTickCount` a avancé de plus de 20 ms (champ 0x301E, 0x420175). Comme `GetTickCount` avance par paliers de 15,6 ms (Windows NT) ou 55 ms (Windows 95), un top dure en pratique 31 ms ou 55 ms ❓ (le lecteur laisse choisir).
- **Pas** : une case = 4 sous-pas de 8 px (0x461D68 = 4, 0x461D6C = 32 / 4). Un acteur fait un sous-pas tous les `+0x42` tops. Le héros (lenteur 2) parcourt donc une case en 8 tops, soit 250 ms à 31 ms le top.
- **Clavier** (0x41FFEB) : seulement si le héros a le type 5. Ordre de priorité : haut (flèche ou pavé 8), gauche (4), bas (2), droite (6), puis la manette (0x434EEF).
- **Passage** (0x41D55C) : la case visée est refusée si l'ATR de sa tuile n'est pas dans le masque de la classe. Un événement de plan 0 qui a pour image une tuile remplace la tuile de la carte. Si un tel événement a la classe 3 ou 4, la case devient praticable pour les classes 0, 5 et 6, et seulement pour elles. Bloqué : l'acteur se tourne vers la case (ordre 4-7), sauf classes 1, 2 et animations 22, 24. Bord d'une carte bornée : rien ne se passe, l'acteur ne se tourne même pas.
- **Rencontre** (0x41D865) : au 1er sous-pas, si un événement occupe la case visée sur le plan du héros, le héros s'arrête, se tourne, et l'événement est « touché » (0x42166D : déclenché si sa page est en mode contact, et alors les deux se font face). Un événement qui en rencontre un autre à mi-pas fait demi-tour (sans trajet) ou attend (avec trajet). S'il rencontre le héros, il est touché aussi.
- **Déplacement automatique** (0x420914, 0x41D239) : à chaque sous-pas, s'il n'a pas d'ordre en cours, un événement choisit une direction. Approche et fuite : 1 chance sur 3 horizontalement vers le héros (ou à l'opposé), 1 sur 3 verticalement, 1 sur 3 au hasard. Les événements de même lenteur que le héros sont synchronisés sur lui.
- **Caméra** : l'écran montre 20 × 15 cases de 32 px (640 × 480).
  - À l'arrivée sur une carte (0x41F274), l'origine vaut (x − 9, y − 6) : le héros est en colonne 9, ligne 6. Carte bornée : origine ramenée à 0 si elle est négative, sinon à (largeur − 20, hauteur − 15) si elle dépasse (aussi pour une carte plus petite que l'écran). Carte qui boucle : origine modulo la taille.
  - À la fin de chaque pas du héros (0x4224DB), le moteur note dans quelles directions l'écran pourra défiler, selon la place du héros à l'écran (colonne c, ligne l) : haut si l ≤ 7, bas si l ≥ 7, gauche si c ≤ 9, droite si c ≥ 9. Sur une carte bornée, jamais au-delà d'un bord. Au pas suivant, si la direction est permise, l'écran défile de 8 px par sous-pas avec le héros (0x422128), sinon le héros se déplace à l'écran.
  - Conséquence ✅ (capture de l'utilisateur) : après son premier pas vers le bas, le héros passe de la ligne 6 à la ligne 7 et y reste.
- **Dessin** (0x42E642) : plan 0, puis 1, puis 2 ; dans chaque plan, ligne par ligne (case visée dès le 2e sous-pas) ; les événements avant l'équipe, le chef en dernier.
- **Animation** (0x41C973) : à chaque top, le compteur +0x36 avance de 2 (de 9 pour les animations 19 et 20). Au-delà de `lenteur × 10 + 5`, l'étape +0x3A avance (au hasard pour l'animation 21). L'image (colonne de chara.bmp) vaut `étape & 1`. Direction affichée selon +0x4E : 18 celle du pas (marche sur place à l'arrêt), 19 tourne sur soi, 20 tourne dans l'autre sens, 21 direction au hasard, 22 fixe, 23 comme 18 sans changer d'image, 24 fixe sans changer d'image.
- **Équipe** : tous les membres sont dessinés, à la suite du chef (0x42E749). La façon dont les compagnons suivent n'est pas encore lue ❓.
- **Touche d'action** (Entrée, Espace) : pas encore retrouvée dans l'exe ❓. Le lecteur déclenche l'événement placé devant le héros, ou sous lui.

## Installeur (pour mémoire)

- InstallShield 3 : `_SETUP.1` et `_SETUP.LIB` sont des archives `13 5D 65 8C`, compressées en PKWARE DCL implode (`tools/blast.py`, `tools/is3x.py`).
- La vraie configuration (dossiers de destination) se trouve dans `SETUP.INI`, à l'intérieur de `_SETUP.LIB`.
