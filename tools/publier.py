"""Génère le dossier à publier en ligne : game.html (lecteur.html en mode publication) et tout ce qu'il charge.

    py -3.13 tools/publier.py C:\\RPG95\\Wolf publication

Contenu du dossier produit (à copier tel quel sur un hébergement web ; il ne marche pas en double-cliquant game.html) :
  game.html            copie de lecteur.html avec window.PUBLICATION : seulement l'écran du jeu
  rpg95.js, combat.js, son.js
  parametres.json      réglages hors jeu (gardé s'il existe déjà : on peut le modifier à la main)
  logo.jpg             logo affiché avant les écrans de démarrage (ressources/logo.jpg, ou --logo)
  demarrage/           écrans ASCII et RPG Maker 95, extraits de l'exe du jeu (bitmaps 1 et 2)
  curseurs/            curseurs de souris de l'exe (n°.cur)
  sons/                banque d'instruments (sons/banque.sf2) et sa licence
  jeu/                 fichiers du jeu, sauf l'exe et les sauvegardes, et jeu/liste.json
"""
import argparse
import json
import os
import shutil
import stat
import struct
import sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXCLUS = ('.exe', '.sav', '.tmp', '.lzh', '.dll', '.ini', '.log', '.bak')
MARQUE = '.publication-rpg95'           # fichier témoin : on ne vide que des dossiers créés par ce script


def bitmaps_exe(chemin):
    """Bitmaps (RT_BITMAP) d'un exe Windows, en fichiers .bmp complets : {n°: octets}."""
    import pefile
    pe = pefile.PE(chemin, fast_load=False)
    out = {}
    res = getattr(pe, 'DIRECTORY_ENTRY_RESOURCE', None)
    for t in (res.entries if res else []):
        if t.id != 2:                    # RT_BITMAP
            continue
        for e in t.directory.entries:
            d = e.directory.entries[0].data.struct
            dib = pe.get_data(d.OffsetToData, d.Size)
            taille, = struct.unpack_from('<I', dib, 0)
            bpp, comp, nb = struct.unpack_from('<H', dib, 14)[0], struct.unpack_from('<I', dib, 16)[0], struct.unpack_from('<I', dib, 32)[0]
            npal = nb or (1 << bpp if bpp <= 8 else 0)
            debut = 14 + taille + 4 * npal + (12 if comp == 3 else 0)
            out[e.id] = b'BM' + struct.pack('<IHHI', 14 + len(dib), 0, 0, debut) + dib
    return out


def curseurs_exe(chemin):
    """Curseurs (RT_CURSOR) d'un exe Windows, en fichiers .cur : {n°: octets}. La ressource commence par le point
    chaud (deux u16) suivi de l'image ; le fichier .cur met le point chaud dans son entrée de répertoire."""
    import pefile
    pe = pefile.PE(chemin, fast_load=False)
    out = {}
    res = getattr(pe, 'DIRECTORY_ENTRY_RESOURCE', None)
    for t in (res.entries if res else []):
        if t.id != 1:                    # RT_CURSOR
            continue
        for e in t.directory.entries:
            d = e.directory.entries[0].data.struct
            r = pe.get_data(d.OffsetToData, d.Size)
            hx, hy = struct.unpack_from('<HH', r, 0)
            dib = r[4:]
            w, h2 = struct.unpack_from('<ii', dib, 4)
            out[e.id] = struct.pack('<HHH', 0, 2, 1) + struct.pack('<BBBBHHII', w & 255, (h2 // 2) & 255, 0, 0, hx, hy, len(dib), 22) + dib
    return out


def efface_lecture_seule(fonction, chemin, _erreur):
    """Certains fichiers de jeu sont en lecture seule (copiés d'un CD) : on retire l'attribut pour pouvoir les effacer."""
    os.chmod(chemin, stat.S_IWRITE)
    fonction(chemin)


def copie(src, dst):
    """Copie le contenu seulement, sans l'attribut lecture seule de l'original."""
    if os.path.isdir(dst):
        dst = os.path.join(dst, os.path.basename(src))
    shutil.copyfile(src, dst)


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

    # game.html : le lecteur, avec le marqueur qui le fait démarrer en mode publication
    html = open(os.path.join(RACINE, 'lecteur.html'), encoding='utf-8').read()
    ancre = '<script src="rpg95.js"></script>'
    assert html.count(ancre) == 1
    html = html.replace(ancre, '<script>window.PUBLICATION = "parametres.json";</script>\n' + ancre)
    open(os.path.join(sortie, 'game.html'), 'w', encoding='utf-8', newline='\n').write(html)
    for f in ('rpg95.js', 'combat.js', 'son.js'):
        copie(os.path.join(RACINE, f), sortie)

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

    # Logo, et écrans de démarrage tirés de l'exe (qui, lui, n'est pas publié)
    logo = None
    if a.logo and os.path.exists(a.logo):
        logo = 'logo' + os.path.splitext(a.logo)[1].lower()
        copie(a.logo, os.path.join(sortie, logo))
    demarrage, curseurs = [], {}
    for f in fichiers:
        if f.lower().endswith('.exe'):
            try:
                bm = bitmaps_exe(os.path.join(jeu, f))
            except Exception as e:
                print('Exe illisible :', f, e)
                continue
            try:                         # curseurs de souris du jeu (flèche, main, Auto Battle)
                cs = curseurs_exe(os.path.join(jeu, f))
            except Exception:
                cs = {}
            if cs:
                os.makedirs(os.path.join(sortie, 'curseurs'), exist_ok=True)
                for n, octets in cs.items():
                    open(os.path.join(sortie, 'curseurs', f'{n}.cur'), 'wb').write(octets)
                    curseurs[str(n)] = f'curseurs/{n}.cur'
            if 1 in bm and 2 in bm:
                os.makedirs(os.path.join(sortie, 'demarrage'))
                for n, nom in ((1, 'ascii.bmp'), (2, 'rpgmaker.bmp')):
                    open(os.path.join(sortie, 'demarrage', nom), 'wb').write(bm[n])
                    demarrage.append('demarrage/' + nom)
                break
    if not demarrage:
        print("Pas d'exe avec les écrans de démarrage : ils ne seront pas montrés.")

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
        'demarrage': demarrage,
        'curseursJeu': True,
        'curseurs': curseurs,
    }
    params = dict(defaut, **(params or {}))
    params['demarrage'] = demarrage            # suit toujours ce qui a été extrait
    params['curseurs'] = curseurs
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
