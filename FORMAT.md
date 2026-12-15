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

Désassemblage utilisé : `objdump -d -M intel --no-show-raw-insn game_engl_123.exe`.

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
| 0x1D28 | 8 personnages × 933 octets (noms, courbes de stats par niveau…) ⬜ |
| 200 | → 0x46A2C0 ⬜ |
| 4 | → 0x46A388 ⬜ |
| 12 | 3 × u32 : départ (Wolf : 3, 5, 3) ❓ carte / x / y, ordre à confirmer |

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
| 0x19 | u32 type : 0 ou 1 = carte (extérieur/intérieur ❓), 2 = zone ✅ |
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
- `MCHIPn.ATR` : 256 octets, 1 par tuile. Valeurs vues : 0, 1, 2, 3, 5, 6, 7, 8, 9, 12. Sans doute la praticabilité ou le type de sol ⬜.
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
| 12 | 0x77 | u8 × 4 : déclenchement ❓ (0 action, 1 contact, 2 automatique ; comparé à 1 et 2 dans le code) |
| 16 | 0x7B | u32 × 4 : drapeaux de condition (bit 0 interrupteur, bit 1 variable/valeur, bit 2, bit 3 objet ❓) |
| 32 | 0x8B | u8 × 4 → obj+0x52 ⬜ (25 par défaut) |
| 36 | 0x8F | u8 × 4 → obj+0x3E ⬜ (0/1) |
| 40 | 0x93 | u8 × 4 → obj+0x22 ⬜ (0/3 ; type de déplacement ?) |
| 44 | 0x97 | u8 × 4 → obj+0x4E ⬜ (24 par défaut, 18 ; vitesse/fréquence ?) |
| 48 | 0x9B | u8 × 4 → obj+0x42 ⬜ (2 par défaut, 5) |
| 52 | 0x9F | u8 × 4 → obj+0x4A ⬜ |
| 56 | 0xA3 | u16 × 4 : interrupteur de condition ❓ |
| 64 | 0xAB | u8 × 4 : condition ❓ |
| 68 | 0xAF | u32 × 4 : valeur de condition ❓ |
| 84 | 0xBF | u16 × 4 : condition ❓ |
| 92 | 0xC7 | u16 × 4 : **image de la page** ✅ |
| 100 | 0xCF | 4 pointeurs (déchets mémoire sauvegardés tels quels) |
| 116–135 | | ⬜ |

**Image de la page** ✅ : si `g < 0x100`, personnage `g & 63` de chara.bmp, direction `g >> 6`.
Sinon, tuile `g - 0x100` de la carte, dessinée avec transparence (même couleur clé que chara.bmp).

Après l'en-tête (offset 0x88) : 4 chaînes (u8 longueur + octets), en général vides, puis le
**script** de l'événement ⬜ (prochaine grosse étape). On y voit des blocs de taille fixe, avec des
restes de mémoire non initialisée, et les textes en clair (ex. « Tu lis : La Maison de Sulayman… »,
« C:\Rpg95\Wolf\Happytown.mid »). Le fichier se termine souvent par l'octet 0x1A.

## Installeur (pour mémoire)

- InstallShield 3 : `_SETUP.1` et `_SETUP.LIB` sont des archives `13 5D 65 8C`, compressées en PKWARE DCL implode (`tools/blast.py`, `tools/is3x.py`).
- La vraie configuration (dossiers de destination) se trouve dans `SETUP.INI`, à l'intérieur de `_SETUP.LIB`.
