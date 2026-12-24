# Lecteur web pour les jeux RPG Maker 95

## But du projet
Réimplémenter en JavaScript, dans le navigateur, le **moteur de jeu** de RPG Maker 95 (`game.exe`),
pour jouer aux jeux créés avec l'éditeur sans dépendre de Windows 95. L'éditeur (`rpg95.exe`) est hors sujet.
Langue du projet, des commentaires et de l'interface : **français**.

## Fichiers de référence (hors dépôt, ne jamais les commiter)
- Jeu de test : `C:\RPG95\Wolf\`, le jeu « Wolf » de l'utilisateur (Wolf.RPG, 727 eveNNNNN.dat, mchip*.bmp, chara.bmp, .ATR, .mid, .wav).
- Exécutable de référence : `C:\RPG95\Wolf\Wolfdemo2.exe`, identique à `game_engl_123.exe` sauf quelques textes. C'est lui qu'on désassemble pour vérifier chaque comportement.
- Installation : `C:\RPG95\` (éditeur, données par défaut dans DAT, BMP, SYS\BGM, SYS\SE).
- Les ressources graphiques et sonores d'ASCII ne vont jamais dans le dépôt git : le lecteur lit les fichiers de l'utilisateur en local. Pour la mise en ligne de son jeu (`tools/publier.py`), l'utilisateur a choisi de tout publier, sons d'ASCII compris. Les logos d'ASCII et de RPG Maker de l'exe ne sont montrés nulle part (ni lecteur, ni publication) : c'est sa décision, sous sa responsabilité.

## Contenu du dépôt
- `rpg95.js` : lecture des fichiers (.RPG, eve*.dat, images), commune au visualiseur et au lecteur. Chargé par `<script src>`, pas de module ES (pour que ça marche en `file://`).
- `visualiseur.html` : étape 1 terminée. On ouvre le dossier du jeu avec `<input webkitdirectory>` et il affiche les cartes, les événements et les attributs.
- `lecteur.html` : le moteur de jeu. Chaque fonction cite la fonction de l'exe qu'elle reproduit.
- `combat.js` : les combats (étape 4), chargé par `lecteur.html` ; il utilise l'état `G` et les fonctions du lecteur.
- `son.js` : musique et bruitages (étape 5) : lecture des WAV, séquenceur MIDI, lecture des banques d'instruments DLS (gm.dls) et SoundFont 2, synthétiseur simple de secours (Web Audio). `gm.dls` appartient à Microsoft : jamais dans le dépôt ni sur un site, le joueur choisit le sien.
- `sons/` : banque d'instruments par défaut. `banque.sf2` = GeneralUser GS 2.0.3 de S. Christian Collins (32 Mo, hors du dépôt : la télécharger depuis https://github.com/mrbumpy409/GeneralUser-GS et la copier sur le site avec le lecteur ; sa licence demande d'héberger sa propre copie, sans lien direct vers les fichiers de l'auteur). Sa licence est dans `sons/LICENCE-GeneralUser-GS.txt`.
- `FORMAT.md` : **tout ce qui est décrypté du format**, avec les adresses dans l'exe. À tenir à jour à chaque découverte, en indiquant ce qui est vérifié et ce qui est une hypothèse.
- `tools/rpgparse.py` : lecteur Python de référence (.RPG + eve*.dat). Pratique pour explorer les données.
- `tools/desasm.py` : désassembleur (Capstone + pefile, à lancer avec `py -3.13 -P`), qui remplace objdump, absent de cette machine.
- `tools/serveur_test.py` : petit serveur local (projet sur `/app/`, jeu sur `/jeu/`) pour tester le lecteur dans le navigateur intégré. Dans la page, on crée les `File` à partir de `/jeu/liste.json` puis on appelle `openFolder(files)`. Configuration `test-wolf` dans `.claude/launch.json` (non versionné).
- `tools/publier.py` (ou `publier.bat`, par double-clic : jeu `C:\RPG95\Wolf` par défaut) : génère sur demande le dossier `publication/` (hors dépôt) à mettre en ligne : `index.html` (copie de `lecteur.html` avec `window.PUBLICATION`, qui n'affiche que l'écran du jeu), les .js, `parametres.json` (réglages hors jeu, gardé d'une génération à l'autre), le logo `ressources/logo.jpg` (Wolfburner Software, montré avec une barre de chargement pendant le téléchargement, attend un clic pour autoriser le son ) ; seul écran de démarrage, `sons/banque.sf2` et les fichiers du jeu sans l'exe ni les sauvegardes. `lecteur.html` reste le seul fichier de travail : le mode publication y est écrit une fois. Sur smartphone ou tablette (seul pointeur : le doigt), mode tactile : plein écran proposé sous le logo, croix directionnelle à gauche, boutons Action (Entrée) et Menu (Échap) à droite, bouton pour revenir en plein écran ; en paysage, un bouton en haut à droite décale le jeu entre la croix et une colonne où Menu passe au-dessus d'Action (choix gardé dans le navigateur).
- `tools/sw.js` : modèle du service worker de la publication (application installable, jeu hors connexion). `publier.py` y écrit la liste des fichiers à garder et une empreinte, et génère `manifest.json` ; icônes dans `ressources/icone-*.png` (le loup du logo : à refaire si le logo change). « Installer » apparaît à l'accueil quand le navigateur le permet (Chrome, Edge), ou avec la marche à suivre sur iPhone et iPad. La page garde elle-même les fichiers du jeu et la banque sous leur empreinte (`jeu/liste.json` : nom, taille, empreinte) : seuls ceux qui changent sont retéléchargés. Ne pas compter sur `registration.update()` : le dessin en continu du jeu peut le bloquer, d'où `sw.js?v=empreinte`.
- `tools/textes.py` : extraction et correction des textes affichés des événements (`extraire`, `appliquer` avec sauvegarde des originaux).
- `tests/` (ou `tester.bat`, par double-clic) : tests de non-régression, sans dépendance. `tests/lancer.py` lance les tests des outils Python (`test_outils.py` : .RPG lu jusqu'au dernier octet, 727 événements, textes réécrits à l'identique, publication et protections du `.htaccess`), puis ouvre `tests/navigateur.html` dans Edge ou Chrome sans fenêtre, avec un serveur local qui sert le projet, le jeu et une publication générée (avec les en-têtes de son `.htaccess`, infractions à la CSP signalées). Les tests du moteur (`navigateur.js`) pilotent le vrai lecteur au clavier, hasard fixé : lecture des fichiers, accueil, publication, introduction de Wolf, sauvegardes (lecture de `captures/Sav1.sav`, allers-retours aux deux formats, emplacements et « Continuer »), menus classique et moderne, crédits, combat automatique, commandes absentes de Wolf. `tests/sonde.js` donne l'état du jeu aux tests sans `eval` (interdit par la CSP). Sans `captures/Sav1.sav` (hors dépôt), les tests qui en ont besoin sont passés. Options : `--filtre`, `--voir`, `--jeu`, `--sans-navigateur`.
- `tools/blast.py`, `tools/is3x.py` : décompression des archives InstallShield 3 (installeur).

## Méthode
1. Ne jamais deviner un format ou un comportement quand l'exe peut répondre : retrouver la fonction concernée et la lire (`tools/desasm.py`, ou Ghidra). Pour chercher, désassembler toute la section CODE dans un fichier avec les noms des imports, puis y faire des grep.
2. Vérifier sur les vraies données de Wolf (par exemple, le parseur doit finir exactement à la fin du fichier).
3. L'utilisateur compare avec le jeu original et envoie des captures : ses retours priment.
4. Rester sans dépendance externe ni étape de build tant que c'est possible (un fichier HTML/JS qu'on ouvre dans Chrome ou Edge).
5. Un commit par avancée cohérente, avec un message en français.
6. Avant de commiter une modification du moteur ou de la publication, lancer les tests (`py -3.13 tests/lancer.py`, 2 à 3 minutes) ; un comportement nouveau ou corrigé reçoit son test.

## Feuille de route
- [x] Étape 1 : visualiseur de cartes (tuiles, images des événements, transparence)
- [ ] Étape 2 : moteur sur la carte
  - [x] héros au point de départ, fenêtre de 640×480, pas de 4 × 8 px, collisions via ATR, cartes qui bouclent
  - [x] événements : choix de la page selon les conditions, plans, animation, déplacements automatiques, trajets, contact
  - [x] interpréteur de scripts : messages, choix, interrupteurs, téléportations, objets et or, images, attentes, trajets imposés
  - [x] touche d'action et arrivée sur une case (0x421279)
  - [x] fenêtres transparentes ou Windows 95 (option du projet), transitions d'écran, compagnons
  - [x] effets d'écran de la commande 29 (éclairs, tremblements, palette)
  - [x] magasins (28), changement d'équipe (23), soins (24)
  - [x] blocage du joueur pendant les scènes (commandes 36 à 39)
  - [x] véhicules (commandes 47, 48) : montée, conduite, descente, téléportation à bord
  - [x] commande 46 : interdire la téléportation magique
  - [x] commandes absentes de Wolf, lues dans l'exe et testées avec des scripts fabriqués : EXP (11), vidéo (14), PV et PM (16, 17), magie apprise (18), niveau (19), états (22), véhicules oubliés (54) ; les navigateurs ne lisent pas l'AVI : le lecteur joue une copie convertie du même nom (.mp4, .webm)
- [x] Étape 3 : menus, inventaire, sauvegarde
  - [x] menu Échap : Objets (effets hors combat), Équipement, Status, Ordre, liste des magies, System
  - [x] volume de la musique et des bruitages (ajout du lecteur, ligne Volume du menu Système, gardé dans le navigateur)
  - [x] défilement fluide (ajout du lecteur, choisi dans System, gardé dans le navigateur) : chaque sous-pas est dessiné étalé sur les « vitesse » tops qu'il dure ; la logique reste celle de l'exe
  - [x] interface moderne du menu Échap (ajout du lecteur, choisie dans System, gardée dans le navigateur, pas dans les .sav) : mêmes fenêtres, rubriques à gauche, une fenêtre par personnage avec jauges ; tous les sous-menus au même style (Objets, Magie, Équipement : liste et fenêtre de détails ; Status : une grande fenêtre ; Ordre : choix dans les fenêtres de l'équipe ; Système : ligne d'explication) ; magasins : commandes et or à gauche, liste à droite, détails de l'objet avec le nombre possédé et, pour l'équipement, ce que chaque membre porte à cet emplacement et le gain ; en combat, fenêtre de l'équipe à la taille d'origine avec jauges, commandes en colonne au-dessus, cible désignée sur le monstre (flèche) ou sur la ligne de l'allié
  - [x] écran d'accueil Nouveau / Charger, sauvegarde et chargement (format du lecteur) ; les écrans de démarrage de l'exe (logos d'ASCII et de RPG Maker) ne sont volontairement pas repris
  - [x] emplacements de sauvegarde (ajout du lecteur) : quatre parties gardées dans le navigateur (localStorage `rpg95-partie:<fichier .RPG>:<n°>`), avec équipe, niveau, date et or (pas de nom de carte : info technique, choix de l'utilisateur) ; « Continuer » à l'accueil reprend la plus récente ; l'export et l'ouverture d'un fichier .sav restent possibles ; confirmation avant de remplacer une partie ou d'abandonner celle en cours
  - [x] lire les .sav du jeu original (à bord d'un véhicule : d'après l'exe, pas encore vérifié sur un fichier)
  - [x] écrire aussi les .sav au format de l'exe (choix « Le jeu original » en enregistrant un fichier), pour reprendre dans le jeu original une partie commencée dans le lecteur ; chargement confirmé dans le jeu original par l'utilisateur (véhicules : d'après l'exe, pas encore vérifiés)
  - [x] magies hors combat (soins, états, réveil) et parchemins
  - [x] téléportation et fuite (champs magiques, commandes 34 et 45), objets de type 9
- [x] Étape 4 : combats (formules exactes reprises de l'exe)
  - [x] données (CHARA.DAT, EPARTY.DAT, MONSTPIC.DAT, décors), commande 4, rencontres aléatoires par zone
  - [x] écran, commandes, ordre des tours, coups, magies, objets, fuite, Auto Battle, victoire, niveaux, défaite
  - [x] animations des armes et des magies (anm*.bmp, tables fixes de l'exe)
- [ ] Étape 5 : musique MIDI (synthé intégré) et bruitages WAV
  - [x] musiques et bruitages de l'exe (commandes 6, 21, 32, 49, musiques système, combats, sauvegardes), synthé General MIDI simple
  - [x] banques d'échantillons : gm.dls de Windows (choisi par le joueur, gardé dans le navigateur) ou SoundFont 2
  - [x] banque libre servie avec le lecteur : GeneralUser GS 2.0.3 dans `sons/banque.sf2`
  - [x] enveloppe de hauteur des SF2 (instruments accordés par elle, ex. l'ocarina de GeneralUser GS)
  - [x] auberge (commande 27, musique système 11 jouée une fois)
  - [x] vibrato et trémolo (LFO), molette de modulation, filtre passe-bas des SF2
  - [ ] modulateurs propres aux instruments SF2 (imod, pmod)

## Points connus
- Diagnostic sur un appareil : ajouter `?debug` à l'adresse (`index.html?debug`, ou l'adresse du site suivie de `?debug`) affiche les images par seconde, la durée du dessin, l'état des canevas, l'état du script, la banque d'instruments utilisée (ou la raison de son échec) et les erreurs.
- Publication : les scripts sont appelés avec leur empreinte (`son.js?v=…`) et un `.htaccess` (Apache) demande de revalider page, scripts et réglages, pour qu'un joueur ne garde pas une ancienne version en cache. `"redirectionHttps": true` dans `parametres.json` y ajoute la redirection de http:// vers https:// et HSTS (activés pour le site de l'utilisateur ; ne pas modifier le `.htaccess` à la main, il est refait à chaque publication).
- Sécurité de la publication (`.htaccess` produit par `publier.py`) : pas de liste des dossiers, fichiers commençant par un point refusés, `nosniff`, `Referrer-Policy: same-origin`, affichage dans le cadre d'un autre site interdit (`frame-ancestors 'none'`, à assouplir si un site doit un jour intégrer le jeu), et politique de sécurité du contenu (CSP) : seuls les fichiers du site et les scripts écrits dans la page, désignés par leur empreinte (calculée à chaque publication), s'exécutent ; rien n'est chargé d'un autre site. Un nouveau `<script>` dans `lecteur.html` est pris en compte tout seul ; un attribut `onclick="…"`, un `eval` ou une ressource d'un autre site seraient bloqués. Essayé le 24/12/2026 avec un serveur local qui applique ces en-têtes : jeu, son, banque, curseurs, vidéos `blob:`, service worker et `?debug` sans aucun blocage.
- Palette : elle lit le dessin du jeu dans `buf` et écrit l'image finale dans `fin` (celui qu'on affiche), jamais dans le canevas qu'elle lit. Sur un Pixel 10a (Chrome Android), quand elle réécrivait dans `buf`, l'image d'un éclair était relue et re-teintée à chaque image : l'écran restait blanc. Tous les canevas de travail sont en mémoire vive (`willReadFrequently`).
- Les noms de fichiers sont insensibles à la casse (`mchip0.bmp` / `MCHIP0`), et certains chemins sont absolus (`C:\RPG95\Wolf\x.mid`) : ne garder que le nom.
- Le visualiseur dessine la page choisie par l'utilisateur ; le lecteur, la page choisie par les conditions.
- La durée d'un « top » dépend de la précision de `GetTickCount` (31 ms sur Windows récent, 55 ms sur Windows 95) : le lecteur laisse choisir. À confirmer en chronométrant le jeu original.
