# Lecteur web pour les jeux RPG Maker 95

## But du projet
Réimplémenter en JavaScript, dans le navigateur, le **moteur de jeu** de RPG Maker 95 (`game.exe`),
pour jouer aux jeux créés avec l'éditeur sans dépendre de Windows 95. L'éditeur (`rpg95.exe`) est hors sujet.
Langue du projet, des commentaires et de l'interface : **français**.

## Fichiers de référence (hors dépôt, ne jamais les commiter)
- Jeu de test : `C:\RPG95\Wolf\`, le jeu « Wolf » de l'utilisateur (Wolf.RPG, 727 eveNNNNN.dat, mchip*.bmp, chara.bmp, .ATR, .mid, .wav).
- Exécutable de référence : `C:\RPG95\Wolf\Wolfdemo2.exe`, identique à `game_engl_123.exe` sauf quelques textes. C'est lui qu'on désassemble pour vérifier chaque comportement.
- Installation : `C:\RPG95\` (éditeur, données par défaut dans DAT, BMP, SYS\BGM, SYS\SE).
- Les ressources graphiques et sonores d'ASCII ne doivent jamais être publiées : le lecteur lit les fichiers de l'utilisateur en local.

## Contenu du dépôt
- `visualiseur.html` : étape 1 terminée. Un seul fichier, sans dépendance. On ouvre le dossier du jeu avec `<input webkitdirectory>` et il affiche les cartes, les événements et les attributs.
- `FORMAT.md` : **tout ce qui est décrypté du format**, avec les adresses dans l'exe. À tenir à jour à chaque découverte, en indiquant ce qui est vérifié et ce qui est une hypothèse.
- `tools/rpgparse.py` : lecteur Python de référence (.RPG + eve*.dat). Pratique pour explorer les données.
- `tools/desasm.py` : désassembleur (Capstone + pefile, à lancer avec `py -3.13 -P`), qui remplace objdump, absent de cette machine.
- `tools/blast.py`, `tools/is3x.py` : décompression des archives InstallShield 3 (installeur).

## Méthode
1. Ne jamais deviner un format ou un comportement quand l'exe peut répondre : retrouver la fonction concernée et la lire (`objdump -d -M intel`, ou Ghidra).
2. Vérifier sur les vraies données de Wolf (par exemple, le parseur doit finir exactement à la fin du fichier).
3. L'utilisateur compare avec le jeu original et envoie des captures : ses retours priment.
4. Rester sans dépendance externe ni étape de build tant que c'est possible (un fichier HTML/JS qu'on ouvre dans Chrome ou Edge).
5. Un commit par avancée cohérente, avec un message en français.

## Feuille de route
- [x] Étape 1 : visualiseur de cartes (tuiles, images des événements, transparence)
- [ ] Étape 2 : héros et déplacements (point de départ, fenêtre de 640×480, collisions via ATR), comportement des événements (piétinement, déplacements, choix de la page selon les conditions), interpréteur de scripts (messages, interrupteurs, conditions, téléportations, objets et or)
- [ ] Étape 3 : menus, inventaire, sauvegarde
- [ ] Étape 4 : combats (formules exactes reprises de l'exe)
- [ ] Étape 5 : musique MIDI (synthé intégré) et bruitages WAV

## Points connus
- Les noms de fichiers sont insensibles à la casse (`mchip0.bmp` / `MCHIP0`), et certains chemins sont absolus (`C:\RPG95\Wolf\x.mid`) : ne garder que le nom.
- Le visualiseur dessine la page choisie par l'utilisateur ; le vrai choix de page dépendra des interrupteurs (étape 2).
- Les animations (2 images par direction) attendent le décodage des octets 0x8B à 0x9F de l'en-tête d'événement.
