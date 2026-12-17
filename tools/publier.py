"""Génère le dossier à publier en ligne : index.html (lecteur.html en mode publication) et tout ce qu'il charge.

    py -3.13 tools/publier.py C:\\RPG95\\Wolf publication

Contenu du dossier produit (à copier tel quel sur un hébergement web ; il ne marche pas en double-cliquant index.html) :
  index.html            copie de lecteur.html avec window.PUBLICATION : seulement l'écran du jeu
  rpg95.js, combat.js, son.js
  parametres.json      réglages hors jeu (gardé s'il existe déjà : on peut le modifier à la main)
  logo.jpg             logo affiché au lancement (ressources/logo.jpg, ou --logo)
  sons/                banque d'instruments (sons/banque.sf2) et sa licence
  jeu/                 fichiers du jeu, sauf l'exe et les sauvegardes, et jeu/liste.json
"""
import hashlib
import argparse
import json
import os
import shutil
import stat
import sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXCLUS = ('.exe', '.sav', '.tmp', '.lzh', '.dll', '.ini', '.log', '.bak')
MARQUE = '.publication-rpg95'           # fichier témoin : on ne vide que des dossiers créés par ce script


def efface_lecture_seule(fonction, chemin, _erreur):
    """Certains fichiers de jeu sont en lecture seule (copiés d'un CD) : on retire l'attribut pour pouvoir les effacer."""
    os.chmod(chemin, stat.S_IWRITE)
    fonction(chemin)


def copie(src, dst):
    """Copie le contenu et la date de modification, sans l'attribut lecture seule de l'original.
    Garder la date permet à un outil de synchronisation de n'envoyer que les fichiers qui ont changé."""
    if os.path.isdir(dst):
        dst = os.path.join(dst, os.path.basename(src))
    shutil.copyfile(src, dst)
    st = os.stat(src)
    os.utime(dst, ns=(st.st_atime_ns, st.st_mtime_ns))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('jeu', help='dossier du jeu (celui du .RPG)')
    ap.add_argument('sortie', help='dossier à produire (vidé puis refait, sauf parametres.json)')
    ap.add_argument('--logo', default=os.path.join(RACINE, 'ressources', 'logo.jpg'), help="logo d'ouverture (aucun si le fichier manque)")
    a = ap.parse_args()

    jeu, sortie = os.path.abspath(a.jeu), os.path.abspath(a.sortie)
    fichiers = sorted(f for f in os.listdir(jeu) if os.path.isfile(os.path.join(jeu, f)))
    rpg = [f for f in fichiers if f.lower().endswith('.rpg')]
    if not rpg:
        sys.exit('Aucun fichier .RPG dans ' + jeu)
    if os.path.isdir(sortie) and os.listdir(sortie) and not os.path.exists(os.path.join(sortie, MARQUE)):
        sys.exit(f'{sortie} existe et ne vient pas de ce script : choisis un dossier vide ou nouveau.')

    params_chemin = os.path.join(sortie, 'parametres.json')
    params = json.load(open(params_chemin, encoding='utf-8')) if os.path.exists(params_chemin) else None
    if os.path.isdir(sortie):
        for f in os.listdir(sortie):
            if f in ('parametres.json', MARQUE):
                continue
            p = os.path.join(sortie, f)
            shutil.rmtree(p, onexc=efface_lecture_seule) if os.path.isdir(p) else efface_lecture_seule(os.remove, p, None)
    os.makedirs(sortie, exist_ok=True)
    open(os.path.join(sortie, MARQUE), 'w').close()

    # index.html : le lecteur, avec le marqueur qui le fait démarrer en mode publication
    html = open(os.path.join(RACINE, 'lecteur.html'), encoding='utf-8').read()
    ancre = '<script src="rpg95.js"></script>'
    assert html.count(ancre) == 1
    html = html.replace(ancre, '<script>window.PUBLICATION = "parametres.json";</script>\n' + ancre)
    # Mode publication dès le premier affichage : sans ça, l'interface du lecteur (en-tête, panneau, message
    # « Ouvre le dossier… ») apparaissait un instant, le temps que les scripts du bas de la page s'exécutent.
    assert html.count('<body>') == 1
    html = html.replace('<body>', '<body class="pub">')
    # Scripts appelés avec leur empreinte (son.js?v=1a2b3c4d) : un navigateur qui garde en cache une ancienne
    # version la recharge dès qu'elle change (des joueurs pouvaient garder un ancien son.js après une mise à jour)
    for f in ('rpg95.js', 'combat.js', 'son.js'):
        v = hashlib.md5(open(os.path.join(RACINE, f), 'rb').read()).hexdigest()[:8]
        assert html.count(f'<script src="{f}"></script>') == 1
        html = html.replace(f'<script src="{f}"></script>', f'<script src="{f}?v={v}"></script>')
        copie(os.path.join(RACINE, f), sortie)
    open(os.path.join(sortie, 'index.html'), 'w', encoding='utf-8', newline='\n').write(html)
    # Serveurs Apache : la page, les scripts et les réglages sont revalidés à chaque visite (sans effet ailleurs)
    open(os.path.join(sortie, '.htaccess'), 'w', encoding='utf-8', newline='\n').write(
        '<IfModule mod_headers.c>\n  <FilesMatch "\\.(html|js|json)$">\n    Header set Cache-Control "no-cache"\n  </FilesMatch>\n</IfModule>\n')

    # Banque d'instruments et sa licence
    os.makedirs(os.path.join(sortie, 'sons'))
    sf2 = os.path.join(RACINE, 'sons', 'banque.sf2')
    if os.path.exists(sf2):
        copie(sf2, os.path.join(sortie, 'sons'))
    else:
        print('Attention : sons/banque.sf2 absent, les musiques utiliseront le synthé simple.')
    for f in os.listdir(os.path.join(RACINE, 'sons')):
        if f.lower().startswith('licence'):
            copie(os.path.join(RACINE, 'sons', f), os.path.join(sortie, 'sons'))

    # Logo, montré seul au lancement
    logo = None
    if a.logo and os.path.exists(a.logo):
        logo = 'logo' + os.path.splitext(a.logo)[1].lower()
        copie(a.logo, os.path.join(sortie, logo))
    # Fichiers du jeu
    os.makedirs(os.path.join(sortie, 'jeu'))
    liste, total = [], 0
    for f in fichiers:
        if f.lower().endswith(EXCLUS) or f.lower() == 'liste.json':
            continue
        copie(os.path.join(jeu, f), os.path.join(sortie, 'jeu'))
        liste.append([f, os.path.getsize(os.path.join(jeu, f))])   # taille : pour la barre de chargement
        total += liste[-1][1]
    json.dump(liste, open(os.path.join(sortie, 'jeu', 'liste.json'), 'w', encoding='utf-8'), ensure_ascii=False)

    # Paramètres : ceux déjà présents sont gardés, on complète seulement ce qui manque
    defaut = {
        'titre': os.path.basename(jeu),
        'textesFrancais': True,
        'couleurs256': True,
        'topHorloge': 31.25,
        'volume': 80,
        'banque': 'sons/banque.sf2' if os.path.exists(sf2) else None,
        'jeu': 'jeu/',
        'logo': {'image': logo, 'duree': 1} if logo else None,
        'curseursJeu': True,
    }
    params = dict(defaut, **(params or {}))
    params.pop('demarrage', None)
    params.pop('curseurs', None)
    if not logo:
        params['logo'] = None
    elif params.get('logo'):
        params['logo']['image'] = logo
    json.dump(params, open(params_chemin, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

    taille = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(sortie) for f in fs)
    print(f'{len(liste)} fichiers du jeu ({total / 1e6:.1f} Mo) ; dossier complet : {taille / 1e6:.1f} Mo')
    print('Publication prête :', sortie)


if __name__ == '__main__':
    main()
