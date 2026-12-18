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
| N × (4 + 4 + ligne) | musiques et bruitages système (→ 0x46EB0C) : N = 12 si version ≥ 0.96, sinon 11. Deux u32 a, b (réglages, voir « Son ») puis le nom du fichier ; rôles ✅ : 0 à 6 musiques des cartes (n° dans l'en-tête +0x4A ; Wolf : toutes 0, « No Music »), 7 bruitage du début de combat, 8 musique de combat, 9 victoire, 10 montée de niveau, 11 auberge ; nom (parfois un chemin absolu `C:\RPG95\Wolf\x.mid` : ne garder que le nom) |
| 12 | → 0x46EBB4 : 3 × u32, **transitions système** ✅ : changement de carte (0x41F21E, 0x41F542), début de combat (0x4343F2), fin de combat (0x434534) ; changées par la commande 50 (Wolf : 5, 12, 14) |
| 21 | → 0x46A270 : unité de l'or, code `$U` des messages ✅ (Wolf : « K.p. ») |
| 4 | → 0x46A26C : quantité maximale d'un objet ✅ (Wolf : 99 ; borne de la commande 20) |
| 4 | → 0x46A268 : bits 0-15 durée d'affichage d'un message, en dixièmes de seconde ✅ (Wolf : 20 = 2 s ; 0x430A9B) ; bit 16 → 0x46A24C : **fenêtres transparentes** ✅ (0x41BE56 ; fond noir transparent bordé de blanc, texte blanc ombré ; sinon fenêtres grises à la Windows 95 ; Wolf : oui, d'après les captures de l'utilisateur), bit 17 → 0x46A25C et 0x46A260 : **sauvegarde libre** (option « save without event » de l'éditeur) ✅ (0x41BE81 ; Wolf : non) |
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
| 0x4A | u32 n° de la musique système de la carte (0x4209F7) ✅ |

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
| 116 | | u32 × 4 : nombre de commandes de chaque page ✅ (0x430050) |
| 132 | | u32 : taille de la zone des textes ✅ (0x42FF3F) |

**Image de la page** ✅ : si `g < 0x100`, personnage `g & 63` de chara.bmp, direction `g >> 6`.
Sinon, tuile `g - 0x100` de la carte, dessinée avec transparence (même couleur clé que chara.bmp).

**Choix de la page** ✅ (0x41E083) : on teste les pages 4, 3, 2 ; la première dont toutes les conditions cochées sont vraies l'emporte, sinon la page 1. Une page sans aucune condition cochée n'est jamais choisie. Conditions : bit 0 nombre de l'objet > 0 (inventaire + objets équipés), bit 1 or ≥ valeur, bit 2 interrupteur activé, bit 3 tous les personnages demandés sont dans l'équipe.

Après l'en-tête (offset 0x88), dans l'ordre ✅ (les 727 fichiers de Wolf se lisent jusqu'au dernier octet) :
1. 4 chaînes (u8 longueur + octets) : le **trajet** de chaque page (copié en +0x6A en 0x41E1BE, lu en 0x41D239) ;
2. les **commandes** des 4 pages, 20 octets chacune (nombre par page en +116) ;
3. la **table des textes** (0x42FF3F) : un octet n°, puis le texte terminé par 0, rangé en `+0x11D12[n°]` (0x430258). Un octet 0x1A à la place du n° termine la table, sauf s'il suit le texte n° 0x19 (c'est alors le texte n° 0x1A) et que la taille comptée (n° non compris, chaque texte compte sa longueur + 2) n'a pas atteint la valeur de +132 (dans les 727 fichiers de Wolf, +132 vaut exactement la somme des longueurs + 2, plus 1 ✅ ; `tools/textes.py` réécrit la table en respectant cette règle) ;
4. jusqu'à la fin du fichier, des chaînes (u8 longueur + octets) rangées en `+0xB306[i]` : les **trajets des commandes 33 et 35**.

`eve00000.dat` est le script joué au début de la partie (page 1, sans événement, 0x41FD03) ; `EVE99999.DAT` celui de la fin de partie (page choisie par les conditions, 0x42FBB1 ; Wolf : « Ca en est fini de toi ! » puis commande 30).

## Scripts ✅ (sauf mention)

**Commande** (20 octets) : i32 code, i32 p1, p2, p3, puis u16 **étiquette** (+0x10) et u16 **niveau d'imbrication** (+0x12). Les champs inutilisés contiennent des restes de mémoire. Le code 0 termine la page.

**Boucle** (0x42FB0E) : chaque commande passe par 0x432393 (table de 55 sauts en 0x4323BA), qui rend r :
- r > 0 : on avance jusqu'à la commande 12 dont l'étiquette vaut r, et on reprend après elle (choix) ;
- r = -1 : on avance jusqu'à la commande 3 dont le niveau vaut le niveau de la commande courante moins 1 (fin d'une branche) ;
- 33 (trajet du héros) et 35 (trajet de l'événement) suspendent le script jusqu'à la fin du trajet, sauf si la commande suivante est l'autre des deux (0x42FD35) ; reprise en 0x41FFD1 (héros) et 0x4209C5 (événement, position gardée en +0x72) ;
- après une téléportation (5), l'événement n'est plus connu du script (0x42FE26).
À la fin, l'événement reçoit +0x56 = -1 si sa page est automatique (il ne rejoue pas avant un changement de page), 10 sinon (0x42FEB1).

**Déclenchement** :
- touche d'action (0x421279, Entrée ou Espace, 0x41FE97 ; pas pendant un trajet imposé) : héros immobile, classe ≠ 5, 6. On cherche, dans l'ordre, l'événement au niveau du héros sur la case devant lui, puis (si cette case a l'ATR 13, un comptoir) deux cases devant, puis celui au-dessus du héros sur sa case, puis celui en dessous. **Le type de déclenchement de la page n'est pas vérifié.** Refusé si +0x56 > 0 ou si son script attend (+0x72 > 0). Les deux se font face s'ils sont au même niveau ;
- arrivée sur une case (0x420481, même fonction avec 1) : seulement au-dessus puis en dessous du héros, et seulement une page « contact » (portes, escaliers) ;
- contact en marchant contre un événement de son niveau (0x41D865 → 0x42166D) : page « contact », +0x56 = 0 ;
- automatique (0x420390) : page « automatique », +0x56 = 0, et l'événement dessiné à l'écran (+0x14, mis à 1 en 0x41D1D3).

**Codes** (paramètres p1, p2, p3 ; « tirage » = valeur au hasard entre p1 et p2 si p1 < p2, sinon p1, 0x43217C) :

| Code | Rôle |
|---|---|
| 0 | fin |
| 1 | message (0x4308C7) : texte n° p1. Fenêtre de 456 × 92, centrée, en y = 360 si p2 bit 1, sinon y = 32. Attente : `$Wnn` s'il y en a un ; aucune si la commande suivante est un choix ; touche seule si p2 bit 0 ; sinon durée du .RPG (0x46A268), la touche abrège. Le moteur est arrêté pendant l'attente (0x428135) |
| 2 | choix (0x430ABA) : libellés séparés par des virgules dans le texte p1, p2 libellés ; renvoie l'octet `(p3 >> 8 × (3 − n°)) & 0xFF` (étiquette de la branche) ; fenêtre 0x42DD9B(x = −1 centrée, y = 100, largeur 140 au moins + 16, …) comme l'écran d'accueil (capture : 156 px) |
| 3 | fin de bloc (rien) |
| 4 | combat contre un groupe tiré entre p1 et p2 (0x434332) ⬜ |
| 5 | téléportation (0x41F179) : carte p1, case p2, p3 |
| 6 | musique, fichier = texte p1, réglages p2, p3 (0x4326A2 → 0x42F898), voir « Son » ✅ |
| 10 | or : tirage ajouté (p3 ≠ 0) ou affecté, borné à 0..100 000 000 ; revoit les pages (0x46DBA4) |
| 11 | EXP (0x432A0B) ✅ : tirage entre p1 et p2, ajouté (p3 bit 0) ou affecté, borné à 0..100 000 ; membre = p3 >> 1 (0 = toute l'équipe, sinon le personnage (p3 >> 1) − 1, cherché dans les 8 fiches par 0x43585D, même hors de l'équipe). Le niveau n'est revu qu'à la victoire suivante |
| 14 | vidéo AVI (0x432754 → 0x435377) ✅ : fichier = texte p1, joué par MCI (fenêtre 0x41A557, placée par 0x41A781) ; rien si le fichier manque. p2 : bit 0 agrandie à l'écran en gardant les proportions, bit 2 écran noir (palette vers le noir avant, retour en fondu après), bits 4-7 position (colonne = n % 3, ligne = n / 3 : bord + 24, centre, autre bord − 24). Musique mise de côté puis reprise ; la touche d'action arrête la vidéo (0x42F547) |
| 12 | étiquette : y arriver en fin de branche rend -1 |
| 13 | attente de p1 dixièmes de seconde, la touche abrège (0x428135) |
| 15 | interrupteur p1 := p2 (s'il change ; revoit les pages) |
| 16, 17 | PV (0x43289B), PM (0x432971) ✅ : membre et tirage comme pour 11 (sur 16 bits signés), bornés à 0..max ; des PV à 0 effacent les états |
| 18 | apprendre la magie n° p2 (0x4327F8) ✅ : niveau d'apprentissage := 1 ; p1 = 0 toute l'équipe, sinon le personnage p1 − 1 |
| 19 | niveau (0x43284C → 0x42D216) ✅ : membre et tirage comme pour 11, borné à 1..100 ; s'il monte, EXP := 10 × (niveau − 1)², sinon EXP inchangée ; caractéristiques lues dans les tables du .RPG ; PV max = 10 × défense + hasard(0-4) et PM max = 10 × (intelligence − 1) + hasard(0-4) si leur caractéristique change ; PV et PM ramenés au max ; ni message ni musique |
| 22 | état (0x432A8F → 0x42C03C) ✅ : p1 = 0 toute l'équipe, sinon le personnage p1 − 1 ; p2 = 0 guérit tout, 1 poison, 2 paralysie, 3 inconscient (PV 0) ; sans effet sur un inconscient |
| 20 | objet p3 >> 1 : tirage entre p1 et p2 (u16) ajouté (p3 bit 0) ou affecté, borné à 0..0x46A26C ; revoit les pages |
| 21 | bruitage, fichier = texte p1, réglages p2, p3 (0x430C07), voir « Son » ✅ |
| 32 | musique système de la carte en cours (en-tête +0x4A, 0x43273C → 0x4209F7) ✅ |
| 49 | musique système n° (p3 >> 8) & 0xFF := texte p1, réglages p2, p3 (0x4326BD) ✅ |
| 26 | image (0x430EC0), fichier = texte p1. p2 : bit 0 ramenée à l'écran (forcé si plus grande que 640 × 480), bit 1 garde les proportions et transparence, bit 2 écran noir dessous, bits 4-7 position (colonne = n % 3, ligne = n / 3 : bord + 20, centre, autre bord − 20 ; 0x430DA3, hauteur 0x430E28 ❓), bits 16+ effet ⬜ |
| 23 | équipe (0x425B21) : p1 = personnages (un bit chacun), p2 = 0 ajouter, 1 retirer, 2 remplacer ; ordre gardé, nouveaux à la suite par n° ; équipe vide refusée ; tous replacés sur le chef ✅ |
| 24 | soins (0x432AE9) : PV et PM + (100 − 25 × p2) % du maximum, bornés ; p1 = 0 toute l'équipe, sinon le personnage p1 − 1, même hors de l'équipe (0x43585D) ; états inchangés ✅ |
| 27 | auberge (0x431583), voir « Auberge et magasin » ✅ |
| 28 | magasin (0x4318F5), voir « Auberge et magasin » ✅ |
| 29 | effet d'écran n° p1, couleur p2 (0x4320CB), voir « Effets d'écran » |
| 30 | fin de la partie (0x432EE7) : musique arrêtée (0x42F860), palette vers le noir (0x432042(5)), jeu + 0xB86E, + 0x86, + 0x8A := 1, comme « Exit » du menu System (0x427687) : la boucle de jeu se termine (transition 0 vers le noir, message 0x404 à la fenêtre). Le lecteur revient alors à l'écran d'accueil ✅ |
| 31 | retour à la carte après une image, transition n° p1 (0x431455), voir « Écran » |
| 33, 35 | trajet n° p1 (chaînes de fin de fichier) imposé au héros (33) ou à l'événement (35) ; les codes de visibilité en tête sont appliqués tout de suite (0x41D1F2) |
| 46 | mot +0x3EE := p1 (0x4324BC) ✅ : 1 interdit la téléportation magique ; le menu (0x433682) affiche alors STRINGS[96] « Tu ne puet utiliser cet objet ici. », comme à bord d'un véhicule ; sans champ mémorisé : STRINGS[97] « Il n'y a nul part où aller. ». Seul usage de +0x3EE dans l'exe ; Wolf ne s'en sert pas |
| 36, 37, 38, 39 | blocage 0x46DC2C := 2, 3 (et 0x461D8C := n° de l'événement, jamais relu), 1, 0. 2 et 3 : le joueur ne peut ni marcher (0x41FFF8), ni agir (0x41FE7C), ni cliquer (0x42F2FD), même entre deux scripts ✅ ; 1 (aussi à la montée dans un véhicule, 0x432560, 0x420D0A) : seuls les acteurs au drapeau +0x72 bougent et s'animent (0x420929, 0x42E69D) ⬜ ; 0 au début d'une partie (0x41F92A) et à la descente d'un véhicule ; gardé dans les sauvegardes. Wolf : 36 au début d'une scène, 39 à la fin ✅ |
| 40 | apparence de l'équipe : p2 (< 0x100 : personnage p2 & 63 ; sinon tuile) |
| 41, 43 | lenteur de l'équipe (41) ou de l'événement (43) : tirage ajouté (p3 bit 0) ou affecté, bornée à 1..20 |
| 42 | apparence de l'événement : p2 |
| 44 | type de déplacement de l'événement := p1 |
| 47, 48 | monter dans le véhicule de l'événement du script (0x43250A) / en descendre (0x4324CC) ; le script est suspendu jusqu'à la fin de la manœuvre, et s'arrête si la descente est impossible. Voir « Véhicules » ✅ |
| 50 | transition système p1 := p2 (0x46EBB4) |
| 51 | apparence de l'équipe : celle des personnages |
| 52 | p1 = 11 / 12 : sauvegarde libre interdite / permise (0x46A260 := 0 / 1) ✅ ; sinon boîte « Save game » (0x4247E5) |
| 53 | classe de passage de l'équipe := p1 |
| 34 | zone de la magie de fuite := p1 (jeu + 0x3F0, 0x43249D) ✅ |
| 45 | champs magiques (jeu + 0x326, 100 × u16, 0x4322AA) ✅ : p2 = 0 → la zone p1 est retirée, les suivantes remontent ; sinon, si la carte p1 est une zone et n'y est pas, elle est ajoutée à la fin. Wolf n'utilise ni 34 ni 45. |
| 54 | oublie les véhicules de la table, sauf celui où l'on est (0x435B9B) ✅, puis continue dans le cas 34 : zone de la magie de fuite := p1 |
| 7, 8, 9, 25 | sans effet (0x433005) ✅ |

Fin de script (0x42FF0F, 0x42070D) ✅ : si toute l'équipe est hors de combat (0x43575A), c'est la défaite (EVE99999.DAT).

**Codes `$` des messages** (0x43051B) : `$$` dollar, `$0` nom du chef d'équipe, `$1`…`$8` nom du personnage, `$G` or, `$U` unité de l'or, `$R` retour à la ligne, `$Wnn` attente de nn dixièmes de seconde (0 = touche), `$Sn` et `$N` mots japonais selon la taille de l'équipe ; tout autre code est supprimé.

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
- **Équipe** : tous les membres sont dessinés, à la suite du chef (0x42E749). Compagnons ✅ : quand le héros commence un pas (sous-pas = 1, 0x420200), sa direction (+0x26) entre en tête d'un historique de 8 (0x32C2, 0x420F03) ; puis chaque membre n° i, du dernier au 2e, reçoit la direction n° i de l'historique (0x420F2D → 0x41D55C, sans test de passage) et avance en même temps que le héros. Historique remis à -1 à chaque changement de carte (0x41F3AC).

## Écran et transitions ✅ (sauf mention)

**État de l'écran** (+0x2FFA) : -1 début de partie (noir), -2 début avec une image, 0 carte, 1 image sur la carte, 2 image sur fond noir, 3 noir, carte à révéler.
- Téléportation (0x41F208) : sauf en -1 et 3, l'écran passe au noir avec la transition « carte » ; état 3.
- Fin d'un script (0x42FF1D → 0x41F4CD) : si l'état n'est pas 0, la carte est redessinée et révélée avec la transition « carte » ; état 0. C'est aussi ce qui montre la carte après le script de départ.
- Image (commande 26) : apparaît avec l'effet `p2 >> 16` dans son rectangle (0x4313A1) ; bit 3 de p2 : attendre la touche ; états 0 → 1, -1 → -2, avec le bit 2 (fond noir) > 0 → 2.
- Commande 31 : -1 rien ; -2 vers le noir ; 1 de l'image à la carte, état 0 ; 2 vers le noir puis carte révélée ; sinon vers le noir, état 3.

**Transitions** (0x4177D9 vers le noir ou vers l'image préparée, effets dans 0x418050 ; noms de l'éditeur). Les attentes sont actives sur GetTickCount (0x41C70E) et durent donc un nombre entier de pas d'horloge :

| N° | Nom | Déroulement |
|---|---|---|
| 0 | Instant | copie d'un coup |
| 1 | RandmBlockA | blocs de 8 px dans un ordre au hasard, sans attente |
| 2, 3 | RandmBlckDwn, RandmBlockUp | idem, ordre de haut en bas (3 : de bas en haut) mélangé localement (échange avec un bloc jusqu'à 8 lignes plus loin) |
| 4 | RandmBlockB | 64 étapes de 5 ms : dans chaque carré de 64 px, le bloc de 8 px d'un ordre tiré au hasard |
| 5, 6 | HorzBlind, VertBlind | 16 étapes de 60 ms : une ligne (colonne) de pixels par bande de 16 |
| 7 | HrzStrpe | une rangée de 8 px sur deux, du haut et du bas à la fois, 30 ms |
| 8, 9 | VrtStrpe1, 2 | les colonnes de 8 px paires de gauche à droite, puis les impaires (9 : de droite à gauche), 10 ms |
| 10 | BigWhirl | spirale de 10 × 10 cases depuis la case (4, 4), 3 ms par case |
| 11 | SmlWhirl | spirale de cases de 8 px dans chaque carré de 64 px, sans attente ❓ (lu en partie) |
| 12 | Quad | rectangle centré qui grandit en 16 étapes de 40 ms |
| 13 | Msaic | image réduite (petit côté 8 px) puis agrandie, ×1,5 par étape de 2 ms jusqu'à la moitié de l'écran, puis nette |
| 14 | Fade In/Out | palette vers le noir en 5 étapes puis vers la nouvelle en 8 (0x419A79, 0x419FDF) ; en 256 couleurs, étapes doublées et 30 ms chacune ❓ (mode d'affichage supposé) |

Les effets sans attente dépendaient de la vitesse de la machine : le lecteur leur donne une cadence fixe ❓.

## Effets d'écran (commande 29) ✅ (sauf mention)

0x4320CB ferme la fenêtre de message, puis appelle 0x419AB7(écran, p1, couleur, mémoriser = 1) ; si l'écran est noir (état 3), l'effet devient 4 (0x41A28B).
**Couleur** : les 4 octets de p2. Octets 0, 1, 2 = pourcentages R, V, B (100 = inchangé). Seules les entrées 10 à 245 de la palette sont recalculées, à partir de la palette d'origine (+0) :
- octet 3 nul : composante < 100 → `v × c / 100` ; sinon `v + (255 − v) × (c − 100) / 100` ;
- octet 3 non nul : gris, `l = (R × 1,2 + V × 1,5 + B) / 3` (constantes 0x419FC7, 0x419FCF, 0x419FD3), puis `min(255, l × (c × 255 / 200) / 255)` par composante.

| p1 | Effet (code de 0x419AB7) |
|---|---|
| -1 | nouvelle palette mémorisée (+0x400) sans être affichée |
| 0, 1 | p1 + 1 éclairs : la nouvelle palette 20 ms, la palette en cours 20 ms (seulement si elles diffèrent) |
| 2, 3 | tremblement : 4 images de 70 ms, décalage x = +A, −A, +A, 0 et y au hasard dans [−A, A[, A = 8 (2) ou 16 (3) ; les bords non recouverts gardent l'image précédente (0x416F1E) |
| 4 | changement immédiat |
| 5, 7 | changement en fondu, 5 étapes (0x419FDF : `(fin − début) / n` ajouté à chaque étape ; en 256 couleurs, n doublé et 30 ms par étape) |
| 6 | éclair en fondu : vers la couleur en 3 étapes, puis retour immédiat à la palette en cours |

Les noms de l'éditeur (Flash1, Flash2, Flash3, Tremor, Quake, —, InstantPalChang, FastPalChange, DelyedPalChng) ne suivent pas cet ordre ❓. Wolf : effet 6 à 150 % pour les éclairs de l'orage (événement 68), effet 3 (événement 61).
Seuls les effets 4, 5 et 7 mémorisent leur couleur (0x419F55 → 0x419FA9 ; les éclairs, le tremblement et -1 sautent directement à la fin) ✅. La couleur est mémorisée (+0x800) et remise d'un coup à chaque rechargement de la palette (0x4352A6(1) : retour à la carte après une image sur fond noir, fin de combat, etc.).

**Vérifié sur une vidéo du jeu original (intro de Wolf, 30 i/s)** : chaque éclair (effet 6, 150 %) monte par pas de `(fin − début) / 6` toutes les ~33 ms (sol de la carte 16 : 136 → 146 → 155 → 164 → 172 → 184), puis revient d'un coup ; le noir autour de la carte ne bouge pas (entrée 1 de la palette, hors 10–245).

## Palette de l'écran ✅

Le jeu affiche en 256 couleurs. La palette de l'écran est celle de **CHARA.BMP** (0x4352A6 → 0x41752E, chemin `%s\CHARA.BMP` ; `BG01.BMP` en combat, quand +0xB79E ≠ 0). Les tuiles mchip et les personnages prennent l'entrée la plus proche : sur la vidéo, le sol (185,165,141 dans mchip) s'affiche en (173,165,140) = entrée 85, le mur (221,203,179) en (214,198,173) = entrée 94. La mesure « la plus proche » (distance RVB au carré dans le lecteur) n'est pas vérifiée ❓ (égalités possibles).
- Images de la commande 26 : copiées par Windows dans une surface au format de l'écran (0x41703B → 0x4170CD, DDSCAPS 0x840 → 0x4171E9). Sur un Windows en couleurs réelles, elles gardent leurs couleurs (vérifié par l'utilisateur : textes turquoise de l'intro de Wolf, que la palette de CHARA.BMP rendrait bleu clair, entrée 48) ; en vrai 256 couleurs, elles prendraient sans doute les entrées les plus proches ❓. Le lecteur ne les convertit pas.
- Image avec le bit 2 (fond noir, 0x430FD7) : palette vers le noir en fondu (0x432042(5)) si l'écran était en état 0 ou 1, écran effacé, puis **la palette de l'image** est chargée telle quelle (0x41752E(…, 1)). Au retour à la carte (états 2 et -2 dans 0x41F4CD, ou commande 31 en état 2), fondu vers le noir puis palette de CHARA.BMP rechargée et teinte mémorisée remise (0x4352A6(1)).
- Téléportation : la nouvelle carte est révélée à la fin de la téléportation elle-même (0x41F4B3), sauf si aucune carte n'était chargée (0x46A5E4 = -1, début de partie).
- Transition « carte » de Wolf (n° 5, store horizontal) visible sur la vidéo : une ligne sur 16 toutes les ~60 ms (y = 160 puis y = 340 quatre étapes plus tard).
- Orage de l'intro avec le son (intro.mp4) ✅ : Thunder.wav démarre avec l'éclair, dont le sommet arrive ~0,15 s après le début du son (11,25 → 11,40 s), et le second éclair suit le premier de 1,67 s (lecteur : 1,66 s) ; plus loin, l'éclair qui précède Thunder2.wav a son sommet juste avant le son (22,03 / 22,00 s), le bruitage étant joué après l'effet. Même enchaînement dans le lecteur.
Autres appels : 0x432042 (palette vers le noir, utilisé au retour à la carte depuis l'état 2 / -2), 0x431818 (retour à 100 % en fondu après l'auberge), 0x42CA01 (éclair rouge en combat).
- **Touche d'action** (Entrée, Espace) : 0x421279, voir « Scripts ».

## Données du menu et des combats (étape 3, en cours)

Fichiers du dossier du jeu, chargés au démarrage :

| Fichier | Contenu | Lu par |
|---|---|---|
| STRINGS.DAT | 150 lignes de texte (fgets 256) → table 0x46A38C ; défauts japonais en 0x461E7C si absent ✅ | 0x41C420 |
| ITEM.DAT | 100 objets × 28 octets → [jeu + 0x325E] ✅ | 0x42E560 |
| MAGIC.DAT | 100 magies × 28 octets → [jeu + 0x3262] ✅ | 0x42E560 |
| CHARA.DAT | 100 monstres × 0xB8 octets → jeu + 0xB8FA ✅ (contenu ⬜) | 0x42E560 |
| EPARTY.DAT, MONSTPIC.DAT | groupes de monstres, images des monstres ⬜ | |

**STRINGS.DAT** (Wolf, en français) : 0-4 rubriques du menu (Objets, Magie, Equipement, Status, Ordre), 5-7 commandes de combat (Attaque, Fuite, Auto Battle), 10-14 emplacements d'équipement (Arme, Armure, Bouclier, Tête, Accessoire), 20-26 états (Normal, Empoisonné, Paralysé, Muet, Confus, Endormi, Inconscient), puis les phrases des combats. Les lignes « 未使用 » sont inutilisées.

**Objet** (28 octets) : u16 prix, u16 type, u16 valeur, u16 personnages qui peuvent le porter (bit n = personnage n), nom (20 octets) ✅.
Types : 0 arme, 1 armure, 2 bouclier, 3 tête, 4 accessoire (= emplacement d'équipement, 0x42D11A) ✅ ; 5 objet sans effet ✅ ; effets hors combat (0x4283B1 → 0x4285E3) ✅ : 6 PV + valeur (bornés au max), 7 PM + valeur, 8 guérit le poison (bit 0 de l'état), 9 autres états (0x429B7B ⬜), 10 réveille un inconscient avec PV max × valeur % (au moins 1), 11 à 17 : + valeur à PV max, PM max, force, défense, intelligence, vitesse, chance ; ≥ 18 lance la magie n° type − 18 (parchemins), sans effet hors combat pour les magies d'attaque.
Utilisation (0x4283B1) : message bref « nom objet STRINGS[121] » (0,5 s), puis type ≤ 5 → STRINGS[64], l'objet n'est pas consommé ; sinon l'objet est consommé et l'effet s'applique (« %s's Hp Up!!! », ou nom + STRINGS[67] si rien n'a changé, STRINGS[66] sur un inconscient).

**Magie** (28 octets) : u16 type, u16 n° d'animation (combats, jeu + 0x4FA + n° × 100), u16 coût en PM, u16 puissance, nom (20 octets) ✅.

Lancer une magie (0x428A9C ; types par la table de sauts 0x428EE3) ✅ :
- sauf si elle vient d'un objet (dernier argument 1) : message « lanceur magie STRINGS[60] », puis muet (état bit 2) → STRINGS[61], PM insuffisants → STRINGS[62], sinon PM − coût ;
- cible inconsciente et type ≠ 16 → STRINGS[66] ; types 1 et 12 (toute l'équipe) : test par membre ;
- montant (0x428E09) : puissance × efficacité / 100 (efficacité = octet +0x41 + n° de la magie de la cible, 100 partout dans Wolf ; pour les attaques sur l'équipe, moins la valeur +4 de la cible), puis ± d au hasard avec d = max(1, montant / 5) ; montant ≤ 0 → nom + STRINGS[65] (sauf types 2-7, 14, 15) ;
- 11 PV d'un allié (« %s got some Hp! », nom + STRINGS[67] si déjà au max), 12 PV de toute l'équipe (message de l'exe : « %s got some Mp! »), 13 PM d'un allié (« %s Mp is Max!!! »), 14 poison (réussite si hasard % 100 < efficacité), 15 paralysie, mutisme, confusion, sommeil (bits 1-4, 0x429B7B : STRINGS 35, 38, 41, 44, message de 1 s), 16 réveil (PV = PV max × min(puissance, 100) % + hasard(−3..3), borné à 1..max ; échec : STRINGS[47] + nom + STRINGS[48]), 20 téléportation vers une zone (carte de type 2, 0x43475F : carte mère +0x29, x +0x35, y +0x39, son wibble.wav, transition 13) parmi les « champs magiques » mémorisés (jeu + 0x326 ⬜), 21 fuite vers la zone mémorisée en jeu + 0x3F0 (commande 34) ; échec (zone invalide, véhicule) → STRINGS[64].
- Hors combat, les types 0-10 et 17-19 ne font rien (STRINGS[64]) ; les parchemins (objets de type ≥ 18) lancent la magie n° type − 18 sans coût.
- Messages : la table des pointeurs STRINGS est en 0x46A38C ✅ (0x46A40C = n° 32, 0x46A490 = n° 65 « Il n'y pas eu d'effet. » pour une cible inconsciente, 0x46A494 = n° 66 « Pas d'effet! » pour un effet nul ou raté, 0x46A498 = n° 67).
- Téléportation : le menu affiche les champs magiques mémorisés, 10 par page (0x42713E), et passe le n° de la zone choisie comme cible. Le saut (0x43475F) exige une zone (type 2, n° ≤ 500) dont la carte mère est de type 0 ou 1 et contient la case d'arrivée, hors véhicule (jeu + 0x1DE) ; il joue wibble.wav, ferme le menu (0x4276AA), puis téléporte (0x41F179) avec la transition système n° 0 remplacée par 13 le temps du saut.
- Objet de type 9 (0x4287A6) : appelle directement 0x429B7B (guérison des états 1 à 4), sans tirage.

**Personnage** (933 octets dans le .RPG), copié au début de la partie dans une fiche de 0xB8 octets (jeu + 0x1083E, 0x4225FA) ✅ :

| .RPG | Fiche | Contenu |
|---|---|---|
| +0x1C | +0x00 | niveau ; EXP de départ = (niveau − 1)² × 10 (+0x1E) |
| +0x20 | +0x02, +0x06 | PV, PV max |
| +0x24 | +0x0A, +0x0C | PM, PM max |
| +0x28 | +0x0E | défense de base |
| +0x2C | +0x10 | force (« Pw ») |
| +0x30 | +0x14 | intelligence |
| +0x34 | +0x12 | vitesse |
| +0x38 | +0x16 | chance (« Lu ») |
| +0x3C, +0x40 | +0x1A, +0x18 | attaque et défense affichées (vérifié sur Wolf : égales au calcul de 0x42D11A) |
| +0x44 … +0x237 | | 5 tables de 100 octets, valeur par niveau (index niveau − 1) : force, défense, intelligence, vitesse, chance (0x42D498, passage de niveau) |
| +0x2D8 | jeu + 0x10E02 + n° × 5 | équipement : arme, armure, bouclier, tête, accessoire (FF = rien) |
| +0x2DD | jeu + 0x10E2A + n° × 100 | niveau où chaque magie est apprise (0 = jamais) ; connue si 0 < valeur ≤ niveau (0x426CD5) |
| +0x341 | +0x41 | 100 octets (100 partout dans Wolf) ⬜ |
| | +0x28 | états (bit 0 poison…) ; +0x2C nom ; +0xAF n° du personnage |

Attaque = force + valeur de l'arme ; défense = défense de base + armure + bouclier + tête (l'accessoire ne compte pas) ; bornées à 9999 (0x42D11A) ✅.
Passage de niveau (0x42D498) : niveau atteint quand EXP ≥ (niveau − 1)² × 10 ; chaque caractéristique reçoit la différence entre les tables ; PV max = défense × 10 + hasard(0-4), PM max = (intelligence − 1) × 10 + hasard(0-4).
Status (0x42539C) : « Level Up » = niveau² × 10 − EXP (« ----- » au niveau 100).
Nombre d'un objet pour les conditions de page (0x41F00D) : inventaire + objets portés par les membres de l'équipe ✅.

**Menu** : touche Échap (0x42EFB6 → drapeau +0xB872, hors combat et sans fenêtre ouverte) ; ouvert par la boucle principale (0x41FDCB → 0x42DBA9). Fenêtre de liste (0x41072B, au style de l'option « fenêtres transparentes ») en (40, 110) : STRINGS 0-4 puis « System » (0x423709(3)) ; « Ordre » est masqué avec un seul personnage ✅. Disposition des fenêtres relevée sur les captures du jeu original : message bref (0x42B2F1) dans la fenêtre de message du bas ; « rien à afficher » (STRINGS 90, 91, 94) dans une fenêtre d'une ligne en (100, 126) qui déborde à droite, effacée au bout de 2 s (observé) ; on ne peut pas déséquiper, seulement remplacer ; choix du personnage (avec « MP x / y » pour Magie), emplacements STRINGS 10-14, listes d'objets de 8 lignes avec « (nombre) », « ( page /pages ) » et boutons << >>, fenêtre Status 477 × 229.
System (0x423709(4)) : Save Game, Load Game, Screen Mode, Version, Exit. « Save Game » est grisé (0x41502B) si la sauvegarde libre n'est pas permise (0x46A260 = 0) ou pendant un trajet imposé au héros (+0x62 ≠ 0x1C) (0x427565) ✅. 0x46A260 reprend la valeur de l'option du projet (0x46A25C) au début de chaque partie (0x41F967) ; il n'est pas dans les .sav.

**Écrans de démarrage** (0x41F983) ✅ : au lancement, avant l'accueil, l'exe montre ses propres ressources RT_BITMAP n° 1 (logo ASCII, 293 × 149, 8 bits) puis n° 2 (logo RPG Maker 95, 231 × 185, 8 bits compressé RLE8), par la même fonction que `title.bmp` (0x434A5C(0), (1) ; (2) = title.bmp) : écran effacé en noir, image centrée avec sa propre palette (0x4175B8). Chacune reste 3 s (0x428135(30) : la touche abrège) ; palette vers le noir après la première (0x432042(5)) ; écran effacé après la seconde (0x41FA50). Ils ne repassent pas ensuite : un chargement annulé revient à 0x41FA98, après les logos ; « Exit » quitte le programme. Le lecteur lit ces bitmaps dans l'exe présent dans le dossier du jeu (`RPG95.exeBitmaps`) et les saute s'il n'y en a pas ; il ne les remontre pas quand il revient à l'accueil après Exit ou une fin de partie.

**Écran d'accueil** (0x41FA96) ✅ : `title.bmp` du dossier du jeu, centré, avec sa propre palette (0x434A5C(2)) ; choix « Nouveau / Charger » (0x42DD9B, x = −1 : centré) dont le haut est à 3/4 de l'image (haut + h − h/4, 0x434DFD), ou y = 250 sans image. Nouveau : fondu au noir puis début de partie ; Charger : boîte « Ouvrir » (0x424957), retour à l'accueil si elle est annulée.

**Sauvegarde** : menu System → Save Game, ou commande 52 avec p1 ∉ {11, 12} (0x432F43) → boîte « Save game » de Windows (0x4247E5, `*.sav`) → écriture 0x424576. Wolf a 8 points de sauvegarde (p1 = 0).

Fichier .sav de l'original (0x424576) ✅, vérifié sur une sauvegarde de Wolf (7 367 octets, lue jusqu'au dernier octet) : c'est une copie brute de structures du moteur. Les événements de la carte n'y sont pas : ils repartent de leur état initial au chargement.

| Taille | Source | Contenu |
|---|---|---|
| 30 | 0x461D90 | « RPGMakr95 » (le chargement refuse un autre en-tête : « This is an old save game ») |
| 5 | 0x461DAE | version « 1.23 » |
| 4 | 0x46A5E4 | n° de la carte |
| 100 | [jeu + 0xB496] | table des 10 véhicules : u16 n° de l'événement, u32 carte, u32 objet ✅ |
| 4 | jeu + 0x1DE | à bord d'un véhicule (commandes 47, 48) ✅ |
| variable | objets des véhicules | pour chaque n° non nul (0x424C90) : l'acteur écrit tel quel de +0x04 à +0x6D (0x41C8B9 ; suivi du trajet en cours, +0x5A octets, si +0x6A n'est pas nul), puis +0x72 (4), page +0x76 (1), +0x77 … +0xCE (88 octets) et 4 textes (longueur sur un octet) (0x41DD6E). À bord, le 1er est le véhicule mené (0x424DC5) ❓ non vérifié sur un fichier |
| 16 | jeu + 0xB76E | u32 compagnons affichés, u32 taille de l'équipe (+0xB772), puis n° des personnages de l'équipe, un octet chacun (+0xB776) |
| 0x370 | [jeu + 0x3036] | 8 acteurs de 0x6E octets (structure « Moteur : déplacements »), un par personnage, dans l'ordre du .RPG ; celui du 1er membre de l'équipe porte la position (+4, +8) et la direction (+0x1E) du héros |
| 0x1140 | jeu + 0x1080E | +0x30 : 8 fiches de 0xB8 octets, l'équipe d'abord, n° du personnage en +0xAF ; +0x5F4 (jeu + 0x10E02) : équipement, 5 octets par n° de personnage ; +0x61C (jeu + 0x10E2A) : niveaux d'apprentissage des magies, 100 octets par n° |
| 200 | [jeu + 0x10DFE] | inventaire (100 × u16) |
| 4 | jeu + 0x11176 | or |
| 128 | 0x46DBA8 | interrupteurs (bit n & 7 de l'octet n >> 3) |
| 12 × (12 + ligne) | 0x46EB0C | 12 blocs de 12 octets (pointeur, a, b), chacun suivi d'un nom de fichier et d'un saut de ligne : musiques et bruitages système (« No Music », NOSOUND.WAV, wbattla1.mid…) ✅ |
| 12 + ligne | 0x46EB9C | idem : musique en cours (Wolf : Happytown.mid) ✅, rejouée au chargement |
| 12 | 0x46EBB4 | transitions système |
| 4 | [0x46EBC8] + 0x800 | teinte de l'écran (commande 29) |
| 0x400 | palette | 256 couleurs de l'écran |
| 0xCA | jeu + 0x326 | 100 champs magiques (u16), puis le mot +0x3EE (commande 46) |
| 2 | jeu + 0x3F0 | zone de la fuite (commande 34) |
| 4 | 0x46DC2C | commandes 36 à 39 |

Le lecteur lit ces fichiers et les convertit dans son propre état (à bord d'un véhicule : lu d'après l'exe, sans fichier pour le vérifier ❓).
Le lecteur écrit son propre format (JSON « lecteur-web-rpg95 », extension .sav) avec ces informations, dans un fichier ou dans un des quatre emplacements gardés par le navigateur (ajout du lecteur).

**Écriture au format de l'original** (`writeOriginalSave`), au choix au moment d'enregistrer un fichier. Comparée à une sauvegarde de Wolf relue puis réécrite : identique, sauf des valeurs que le chargement refait (positions de l'équipe, 0x41F34D ; compteurs d'animation ; pointeurs) et les noms de musique, écrits sans dossier (l'exe le retire et cherche dans le dossier du jeu, 0x434890 ✅). Chargement confirmé dans le jeu original par l'utilisateur ✅ ; véhicules : d'après l'exe seulement ❓. À savoir :
- les pointeurs valent 0, car le chargement les remplace tous, sauf l'adresse de la table des méthodes des 8 acteurs de l'équipe (début de chaque objet de 0x6E octets), relue telle quelle : 0x465050 dans game.exe, game_engl_123.exe et Wolfdemo2.exe ✅ ;
- la palette est reprise telle quelle à l'écran (0x41747F) : c'est celle de chara.bmp avec la teinte appliquée, sauf les entrées 0-9 et 246-255 ; 4e octet = 4 ✅ ;
- jeu + 0x1081A (bloc 0x1140, +0x0C) : nombre de combattants, 4 au plus (0x425FBA) ✅ ;
- au chargement, les niveaux d'apprentissage des magies sont remis à ceux du .RPG, sauf une magie apprise par la commande 18 (valeur 1) que le .RPG ne donne jamais au personnage (0x425078) ✅ ;
- musique arrêtée : nom spécial « 演奏停止 » en Shift-JIS (0x464CC4) ✅ ;
- les événements de la carte n'y sont pas : l'original les remet à leur état de départ.

## Combats (étape 4)

**Données** (chargées au lancement, 0x41ECEE et 0x42E560) ✅ :
- `CHARA.DAT` : 100 monstres de 0xB8 octets en jeu + 0xB8FA, même structure que les fiches des personnages. Champs recopiés dans le combattant (0x422B13) : PV +6 (→ +2 et +6), PM +0xC (→ +0xA et +0xC), vitesse +0x12, défense +0x18, attaque +0x1A, EXP +0x1E (u32), or +0x22 (u32), +0x26 et +0x2A ⬜, nom +0x2C, efficacité des magies +0x41 (100 octets), actions +0xA5 (10 octets ⬜). État +0x28 et +0x1C remis à 0.
- `EPARTY.DAT` : 250 groupes de 128 octets en jeu + 0x32E6 : u16 décor (fichier `bg%02d.bmp` avec ce n° + 1, 0x423188), u16 ⬜, u32 nombre de monstres, puis 10 × (u32 n° du monstre, u32 x, u32 y). x, y = coin haut-gauche de l'image (0x42345D). Wolf : 21 groupes non vides.
- `MONSTPIC.DAT` : 100 images à la suite : u16 largeur, u16 hauteur, pixels 8 bits (lignes de bas en haut, copiés tels quels dans une DIB, 0x422A71), palette 256 × 4 octets BGRx. Couleur transparente : le pixel en haut à gauche (0x4176FC → 0x417641 avec −1). Vérifié en dessinant les groupes 0 et 2 de Wolf.
- Combattants : 10 ennemis de 0xB8 octets en jeu + 0x100DE (nombre en jeu + 0x100DA), l'équipe en jeu + 0x1083E.

**Commande 4** (0x432648) ✅ : jeu + 0x322 := p3 (fuite permise ? ⬜) ; p2 = 0 → p2 := p1 ; groupe tiré au hasard entre p1 et p2 (inclus), puis 0x434332(groupe − 1).

**Début et fin** (0x434332) : rien si le groupe est vide ; jeu + 0xB79E := 1 (en combat) ; le menu se ferme ; musique de combat (bloc système 0x46EB60) ; éclair blanc à 200 % (0x419A79) ; transition système n° 1 vers le noir, puis la carte s'efface ; préparation 0x422B13 (fenêtres : message 456 × 92 en (92, 10) ; équipe 600 × 100 en (20, 362), colonnes « Name », PV, PM, « Status » ; commandes ⬜) ; boucle de messages Windows jusqu'à la fin (0x423EE2 / 0x423F48 = 2, jeu + 0x86, ou fuite jeu + 0x125B6) ; transition système n° 2 (13 après une téléportation) ; les personnages à PV < 0 ont leur état remis à 0 ⬜.

**Préparation** (0x422B13) ✅ : mode auto, EXP, or gagnés remis à 0, objet trouvé = −1 ; attaque, défense et vitesse de chaque personnage sont mises de côté (rendues après la victoire, 0x42CE36 : les sorts de hausse ou de baisse ne durent qu'un combat). Chaque ennemi copie la fiche de son monstre. Attente de 300 ms, puis la fenêtre de message (« A l'attaque! », STRINGS 70), celle de l'équipe et celle des commandes.

**Fiche d'un combattant** (0xB8 octets, mêmes champs pour l'équipe et les ennemis) : +0 niveau, +2 PV, +4 valeur de l'accessoire porté (0x42281C, 0x426A88), retirée de l'efficacité des magies 0 à 10 sur un personnage (0x428DA0) ✅, +6 PV max, +0xA PM, +0xC PM max, +0xE « Atak » (PV max = 10 × valeur + hasard(5) à la montée de niveau), +0x10 force « Pw », +0x12 vitesse, +0x14 intelligence (PM max = 10 × (valeur − 1) + hasard(5)), +0x16 chance « Lu », +0x18 défense, +0x1A attaque, +0x1C compteur de sommeil, +0x1E EXP (u32), +0x22 or (u32), +0x26 objet laissé (octet bas = n° de l'objet, octet haut = chance en %), +0x28 états (1 poison, 2 paralysie, 4 mutisme, 8 confusion, 0x10 sommeil), +0x2C nom, +0x41 efficacité des 100 magies (%), +0xA5 actions du monstre (10 octets), +0xAF n° du personnage.

**Un tour** (0x42CBBB, lancé quand le dernier personnage a choisi, 0x427747) ✅ :
1. Ordre (0x4282B5) : chaque combattant vivant reçoit vitesse + hasard(10) (au moins −1000) ; tri décroissant (0x4281EC), les ex æquo gardent l'ordre équipe puis ennemis.
2. Chacun agit (équipe 0x42B8BF, ennemi 0x42C114) ; on s'arrête si l'équipe a fui (jeu + 0x125B6) ou si plus aucun personnage ne tient debout (0x423F48 : tous à 0 PV ou paralysés).
3. Défaite : attente de 2 × durée des messages, jeu + 0x125B2 := 1 (fin de partie).
4. Victoire (tous les ennemis à 0 PV, 0x423EE2) : musique n° 9 ; un message de 2 × durée : « +%d %s ! » (or, nom de la monnaie) puis « %s got %d pts. of EXP! » (un seul survivant), « You got %d pts. of SUPPA-EXP!!! » (survivants moins nombreux que l'équipe) ou « All got %d pts. of EXP!!!     » ; l'or est ajouté ; attaque, défense et vitesse rendues ; montée de niveau (0x42D498) ; objet trouvé : « l'ennemi a laissé tomber quelque chose. » (STRINGS 129) puis nom de l'objet + « a été trouvé. » (130), l'objet est ajouté (au plus le maximum 0x46A26C) ; attente de 3 s (30 dixièmes).
5. Sinon, fin du tour (0x42C96A) puis « Dépéche toi. » (STRINGS 131) dans la fenêtre de message ; si personne ne peut choisir (0x42D0DD : tous à 0 PV, paralysés ou endormis), le tour suivant part tout seul, sinon la fenêtre des commandes revient (sauf en mode auto).

**Fin du tour** (0x42C96A) ✅ : poison (bit 1) : « … est blessé à cause du poison. » (STRINGS 132), effet d'écran rouge (0x419A79), puis 5 points de dégâts (jeu + 0x11C6A, fixé à 5 par 0x41E633) par la même fonction que les coups. Sommeil (bit 0x10) : si le compteur +0x1C vaut 0, réveil avec 1 chance sur 3 pour un personnage, 1 sur 2 pour un ennemi (« … » STRINGS 44), sinon le compteur baisse de 1.

**Durée des messages** (0x42B2F1) ✅ : la fenêtre de message (456 × 92, centrée, y = 32 en combat) reste affichée durée × réglage du .RPG (0x46A268, en dixièmes de seconde ; Wolf : 20) ; la plupart des messages de combat ont une durée de 0,5 (Wolf : 1 s), « est battu. » 0,2, les états et le poison 1,0, la victoire et les montées de niveau 2,0. Une touche abrège l'attente (0x428135).

**Action d'un personnage** (0x42B8BF) ✅ ; choix enregistré en jeu + 0xB87A + n° × 16 : action (0 attaque, 1 magie, 2 objet, 3 fuite), cible (< 100 : personnage, ≥ 100 : ennemi n° − 100), objet, magie :
- Paralysé : « nom » + STRINGS 49 ; endormi : + STRINGS 50 ; rien d'autre.
- Confus : « nom » + STRINGS 51 ; 75 % des fois l'action est tirée : 40 % magie (une magie connue au hasard, 0x42B455 ; sinon attaque), 60 % attaque ; cible : 40 % un allié au hasard, 60 % un ennemi au hasard.
- Mode auto, sans confusion ni mutisme (0x42B616) : compte les alliés à ≤ 1/4 et ≤ 1/2 de leurs PV max ; s'il y en a à ≤ 1/4 (sinon à ≤ 1/2) : un seul → magie de soin d'un allié (type 11), plusieurs → soin du groupe (type 12) ; parmi les magies connues et payables (0x42B59E), celle dont la puissance est la plus proche des PV manquants du plus blessé ; cible : le plus blessé.
- Fuite : « nom » + STRINGS 123 « Echappé. » (avec une espace s'il y a plusieurs personnages) ; si le combat l'interdit (jeu + 0x322) : STRINGS 124 ; sinon réussite si hasard(100) < chance (0x42B4E6) : chance = 95 si la plus grande vitesse ennemie < la plus petite vitesse de l'équipe, sinon 100 × min(vitesse équipe) / max(vitesse ennemie) − 10 ; plus la plus grande chance « Lu » de l'équipe / 10 ; au moins 0. Échec : STRINGS 125 « Un ennemi bloque ta fuite. ».
- Cible morte (sauf magies 1, 12, 20, 21, réveil 16 et objet de type 10) : remplacée par le combattant vivant du même camp à qui il manque le plus de PV.
- Attaque : « %sAttack » (sans espace, comme dans l'original), puis le coup (0x429CCC).

**Coup** (0x429CCC, attaquant A, cible C) ✅ :
- Cible morte : nom + STRINGS 48.
- Esquive, si C ne dort pas et si vitesse(C) − vitesse(A) > 10 : une chance sur deux ; message nom de C + STRINGS 73 à 75 au hasard (C dans l'équipe) ou 80 à 82 (C ennemi).
- Dégâts = attaque(A) − défense(C) / 2 ; d = max(1, dégâts / 5) ; dégâts += hasard(2d + 1) − d (divisions entières vers zéro). C endormi : dégâts ≤ 0 → hasard(3), puis × 1,5 (tronqué).
- Dégâts ≤ 0 : nom de C + STRINGS 76 à 78 (C dans l'équipe) ou 83 à 85 (C ennemi), rien d'autre.
- A dans l'équipe : coup critique si hasard(100) < chance(A) / 10 + 5 : « Coup puissant! » (STRINGS 71, C ennemi) ou « Coup critique! » (72), dégâts × 2. A ennemi : × 2 et le même message s'il fait une attaque forte (action 2).
- Puis 0x427976.

**Dégâts** (0x427976) ✅ : son `punch.wav` ; C dans l'équipe : tremblement d'écran (0x419AB7, effet 2) ; C ennemi : il clignote (4 images de 40 ms, visible une sur deux). Dégâts plafonnés aux PV restants ; message « %s %d %s » : nom, dégâts, STRINGS 86 « dommages reçus. » (équipe) ou 87 « degats causés. » (ennemi). PV −= dégâts (sauf jeu en mode invincible 0x46A250 ⬜). À 0 PV : personnage → nom + STRINGS 45, états remis à 0 ; ennemi → nom + « est battu. » (STRINGS 88, 0,2), EXP et or ajoutés aux gains, objet laissé si aucun n'est encore trouvé et si hasard(100) < chance de l'objet + plus grande chance « Lu » de l'équipe / 10 ; puis l'ennemi disparaît (0x427DD3 ✅ : la scène est redessinée sans lui, puis la transition n° 3 de 0x418050 est jouée dans son seul rectangle ; sur un rectangle plus étroit que l'écran, les blocs font 4 px, 2 px si jeu + 0x824 ❓, pris du bas vers le haut et mélangés sur 8 rangées, copiés sans attente). Vidéo (Imp battu, sorts.mp4 à 54,4 s) : le monstre se désagrège en points du bas vers le haut en trois images (~80 ms), juste après « Impest battu. ».

**Action d'un ennemi** (0x42C114) ✅ :
- Paralysé ou endormi : message (STRINGS 49, 50), rien d'autre ; confus : STRINGS 51, cible au hasard dans l'un ou l'autre camp (50 / 50).
- Action (0x42BFED) : tirée au hasard parmi les actions non nulles de +0xA5 (les premières jusqu'au premier 0) ; aucune → 1. Codes : 1 attaque, 2 attaque forte (× 2), 3 deux attaques, 4 défense, 5 fuite, 10 + n : magie n.
- Attaques (1 à 3) : l'ennemi avance (0x42A0F2 : son `zap64.wav`, 5 images décalées de −8, −12, −6, 6, 30 px en y), message « %s hit!! » (puis « Attaque continue ! », STRINGS 126, pour le 2e coup) ; cible : 30 % le premier personnage debout, 30 % le deuxième (s'il y en a deux), 30 % un personnage au hasard, 10 % celui qui a le moins de PV ; puis le coup (0x429CCC) ; le 2e coup n'a lieu que si la cible est encore debout. À la fin l'ennemi recule (34, 28, 18, 7, 0 px).
- Défense : « … s'est mis en position de defense. » (STRINGS 127), sans autre effet.
- Fuite : « … s'est echappé. » (STRINGS 128), PV := 0 (pas d'EXP ni d'or), l'ennemi disparaît d'un coup (0x42C56E → 0x427DD3 avec l'effet 0 ; vidéo combat.mp4 à 35,0 s ✅).
- Magie : si elle vise ses alliés (type ≥ 11, 0x4250EF), cible = l'ennemi qui a le moins de PV ; sinon un personnage au hasard. PM insuffisants → attaque à la place.

**Magie en combat** (0x428A9C, en plus de ce qui est décrit pour le menu) ✅ :
- Message « %s %s %s » (lanceur, magie, STRINGS 60, 0,5) ; mutisme : STRINGS 61 ; PM insuffisants : 62.
- Animation : sur les ennemis, 0x42A760 (n° d'animation = mot haut du premier u32 de la magie ; −1 = tous) ⬜ ; sur l'équipe, son et effet d'écran de l'animation (jeu + 0x4FA + n° × 100 : effet +0x5C, rouge +0x60, vert +0x61, bleu +0x62, gris +0x63, comme la commande 29). Attente de 200 ms.
- Efficacité = octet +0x41 + n° de la magie de la cible ; pour une cible de l'équipe et une magie n° 0 à 10, on retire le mot +4 de la cible (borné entre 0 et 200) ⬜.
- Cible à 0 PV (sauf réveil) : STRINGS 65. Montant = puissance × efficacité / 100 ; d = max(1, montant / 5) ; si efficacité > 0, montant += hasard(2d + 1) − d. Montant ≤ 0 (sauf types 7 et 15) : nom + STRINGS 66 « Pas d'effet! ».
- Types : 0 dégâts sur une cible ; 1 dégâts sur tout le camp visé (efficacité et montant propres à chacun) ; 2 à 6 état (poison, paralysie, mutisme, confusion, sommeil) si hasard(100) < efficacité, messages STRINGS 30/31, 33/34, 36/37, 39/40, 42/43 (nouveau / déjà) ; 7 mort si hasard(100) < efficacité (STRINGS 45) ; 8, 9, 10 baisse de l'attaque, de la défense, de la vitesse du montant (« %s's Attack Down!!! », « %s's Defence Down!!! », « %s's Speed Down!!!  ») ; 17, 18, 19 hausse (« %s's Power Up!!!    », « %s's Defence Up!!!  », « %s's Speed Up!!!    ») ; 11 à 16 comme dans le menu ; 20 et 21 : STRINGS 63 si le combat interdit la fuite, sinon téléportation.

**Objets en combat** (0x4283B1) ✅ : liste = objets possédés de type ≥ 6 (0x426B6E, mode 7) ; vide → « Tu n'as aucun objet utilisable en combat » (STRINGS 92). « %s %s %s » (personnage, objet, STRINGS 121 « a été utilsé. ») ; type ≤ 5 : STRINGS 64 ; l'objet est retiré ; types 6 à 17 : effet comme dans le menu (0x4285E3) ; types ≥ 18 : la magie n° type − 18 sans coût.

**Commandes** (0x4240CE) ✅ : 0 Attaque → liste des ennemis vivants (0x42DD9B) de 160 px de large en x = 90, centrée en hauteur sur la souris (y = 250 au clavier) ; 1 Magie → magies connues (aucune : STRINGS 94), fenêtre 240 × 210 en (80, 170) avec « page / pages » ; 2 Objets → objets de combat, même fenêtre ; 3 Fuite → choix enregistré ; 4 Auto Battle → mode auto jusqu'à la fin du combat : chaque personnage attaque (50 % l'ennemi qui a le moins de PV, 20 % celui qui en a le plus, 30 % au hasard, 0x423FAC). Échap revient au personnage précédent qui peut agir (0x4357C9) ; les personnages à 0 PV, paralysés ou endormis sont sautés. « Magie » est grisée pour un personnage muet ⬜.

**Montée de niveau** (0x42D498, après la victoire) ✅ : chaque personnage debout gagne l'EXP (la moitié à partir du 5e de l'équipe), au plus 100 000. Nouveau niveau = le plus grand N tel que 10 × (N − 1)² ≤ EXP, au plus 100. S'il change : musique n° 10, « %s LEVEL UP!!!       » (0,7) ; chaque caractéristique augmente de table[N] − table[ancien] (tables de 100 octets dans la fiche du .RPG : +0x43 force, +0xA7 « Atak », +0x10B intelligence, +0x16F vitesse, +0x1D3 chance ; au plus 9999) ; si l'intelligence change, PM max = 10 × (intelligence − 1) + hasard(5) ; si « Atak » change, PV max = 10 × « Atak » + hasard(5) ; attaque et défense recalculées (0x42D11A) ; PV et PM bornés aux maximums. Messages de 2 s : « LEVEL %d -> %d !!! » puis les lignes « Max Hp », « Max Mp », « Pw » ; « Atak », « Int. », « Speed », « Lu » ; « AttPwr », « DefPwr » (0x42DB5D ⬜ format) ; puis, pour chaque niveau gagné, chaque magie apprise à ce niveau : « nom magie » + STRINGS 133 « Sort mémorisé. ».

**Rencontres aléatoires** (0x420D28, appelée après chaque pas par 0x4204D7) ✅ :
- Couche des zones (0x41F584, au chargement de la carte) : chaque case reçoit le n° de la carte, puis chaque zone fille (liste : première fille en +0x2F de l'en-tête de la carte, suivante en +0x2D ; seules les zones de type 2 comptent) écrit son n° sur son rectangle x +0x1D, y +0x21, largeur +0x25, hauteur +0x27 (borné à la carte). Une zone plus loin dans la liste recouvre les précédentes.
- Table des rencontres : en-tête de la carte ou de la zone, +0x3D : 10 × u16, bits 0-8 = n° du groupe (1 = premier de EPARTY), bits 9-15 = fréquence (en pas).
- À chaque pas : compteur jeu + 0xAA + 1 (borné à 10 000). Rien si la classe de passage du héros est ≥ 5 (véhicules) ou s'il est dirigé autrement (+0x22 = 7). Si la zone de la case a changé : compteur := 0, zone retenue (jeu + 0xA6), pas de combat.
- Sinon les 10 entrées sont parcourues dans un ordre mélangé (10 échanges au hasard) ; pour chacune avec groupe et fréquence : seuil = fréquence ± hasard(d) avec d = max(1, fréquence / 10), doublé si la classe du héros est 1 ou 2 ; si seuil ≤ compteur et si le terrain du groupe (u16 +2 de EPARTY) est égal à l'ATR de la tuile sous le héros (0x46A604), combat contre ce groupe avec jeu + 0x322 := 0, compteur := 0.

**Écran de combat**, d'après la vidéo de l'utilisateur (Wolf, groupe 0 sur bg05, fenêtres à la Windows 95 car le jeu tournait en fenêtre) :
- Début : la carte se referme en rectangle vers le centre (transition n° 12 = système n° 1, de 11,3 à 12,0 s sur la vidéo), puis 3,85 s de noir, puis le décor et les monstres apparaissent d'un coup. L'exe n'attend pas pendant ce noir (0x4343C3 → 0x434465) : éclair, transition système n° 1, transition 0 (instantanée), attente de la fin du bruitage système n° 7 (NOSOUND.WAV, vide dans Wolf), ouverture de la musique de combat par MCI (0x4209F7(8) → 0x42F898, mciSendString), préparation 0x422B13. Le noir vient donc de la lenteur de MCI pour ouvrir un MIDI sur un Windows récent ; le lecteur ne le reproduit pas.
- Message en haut : « A l'attaque! » (STRINGS 70) au début, « Dépéche toi. » au début des tours suivants.
- Commandes (fenêtre ~476 × 100 en (20, 278), au-dessus de celle de l'équipe) : Attaque, Magie, Objets, Fuite, Auto Battle. Choix de la cible : petite liste des monstres vivants, triés de gauche à droite, posée sur la ligne « Attaque ».
- Combattants : les 4 premiers de l'équipe dans l'ordre ✅ (testé par l'utilisateur dans l'exe avec plus de 4 personnages) ; les suivants ne combattent pas et gagnent la moitié de l'EXP (0x42D498). La fenêtre de l'équipe (600 × 100, lignes de 17 px) a la place de 4 lignes.
- Équipe en bas : en-têtes Name / Hp / Mp / Status, puis « * » devant le personnage qui choisit, nom, « PV/ PVmax », « PM/ PMmax », état (« Normal », en gris).
- Pendant les actions, la fenêtre des commandes disparaît ; chaque action affiche un message d'environ 1 s : « WolfburnerAttack », « Goblin 15 degats causés. », « Capitaine Goblin hit!! », « Wolfburneresquive l'attaque. », « Goblins'est mis en position de defense. », « Wolfburner 6 dommages reçus. », « Goblinest battu. » (le monstre disparaît), « Goblins'est echappé. » (le monstre disparaît), « WolfburnerEchappé. ». Les PV de l'équipe sont mis à jour à chaque coup.
- Objets sans objet utilisable : fenêtre d'une ligne « Tu n'as aucun objet utilisable en combat », posée sur la ligne « Objets ».
- Fuite réussie : noir, puis la carte réapparaît en rectangle qui s'ouvre depuis le centre ❓ (transition système n° 2 = 14 attendue).
- Victoire (vidéo victoire.mp4, Wolf, délai des messages 20) ✅ : une seule fenêtre, sur deux lignes « +24 K.p. ! » / « All got 9 pts. of EXP!!! » (2,1 s) ; « Wolfburner LEVEL UP!!! » (1,4 s) ; « LEVEL 8 -> 9 !!! » / « Max Hp increased by 9 pts » / « Max Mp increased by 8 pts » / « Pw increased by 1 pts » (4,1 s) ; « Atak increased by 1 pts » / « Int. increased by 1 pts » / « Speed increased by 2 pts » (4,1 s) ; « AttPwr increased by 1 pts » / « DefPwr increased by 1 pts » (7,0 s = 4 s + l'attente de 3 s de la fin). Les durées sont celles du lecteur. Puis l'écran passe au noir d'une image à l'autre : la transition « fin de combat » (n° 14, fondu de palette) ne se voit pas en couleurs réelles ; le lecteur ne la joue qu'avec l'option « Couleurs 256 ». Noir de 3,3 s (réouverture de la musique de la carte par MCI, comme au début du combat), puis la carte s'ouvre en rectangle (transition système n° 1, 0,5 s).

**Choix de la cible d'une magie** (0x433A62, avec 0x4250EF) ✅ : type < 11 → les ennemis (type 1 : tous, sans choix ; sinon liste des ennemis en x = 180, 160 px de large) ; type ≥ 11 → l'équipe (12 et 21 : tous, sans choix ; 20 : liste des champs magiques ; sinon liste des personnages). La liste est centrée en hauteur sur y = 250 en combat (100 hors combat) ou sur la souris.

**Durée des messages** (0x42B2F1) ✅ : fenêtre 456 × 92 en x = 92, y = 32 en combat et 360 hors combat ; attente = secondes × délai des messages du projet (0x46A268, en dixièmes), au moins un dixième ; une touche l'abrège.

**Défaite** (0x420703) ✅ : le script en cours s'arrête (0x42FE86), puis le script de `EVE99999.DAT` (page 1) se joue sans événement ; dans Wolf : « Ca en est fini de toi ! » puis la commande 30 (fin de la partie). Si ce script ne termine pas la partie, la carte réapparaît (transition système n° 1) et le jeu continue.

**Animations** (`anm*.bmp`) ✅ :
- Elles ne sont pas dans les données du jeu : l'exe construit au démarrage (0x42A34B) 100 animations de 100 octets (jeu + 0x4FA + n × 100) et 42 fiches de fichiers de 24 octets (jeu + 0x2C0A + f × 24) à partir de tables fixes : placement 0x462AF0 (mot bas ; −1 au hasard, −2 centré sur le monstre, −3 au-dessus, y − 32, −4 calé en bas, y + h + 8 − 128), nombre de passages 0x462B98, départ au hasard 0x462C40 (−1), bruitage 0x462A48 (n° dans la table des noms de SYS\SE en 0x461AEC : flamer, sword, metal… error), fichier de l'animation n : 0x462CE8[n mod 66] (n° 99 : ANM00).
- Animation n : 10 couches pour 24 ≤ n < 48, sinon 1 ; 100 ms par image (1 ms pour n = 99) ; durée minimale 10 images si une couche part au hasard et qu'il y en a plusieurs, sinon 3. Effet d'écran quand elle vise l'équipe (+0x5C effet, +0x60 R, +0x61 V, +0x62 B, +0x63 gris) : pour n < 48, selon n mod 24 : 0-3 éclair en fondu rouge 180, 4-7 bleu 180, 8-11 double éclair jaune 180, 12-15 double éclair blanc 180, 16-19 éclair en fondu rouge 130, 20-23 blanc 180 ; 48-56 double éclair gris 130 ; au-delà, éclair en fondu blanc 180.
- N° d'animation d'une magie (0x42A66B), ajouté au mot haut du premier mot de la magie : donné dans l'ordre des magies selon leur type : type 0 : 0 à 19 en boucle ; type 1 : 24 à 47 ; type 11 : 20 à 23 ; type 12 : 44 à 48 ; types 2 à 10 : type + 46 ; types 13 à 21 : type + 44. Dans Wolf, les feux ont 0 à 3, les glaces 4 à 7, les foudres 8 à 11 : les couleurs suivent les familles.
- Lecture (0x42A760, animation n, monstre visé ou −1 = une couche par monstre de 0 à 9, combattant qui agit + 100) : images de 128 × 128 côte à côte dans le BMP (largeur / 128 images), couleur transparente = pixel en haut à gauche ; position selon le placement, bornée à l'écran, + 30 px en y si la couche est sur le monstre qui agit (il est avancé) ; couche ignorée si le monstre est à 0 PV. Départ de chaque couche : 0, ou au hasard si le fichier le demande (la 1re à 0, la dernière à la fin). Pour chaque image : écran redessiné (décor et monstres), couches en cours, bruitage de la 1re couche qui commence, attente.
- Appels : coup d'arme d'un personnage sur un monstre, n° 99 (0x42BF1F) ; monstre confus qui frappe un monstre, n° 99 (0x42C48D) ; magie sur les monstres, n° de la magie, sur tous pour les types 1 et 12 (0x428C6C) ; magie sur l'équipe : bruitage de l'animation (sauf types 20 et 21) puis effet d'écran (0x419A79). Ensuite 200 ms.
- Vérifié sur la vidéo d'un combat de l'original (Windows 11, mode fenêtre) : Feu = 3 images d'environ 100 ms centrées sur le monstre visé, puis 0,2 s avant les dégâts ; Sommeil, une animation bleue de même durée ; coup d'arme, une seule image, puis le monstre touché clignote. L'effet d'écran d'un sort sur l'équipe ne se voit pas : le décor et les monstres sont des images copiées telles quelles, que les effets de palette ne touchent pas en couleurs réelles. Le lecteur teinte l'écran de combat comme en 256 couleurs (option « Couleurs 256 (Win95) », cochée par défaut) ; décochée, il fait comme l'original sous Windows 11.

**Dans le lecteur** (`combat.js`) : tout ce qui précède est repris, sauf la musique et les bruitages (étape 5). Hypothèses ❓ : la taille des blocs quand un monstre battu se désagrège (4 px) et l'étalement sur ~80 ms, la durée d'une image du pas en avant d'un ennemi (30 ms), la valeur du compteur de sommeil à l'endormissement (0), le mot +4 des personnages retiré de l'efficacité des magies 0 à 10 (0), l'état affiché quand il y en a plusieurs (le premier : poison, paralysie, mutisme, confusion, sommeil ; « Inconcient » à 0 PV), le noir du début (le lecteur n'attend que les 300 ms de 0x422B13 ; les ~3,5 s de l'original viennent de MCI), le décor et les monstres affichés avec leurs propres couleurs (comme les images plein écran).

## Textes affichés : STRINGS.DAT et textes en dur ✅

- **STRINGS.DAT** (150 lignes, modifiable dans l'éditeur) : presque tous les messages. Les lignes « 未使用 » (Shift-JIS « inutilisé ») sont vides. L'exe colle souvent un nom et un fragment **sans espace** (formats « %s%s », 0x4648E8…) : le STRINGS.DAT anglais (`C:\RPG95\DAT`) commence ces fragments par une espace (« ␣was poisoned! », lignes 30 à 51, 73 à 88, 123, 127, 128, 130, 132), que les traductions ont souvent retirée (« Wolfburneresquive l'attaque. », visible aussi dans le jeu original). Dégâts « %s %d %s » (0x4645FE), sorts lancés et appris « %s %s %s » : avec espaces. Le lecteur ajoute l'espace manquante entre le nom et le fragment (`cat`), dans les deux langues.
- **Textes en dur de l'exe, en anglais** (aucune ligne de STRINGS.DAT ne les remplace) ; le lecteur les traduit si l'option « Textes en français » est cochée (`TX`) :
  - combat : « %sAttack » (0x464905, sans espace même en anglais), « %s hit!! » (0x46491D), en-têtes Name / Hp / Mp / Status (0x422EFE) ;
  - victoire : « %s got %d pts. of EXP! », « You got %d pts. of SUPPA-EXP!!! », « All got %d pts. of EXP!!! » (0x42CD90…), « +%d %s !\n » (0x464950, unité du .RPG) ;
  - niveau : « %s LEVEL UP!!! » (0x4649C8), « LEVEL %d -> %d !!! » (0x4649DE), « %s increased by %d pts » / « %s decreased by %d pts. » (0x464A5E, 0x464A76), libellés Max Hp, Max Mp, Pw, Atak, Int., Speed, Lu, AttPwr, DefPwr (0x4649FE…) ;
  - « %s learnt new spell %s » (0x464A3C) : seulement si STRINGS[133] vaut « FuckPw » (texte provisoire des développeurs), sinon « %s %s » + STRINGS[133] ;
  - sorts de soutien : « %s got some Hp! » (0x464761), « %s got some Mp! » (0x464777, pour le soin de toute l'équipe, qui rend des PV), « %s Mp is Max!!! » (0x46478D, rend des PM), « %s's Power/Defence/Speed Up!!! » (0x464857…), « %s's Attack/Defence/Speed Down!!! » (0x4647F3…) ;
  - hors combat (traduits aussi) : menu « System » (0x46435C) et ses rubriques Save Game, Load Game, Screen Mode, Version, Exit ; Status « Level %d », Hp:, Mp:, EXP:, LEVEL UP:, Int.:, Attack:, Defenc:, Speed: (0x4644DA…) ; « MP » du choix du personnage ; objets « %s's Hp Up!!! » / « %s's Mp Up!!! » (0x464656, 0x46466C), « %s %s increased by %d pts. » (0x464691) ; équipement « Attack / MagicDefnc / Defenc increased by %d pts » (0x4645AD…) ; auberge « %s(Cost %d %s) » (0x464D55, collé au texte : le lecteur ajoute l'espace) ; magasin « %s (Money %d %s) » / « (Money:%d %s) » (0x464D8F, 0x464DA3 : en français « Prix », choix de l'utilisateur) ; « Can't read this file!!! ». Seul texte français en dur de Wolfdemo2.exe : « Nouveau / Charger » (0x4642CF).
- **Objet qui augmente une caractéristique** (types 11 à 17, 0x4288E6) ✅ : message « %s %s increased by %d pts. », puis selon le type des lignes en plus, avec leurs effets : 13 (Pw) « \nAttack Power increased %d » (attaque + valeur) ; 14 (Atak) « \nDefence Power inreased %d! » (défense + valeur) et « \nMax Hp increased by %d pts. » (PV max + 10 × valeur) ; 15 (Int.) « \nMax Mp increased by %d pts. » (PM max + 10 × valeur). Bornes 0 à 9999 (PV max ≥ 1). Durée 1 × le délai.
- **Équipement** (0x426A34) ✅ : après « %s %s » + STRINGS[120] (0,5 × délai), une 2e ligne si la valeur concernée a changé (0x42DB5D, 1 × délai) : arme → attaque, accessoire → « MagicDefnc » (valeur de l'objet, copiée dans le personnage + 4), autre → défense.

## Installeur (pour mémoire)

- InstallShield 3 : `_SETUP.1` et `_SETUP.LIB` sont des archives `13 5D 65 8C`, compressées en PKWARE DCL implode (`tools/blast.py`, `tools/is3x.py`).
- La vraie configuration (dossiers de destination) se trouve dans `SETUP.INI`, à l'intérieur de `_SETUP.LIB`.


## Son (étape 5)

**Fichiers** ✅ : tout son est cherché par son seul nom dans le dossier de l'exe (0x434890 : dossier du module + ce qui suit le dernier `\`). Les bruitages de combat (0x42A720, « %s\SYS\SE\%s ») reviennent au même. Noms insensibles à la casse.

**Musique** (0x42F898, nom, réglages, forcer) ✅ :
- rien si c'est déjà la musique en cours (sauf « forcer ») ; le nom « 演奏停止 » (0x464CC4) arrête la musique ;
- sinon la musique s'arrête (0x42F860 : « stop all », « close all », et le WAV de musique) puis : `.mid` → MCI « open "%s" type sequencer alias MUSIC », « play MUSIC from 0 notify » (0x435977) ; à la fin du morceau, la notification relance « play MUSIC from 0 notify » (0x42FAF5) : **la musique boucle** ; `.wav` → DirectSound en boucle (0x42F7A5) ; autre nom (« No Music ») → piste de CD n° atoi(nom + 8), sans effet sans CD : la musique est arrêtée ;
- si elle a démarré, réglages appliqués et gardés (0x46EBA0, 0x46EBA4), et le nom devient la musique en cours (0x46EB9C, enregistrée dans les .sav).

**Réglages** (a = p2, b = p3, 0x42F6FC, 0x42F780) ✅ : a = volume << 16 | panoramique (défaut 0x000A0032 ; Wolf utilise des volumes de 0 à 80, panoramique 50 = centre). b bits 0-1 : 1 = son WAV : volume DirectSound −40 × volume (centièmes de dB), panoramique (pan − 50) × 20 ; 2 = MIDI : volume du mixeur de Windows (100 − volume) % en linéaire, gauche et droite selon le panoramique (0x4153B2, ❓ ce réglage du mixeur n'existe plus sur les Windows récents). b >> 16 : fréquence de lecture du WAV = valeur × 70 Hz (0 = d'origine ; Wolf : 0x50 et 0x104 pour Psycho.wav). b bit 2 : un bruitage coupe les autres.

**Bruitages** (0x430C07) ✅ : trois canaux DirectSound (jeu + 0x3046 à 0x304E) ; bit 2 de b → les trois sont coupés ; sinon le premier canal libre, et si aucun ne l'est, le premier est remplacé. Sans réglages (bruitages des combats, 0x42A720) : volume plein, centre, fréquence d'origine.

**Musiques système** (0x4209F7, n°, une fois) ✅ : entrée n° de la liste 0x46EB0C. « Une fois » = 0 → comme la commande 6. « Une fois » = 1 → un `.mid` est joué directement (0x42F815) sans devenir la musique en cours, un autre fichier comme un bruitage.

**Quand** ✅ :
- début de partie : musique système de la carte de départ (0x41FD0B) ; commande 32 : celle de la carte en cours ; les téléportations ne changent pas la musique ;
- combat (0x434332) : musique en cours mise de côté (0x4358B7), arrêt, bruitage système n° 7 (une fois), musique n° 8 ; victoire : n° 9 ; montée de niveau : n° 10 ; fin : arrêt après la transition (0x43455C) puis reprise de la musique mise de côté (0x435923) ; après la défaite, si la partie continue : musique de la carte (0x420746) ;
- auberge (commande 27, 0x431583) : mise de côté, arrêt, n° 11 une fois, reprise ⬜ (auberge pas encore reprise) ;
- chargement d'une partie : la musique en cours de la sauvegarde, forcée (0x41FCBF) ;
- bruitages : `punch.wav` aux dégâts (0x427976), `zap64.wav` quand un monstre avance (0x42A0F2), bruitage de l'animation (voir « Animations »), `wibble.wav` aux téléportations magiques (0x434828).

**Dans le lecteur** (`son.js`) : tout ce qui précède, avec Web Audio. Le MIDI est joué :
- avec une **banque d'échantillons** si l'utilisateur en a choisi une (gardée dans le navigateur, IndexedDB) : `gm.dls` de Windows (`C:\Windows\System32\drivers\gm.dls`, celle du « Microsoft GS Wavetable Synth » qui joue les MIDI de l'original) ou une banque SoundFont 2 ; ou avec la banque servie avec le lecteur (`sons/banque.sf2` : GeneralUser GS 2.0.3, 287 instruments, 13 kits) si le site la fournit ; la banque choisie par l'utilisateur passe avant ;
- sinon avec un petit synthétiseur à oscillateurs (une recette par famille d'instruments, percussions synthétisées).

**Banque DLS** (gm.dls : 235 instruments, dont 98 variantes GS et 9 kits de percussions, 495 échantillons de 22 050 Hz, 16 bits) ✅ : `lins` → `ins ` (`insh` : régions, banque (bit 31 = percussions, CC0 en bits 8-14), programme ; `lrgn` → `rgn ` : `rgnh` notes, vélocités, groupe exclusif ; `wsmp` note de référence, accord, gain en 1/655 360 dB, boucle ; `wlnk` n° de l'échantillon ; `lart` → `art1` connexions) ; `ptbl` décalages des échantillons dans `wvpl`. Connexions reprises : enveloppe de volume (0x206 attaque, 0x207 déclin, 0x209 relâchement en timecents, 0x20A palier en 0,1 %), note → déclin (le piano s'éteint plus vite dans l'aigu), atténuation (0x001), hauteur (0x003), panoramique (0x004). Non reprises ⬜ : vibrato (LFO), enveloppe de hauteur, molette. Dans gm.dls, les percussions ont un relâchement de 40 s : elles ne s'arrêtent pas au relâchement de la note.

**Banque SF2** ✅ : générateurs standard (zones globales, préréglage ajouté à l'instrument), enveloppe de volume (33-38, note → maintien et déclin 39-40), et **enveloppe de modulation vers la hauteur** (7, 25-32). Elle est indispensable avec GeneralUser GS : certains instruments sont accordés bas et remontés par elle (l'ocarina, programme 79, mélodie de Title.mid de Wolf : accord grossier −7 demi-tons, enveloppe +700 cents), et sans elle ils jouent une quinte trop bas. Au relâchement, elle redescend à 0 avec la note (léger glissando de fin de note, voulu par la banque). Non repris ⬜ : modulateurs (la plupart visent le filtre et l'effet de la vélocité), LFO (vibrato), filtre.


## Auberge et magasin (commandes 27 et 28)

**Auberge** (0x431583) ✅ : texte p1 en lignes (0x431558, séparées par « \n ») : 0 accueil, 1 au réveil, 2 refus. Message « accueil(Cost p2 unité) » (0x42B2F1, 0,1 × délai), choix STRINGS 112 / 113 (0x42DD9B(−1, 100, 140, 50)). Refus ou Échap : ligne 2 ; or insuffisant : STRINGS 114. Sinon : or − p2 ; palette vers le noir et écran noir (0x432042(7)) ; musique mise de côté, arrêtée, puis musique système 11 jouée une fois (0x4209F7(11, 1)) ; pour chaque membre, p3 bit 14 → PV max, bit 13 → PM max, bit 1 → états & 0xDD, bit 0 → états & 0xDE ; attente 1 s ; attente de la fin de la musique si c'est un .mid (0x427FF2, Espace ou Entrée l'arrête) ; musique reprise (0x435923) ; compagnons sur le chef (0x4356F4) ; carte affichée puis palette ramenée à 100 % en fondu **et mémorisée** (0x419A79(7, 100, 100, 100, 0, 1) : l'auberge efface la teinte de la commande 29) ; ligne 1 (1 s). Wolf : p3 = 0x6003 (tout), 0x6000.

**Magasin** (0x4318F5) ✅ : p1 = texte de 100 caractères, « X » en position n → objet n en vente (0x426B38) ; p2 = répliques (0 accueil, 1 après au moins une affaire, 2 sans affaire) ; p3 = 1 : « Achat / C'est fini » seulement, sinon « Achat / Vente / C'est fini » (STRINGS 100-102, choix 0x42DD9B(−1, 102, 140, 50)). Boucle : accueil (ou STRINGS 105 après une affaire), choix ; Achat : « STRINGS 103 (Money %d unité) », liste des objets en vente ; Vente : « STRINGS 104 (Money:%d unité) », tout l'inventaire (0x426B6E(8)) ; liste vide : STRINGS 106 (achat) ou 90 (vente). Liste 0x41072B en (200, 102), 240 de large, 10 lignes par page, nom et prix (moitié à la vente, 0x426FB9). Achat : refusé à la quantité maximale (STRINGS 107) ou sans assez d'or (108) ; sinon +1, or − prix, sans confirmation (le texte STRINGS 109 est préparé mais jamais affiché). Vente : refusée pour le type 5 ou un prix ≤ 1 (110) ; sinon −1, or + prix / 2 (borné à 100 000 000). Fin : ligne 1 ou 2 (1 s).


## Véhicules (commandes 47 et 48)

Table jeu + 0xB496 : 10 entrées de 10 octets { u16 n° de l'événement, u32 carte, u32 acteur }, la plus récente en tête (0x421957 insère en tête, 0x4219FB décale et oublie la 10e). Un véhicule n'est plus un événement de la carte : au chargement d'une carte, les événements dont le n° est dans la table sont ignorés (0x421910, appelé par 0x421B2F) ; les véhicules de la table sont mis à jour (0x420914) et déclenchés (0x4203D9) sur leur carte, et leurs pages sont revues avec celles des événements (0x41F0C7), sauf celui dont le script tourne ou attend ✅.

**Montée** (commande 47, l'acteur du script est le véhicule) ✅ : fenêtres fermées (0x4340C4), véhicule en tête de la table (n° 0, carte en cours, retiré des événements) ; héros : +0x22 = 6, attente (0x11), +0x52 = 0x1A ; 0x46DC2C = 1. À chaque attente qui commence, la direction entre dans l'historique des compagnons (0x420F03, 0x420F2D) ; le 2e membre prend la direction du héros (0x4202AD). Quand le dernier membre attend lui aussi (0x420249, état 0x2F → 0x42051B) : 0x46DC2C = 0, directions des membres et historique effacés, un seul marcheur (+0xB76E = 1), le véhicule devient le héros (0x461AE4) dirigé par le joueur (+0x22 = 5), son n° passe dans la table (+0x18 = 0), plan +0x3E = 2 si sa classe est ≥ 5 (vaisseau, au-dessus de tout) sinon 1, animation 0x12, jeu + 0x1DE = 1 ; caméra (0x422128(−2, 1)) ; musique système n° classe du véhicule (0x4209F7) ; le script reprend.

**À bord** : le véhicule marche avec sa propre classe de passage (bateaux 3, 4 ; vaisseaux 5, 6). Une téléportation emmène le véhicule (0x41F3BD : position, carte de la table) et garde le script du véhicule (0x42FE26). Pas de rencontre pour les classes ≥ 5, pas de contact ni de touche d'action pour les vaisseaux.

**Descente** (0x420ABE : commande 48, ou touche d'action à bord si +0x22 ≠ 7, 0x41FEB8) ✅ : refusée si (vaisseau, classe 5 ou 6) la case du véhicule est occupée ou si son sol n'est pas praticable pour les classes 1 ou 2 (0x461D74 | 0x461D78) ; si la case devant (direction +0x1E) sort d'une carte qui ne boucle pas ; si cette case est occupée ou si son sol n'est pas praticable à pied (0x461D70). La case est vue par 0x41C58D : −2 si un acteur du plan 1 l'occupe, la tuile d'un événement du plan 0, sinon la tuile de la carte. Sinon : l'équipe revient sur la case du véhicule, dans sa direction ; le héros (+0x22 = 7, +0x52 = 0x19) fait un pas devant ; véhicule +0x22 = 0 ; 0x46DC2C = 1 ; jeu + 0x1DE = 0. Puis le héros attend, pas après pas, jusqu'à ce que le dernier membre attende (état 0x30 → 0x42062B) : +0x22 = 5, 0x46DC2C = 0, champs de page du véhicule rétablis (0x41E206) et son n° rendu, musique système n° classe du héros, arrivée sur la case (0x421279(1)), le script reprend. Commande 48 refusée : le script s'arrête (0x4324F3).

Wolf : bateau (événement 515, classe 4, carte du monde) pour une traversée scriptée ; vaisseau (événement 349, classe 6, carte « Top ») qui vole jusqu'à la carte « Ciel », où l'événement 509 le fait atterrir.

## Curseurs de souris ✅
L'exe contient 8 curseurs (RT_CURSOR 1 à 8, 32 × 32, noir et blanc) ; trois servent, posés par 0x43FB64 (SetCursor de la fenêtre) :
- n° 7, flèche : fenêtre principale (0x41A5DF, 0x41E493) et fenêtres sans lignes à choisir (message) ;
- n° 8, main : fenêtres de liste (constructeur 0x41098F : nombre de lignes +0x316 ≠ -1), menus et choix ;
- n° 6, « AUTO BATTLE » : commande Auto Battle (0x424532, drapeau +0xB7A2), jusqu'à Échap (0x42EFC8) ou la fin du combat (0x42CCE3).
Les n° 1 à 5 ne sont jamais chargés. Le lecteur ne les reprend pas : il dessine ses propres curseurs (flèche, main, « AUTO »), posés aux mêmes moments.
