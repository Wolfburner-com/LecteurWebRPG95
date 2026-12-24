"""Génère le dossier à publier en ligne : index.html (lecteur.html en mode publication) et tout ce qu'il charge.

    py -3.13 tools/publier.py C:\\RPG95\\Wolf publication

Contenu du dossier produit (à copier tel quel sur un hébergement web ; il ne marche pas en double-cliquant index.html) :
  index.html            copie de lecteur.html avec window.PUBLICATION : seulement l'écran du jeu
  rpg95.js, combat.js, son.js
  parametres.json      réglages hors jeu (gardé s'il existe déjà : on peut le modifier à la main)
  manifest.json, sw.js, icone-*.png   application installable, jouable hors connexion (ressources/icone-*.png)
  logo.jpg             logo affiché au lancement (ressources/logo.jpg, ou --logo)
  sons/                banque d'instruments (sons/banque.sf2) et sa licence
  jeu/                 fichiers du jeu, sauf l'exe et les sauvegardes, et jeu/liste.json
"""
import argparse
import base64
import hashlib
import html as html_mod
import json
import os
import re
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


def empreinte(*chemins):
    h = hashlib.md5()
    for c in chemins:
        h.update(open(c, 'rb').read())
    return h.hexdigest()[:8]


def politique_contenu(html):
    """Politique de sécurité du contenu (CSP) : seuls les fichiers du site et les scripts écrits dans la page, désignés
    par leur empreinte, peuvent s'exécuter ; rien n'est chargé d'un autre site. Images en data: (curseurs du lecteur)
    et blob: (images lues), vidéos en blob:. La page ne peut pas être affichée dans le cadre d'un autre site."""
    scripts = re.findall(r'<script>(.*?)</script>', html, re.S)
    assert len(scripts) == html.count('<script') - html.count('<script src='), 'script inattendu dans la page'
    empreintes = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode('utf-8')).digest()).decode() + "'"
                          for s in scripts)
    return '; '.join([
        "default-src 'self'", f"script-src 'self' {empreintes}", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'",
        "form-action 'none'", "frame-ancestors 'none'"])


def htaccess(html, https):
    """Réglages des serveurs Apache (sans effet ailleurs)."""
    t = ['# Produit par tools/publier.py : ne pas modifier à la main, il est refait à chaque publication.',
         '# Pas de liste des fichiers d\'un dossier (jeu/, sons/)',
         'Options -Indexes',
         '# Fichiers dont le nom commence par un point (.htaccess, .publication-rpg95) : jamais servis',
         '<FilesMatch "^\\.">', '  Require all denied', '</FilesMatch>']
    if https:                       # redirection vers https:// si parametres.json la demande
        t += ['<IfModule mod_rewrite.c>', '  RewriteEngine On', '  RewriteCond %{SERVER_PORT} =80',
              '  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]', '</IfModule>']
    t += ['<IfModule mod_headers.c>',
          '  # La page, les scripts et les réglages sont revalidés à chaque visite',
          '  <FilesMatch "\\.(html|js|json)$">', '    Header set Cache-Control "no-cache"', '  </FilesMatch>',
          '  # Sécurité : type des fichiers respecté, adresse de la page gardée pour le site lui-même,',
          '  # pas d\'affichage dans le cadre d\'un autre site, politique de sécurité du contenu',
          '  Header always set X-Content-Type-Options "nosniff"',
          '  Header always set Referrer-Policy "same-origin"',
          '  Header always set X-Frame-Options "DENY"',
          f'  Header always set Content-Security-Policy "{politique_contenu(html)}"']
    if https:                       # le navigateur n'utilise plus que https:// pendant un an
        t += ['  Header always set Strict-Transport-Security "max-age=31536000"']
    t += ['</IfModule>']
    return '\n'.join(t) + '\n'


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
    coquille = ['./', 'parametres.json', 'jeu/liste.json']      # ce que sw.js garde pour jouer hors connexion
    for f in ('rpg95.js', 'combat.js', 'son.js'):
        v = empreinte(os.path.join(RACINE, f))
        coquille.append(f'{f}?v={v}')
        assert html.count(f'<script src="{f}"></script>') == 1
        html = html.replace(f'<script src="{f}"></script>', f'<script src="{f}?v={v}"></script>')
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
        # taille : pour la barre de chargement ; empreinte : le navigateur garde le fichier tant qu'elle ne change pas
        liste.append([f, os.path.getsize(os.path.join(jeu, f)), empreinte(os.path.join(jeu, f))])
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
        'redirectionHttps': False,      # true : le .htaccess envoie http:// vers https:// (le site doit avoir un certificat)
    }
    params = dict(defaut, **(params or {}))
    params.pop('demarrage', None)
    params.pop('curseurs', None)
    if not logo:
        params['logo'] = None
    elif params.get('logo'):
        params['logo']['image'] = logo
    json.dump(params, open(params_chemin, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

    # Application installable : manifeste, icônes et service worker (sans les icônes, le jeu reste une simple page)
    icones = [os.path.join(RACINE, 'ressources', f'icone-{n}.png') for n in (192, 512, 180)]
    if logo:
        coquille.append(logo)
    entete = ''
    if os.path.exists(sf2):
        entete += f"<script>window.PUB_VERSIONS = {json.dumps({'sons/banque.sf2': empreinte(sf2)})};</script>\n"
    if all(os.path.exists(i) for i in icones):
        for i in icones:
            copie(i, sortie)
            coquille.append(os.path.basename(i))
        manifeste = {
            'name': params['titre'], 'short_name': params['titre'], 'lang': 'fr', 'start_url': './', 'scope': './',
            'display': 'fullscreen', 'orientation': 'landscape', 'background_color': '#000000', 'theme_color': '#000000',
            'categories': ['games'],
            'icons': [{'src': f'icone-{n}.png', 'sizes': f'{n}x{n}', 'type': 'image/png', 'purpose': p}
                      for n in (192, 512) for p in ('any', 'maskable')],
        }
        json.dump(manifeste, open(os.path.join(sortie, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        coquille.append('manifest.json')
        titre = html_mod.escape(params['titre'], quote=True)
        entete += ('<link rel="manifest" href="manifest.json">\n<link rel="apple-touch-icon" href="icone-180.png">\n'
                   '<link rel="icon" type="image/png" href="icone-192.png">\n<meta name="theme-color" content="#000000">\n'
                   '<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n'
                   f'<meta name="apple-mobile-web-app-title" content="{titre}">\n')
    else:
        print('Attention : ressources/icone-*.png absents, le jeu ne sera pas installable comme une application.')
    assert html.count('</head>') == 1
    html = html.replace('</head>', entete + '</head>')
    if 'manifest.json' in coquille:
        # empreinte de tout ce que sw.js garde ; la page l'appelle par sw.js?v=empreinte
        version = hashlib.md5((html + empreinte(*(os.path.join(sortie, c.split('?')[0]) for c in coquille if c != './'),
                                                os.path.join(RACINE, 'tools', 'sw.js'))).encode('utf-8')).hexdigest()[:8]
        html = html.replace('</head>', f'<script>window.PUB_SW = "sw.js?v={version}";</script>\n</head>')
        sw = open(os.path.join(RACINE, 'tools', 'sw.js'), encoding='utf-8').read()
        sw = sw.replace('/*COQUILLE*/', ', '.join(json.dumps(c) for c in coquille)).replace('/*VERSION*/', version)
        open(os.path.join(sortie, 'sw.js'), 'w', encoding='utf-8', newline='\n').write(sw)
    open(os.path.join(sortie, 'index.html'), 'w', encoding='utf-8', newline='\n').write(html)
    # Écrit en dernier : il contient l'empreinte des scripts de la page terminée
    open(os.path.join(sortie, '.htaccess'), 'w', encoding='utf-8', newline='\n').write(htaccess(html, params['redirectionHttps']))

    taille =sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(sortie) for f in fs)
    print(f'{len(liste)} fichiers du jeu ({total / 1e6:.1f} Mo) ; dossier complet : {taille / 1e6:.1f} Mo')
    print('Publication prête :', sortie)


if __name__ == '__main__':
    main()
