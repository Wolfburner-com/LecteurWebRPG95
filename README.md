# Lecteur web RPG Maker 95

> **English summary.** A web player for games made with *RPG Maker 95* (ASCII, 1997). It reimplements the
> game engine (`game.exe`) in plain JavaScript, so that RPG Maker 95 games run in any modern browser,
> on desktop or mobile, without Windows 95. No build step, no dependency: open `lecteur.html` and pick a
> game folder. The project is written in French. It contains **no file from ASCII or Enterbrain**:
> you need your own game files. Developed with the help of an AI assistant (Claude, by Anthropic).
> MIT License.

Lecteur web pour les jeux créés avec **RPG Maker 95** (ASCII, 1997). Il réimplémente en JavaScript le moteur
de jeu (`game.exe`) pour jouer à ces jeux dans un navigateur récent, sur ordinateur, tablette ou
smartphone, sans Windows 95. L'éditeur (`rpg95.exe`) n'est pas concerné.

## Projet assisté par IA

Ce projet a été développé avec l'aide d'une IA, **Claude** (Anthropic), utilisée dans Claude Code.
L'IA a écrit l'essentiel du code et de la documentation, et désassemblé l'exe d'origine pour en
retrouver le comportement. L'auteur a dirigé le projet, testé chaque étape en comparant avec le jeu
original (captures et vidéos) et validé les choix. Les consignes de travail données à l'IA sont dans
[`CLAUDE.md`](CLAUDE.md).

## Ce qui fonctionne

Testé de bout en bout sur *Wolf*, le jeu de l'auteur :

- **Carte** : déplacements, collisions, cartes qui bouclent, événements et leurs conditions,
  compagnons, véhicules, transitions et effets d'écran (éclairs, tremblements, palette).
- **Scripts des événements** : messages, choix, interrupteurs, téléportations, objets, or, images,
  magasins, auberges, soins, changements d'équipe, scènes.
- **Menus** : objets, magies, équipement, status, ordre, sauvegarde et chargement.
- **Combats** : formules reprises de l'exe, magies, objets, fuite, combat automatique, animations,
  victoire et montée de niveau, rencontres aléatoires.
- **Vidéos** : les navigateurs ne lisent pas l'AVI ; placer dans le dossier du jeu une copie convertie du
  même nom (`intro.mp4` ou `intro.webm` pour `intro.avi`).
- **Son** : musiques MIDI (synthé intégré, banque SoundFont 2 ou `gm.dls` de Windows) et bruitages WAV.
- **Sauvegardes** : quatre emplacements gardés dans le navigateur, « Continuer » à l'accueil, export en fichier
  `.sav` (format propre au lecteur ou format du jeu original), et lecture des `.sav` du jeu original.

Ajouts du lecteur, tous optionnels : interface moderne des menus et des combats, défilement fluide,
traduction française des textes écrits en dur dans l'exe, curseurs dessinés pour le lecteur,
contrôles tactiles et plein écran sur mobile.

Reste à faire : les modulateurs propres à certains instruments SF2, et l'écriture des sauvegardes au
format de l'exe. La feuille de route complète est dans [`CLAUDE.md`](CLAUDE.md).

## Utilisation

1. Ouvrir `lecteur.html` dans Chrome ou Edge (aucune installation).
2. Cliquer sur **📂 Ouvrir le dossier du jeu** et choisir le dossier qui contient le fichier `.RPG`,
   les `mchip*.bmp`, `chara.bmp` et les `eve*.dat`.
3. Jouer : flèches ou ZQSD pour marcher, Entrée ou Espace pour agir, Échap pour le menu.

Rien n'est envoyé sur Internet : les fichiers sont lus dans le navigateur.

### Musique

Les musiques MIDI ont besoin d'une banque d'instruments. Au choix :

- **GeneralUser GS** (banque libre, conseillée) : la télécharger depuis
  [le dépôt de son auteur, S. Christian Collins](https://github.com/mrbumpy409/GeneralUser-GS) et la
  copier sous `sons/banque.sf2`. Elle n'est pas dans ce dépôt (32 Mo, et sa licence demande d'héberger
  sa propre copie). Elle n'est lue que si le lecteur est servi par un serveur web.
- **`gm.dls` de Windows** (`C:\Windows\System32\drivers\gm.dls`), à choisir dans la liste 🎹 : c'est le
  son d'origine. Ce fichier appartient à Microsoft et n'est jamais fourni.
- Sans banque, un synthé simple intégré prend le relais.

## Mettre son jeu en ligne

`publier.bat` (double-clic), ou `tools/publier.py <dossier du jeu> [dossier de sortie]`, génère un
dossier `publication/` à envoyer tel quel chez n'importe quel hébergeur de fichiers statiques :

- `index.html` : le lecteur en mode publication, qui n'affiche que l'écran du jeu ;
- les fichiers du jeu, sans l'exe ni les sauvegardes ;
- de quoi installer le jeu comme une application et y jouer hors connexion (site en `https://`) ;
- `parametres.json` : les réglages hors jeu (couleurs, textes en français, curseurs…) ; mettre
  `redirectionHttps` à `true` pour passer les visiteurs de `http://` à `https://` (serveur Apache) ;
- `sons/banque.sf2`, si elle est présente.

Le jeu publié ne fonctionne qu'à travers un serveur web, pas en ouvrant `index.html` par un double-clic.

**Attention aux droits :** les fichiers d'un jeu RPG Maker 95 contiennent souvent des sons, musiques et
images fournis par ASCII avec l'éditeur. Les publier relève de la responsabilité de chacun.

## Contenu du dépôt

| Fichier | Rôle |
|---|---|
| `lecteur.html` | le moteur de jeu ; chaque fonction cite la fonction de l'exe qu'elle reproduit |
| `combat.js` | les combats |
| `son.js` | musique et bruitages : WAV, séquenceur MIDI, banques DLS et SoundFont 2, synthé de secours |
| `rpg95.js` | lecture des fichiers du jeu (`.RPG`, `eve*.dat`, images) |
| `visualiseur.html` | visualiseur de cartes et d'événements |
| `FORMAT.md` | tout ce qui est connu des formats de fichiers et du comportement de l'exe, avec les adresses |
| `tools/` | outils Python : lecteur de référence, désassembleur, publication, textes, installeur |
| `tests/`, `tester.bat` | tests de non-régression (voir ci-dessous) |
| `CLAUDE.md` | consignes de travail et feuille de route |

## Tests

`tester.bat` (ou `py -3.13 tests/lancer.py --jeu "C:\chemin\du\jeu"`) lance les tests de non-régression, sans
rien installer : Python 3.13 et Edge ou Chrome suffisent. Les outils Python sont testés sur les fichiers du jeu, puis
le lecteur est piloté dans un navigateur sans fenêtre (accueil, introduction, menus, sauvegardes, combat, version
publiée avec ses protections). Les fichiers du jeu restent sur le PC : un serveur local les sert à la page de tests.
Les tests écrits pour Wolf (le jeu de l'auteur) vérifient des valeurs propres à ce jeu.

## Méthode

Aucun code ni fichier d'ASCII n'est repris. Le comportement du moteur a été retrouvé en désassemblant
l'exe d'origine et en comparant avec le jeu en marche, puis réécrit en JavaScript. Les adresses citées
dans le code et dans `FORMAT.md` permettent de vérifier chaque point. Quelques textes courts du moteur
(messages anglais affichés par le jeu) sont repris pour l'affichage.

## Licence

Le code est sous licence [MIT](LICENSE). Exception : le logo `ressources/logo.jpg` (Wolfburner Software)
reste la propriété de son auteur.

RPG Maker est une marque d'ASCII et de ses successeurs (Enterbrain, Kadokawa). Ce projet n'est ni
affilié à ces sociétés ni approuvé par elles.
