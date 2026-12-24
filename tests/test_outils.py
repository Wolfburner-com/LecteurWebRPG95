"""Tests des outils Python (tools/) sur les vrais fichiers du jeu. Lancés par tests/lancer.py, ou seuls :

    set RPG95_JEU=C:\\RPG95\\Wolf
    py -3.13 -m unittest discover -s tests -v
"""
import base64
import glob
import hashlib
import html.parser
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(RACINE, 'tools'))
import rpgparse  # noqa: E402
import textes    # noqa: E402

JEU = os.environ.get('RPG95_JEU', r'C:\RPG95\Wolf')
EXCLUS = ('.exe', '.sav', '.tmp', '.lzh', '.dll', '.ini', '.log', '.bak')


def fichier_rpg():
    r = [f for f in glob.glob(os.path.join(JEU, '*')) if f.lower().endswith('.rpg')]
    return r[0] if r else None


def evenements():
    return sorted(f for f in glob.glob(os.path.join(JEU, '*')) if re.fullmatch(r'eve\d{5}\.dat', os.path.basename(f).lower()))


@unittest.skipUnless(fichier_rpg(), f'pas de jeu dans {JEU}')
class LectureDuJeu(unittest.TestCase):
    def test_rpg_lu_jusqu_au_dernier_octet(self):
        r = rpgparse.parse_rpg(open(fichier_rpg(), 'rb').read())
        self.assertEqual(r['end'], r['size'], 'le .RPG doit être lu exactement jusqu\'à sa fin')
        self.assertTrue(r['title'])
        self.assertIn(r['start'][0] if isinstance(r['start'], (list, tuple)) else r['start']['map'], r['maps'])

    def test_tous_les_evenements_se_lisent(self):
        fichiers = evenements()
        self.assertTrue(fichiers, 'aucun eveNNNNN.dat')
        for f in fichiers:
            with self.subTest(f=os.path.basename(f)):
                self.assertIsNotNone(rpgparse.parse_event(open(f, 'rb').read()))

    def test_textes_reecrits_a_l_identique(self):
        """tools/textes.py découpe puis réécrit chaque événement : sans correction, le fichier doit rester identique."""
        for f in evenements():
            d = open(f, 'rb').read()
            with self.subTest(f=os.path.basename(f)):
                morceaux = textes.lire(d)
                self.assertIsNotNone(morceaux)
                self.assertEqual(textes.ecrire(*morceaux[:4]), d)


class ScriptsDeLaPage(html.parser.HTMLParser):
    """Contenu des <script> écrits dans la page (sans src), lu par un vrai analyseur HTML."""
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts, self.sources, self.dedans = [], [], None

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            a = dict(attrs)
            if 'src' in a:
                self.sources.append(a['src'])
            else:
                self.dedans = []

    def handle_data(self, data):
        if self.dedans is not None:
            self.dedans.append(data)

    def handle_endtag(self, tag):
        if tag == 'script' and self.dedans is not None:
            self.scripts.append(''.join(self.dedans))
            self.dedans = None


def md5_8(chemin):
    return hashlib.md5(open(chemin, 'rb').read()).hexdigest()[:8]


@unittest.skipUnless(fichier_rpg(), f'pas de jeu dans {JEU}')
class Publication(unittest.TestCase):
    """tools/publier.py : contenu du dossier à mettre en ligne et protections du .htaccess."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix='test-publication-')
        cls.sortie = os.path.join(cls.tmp, 'pub')
        cls.publier()

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @classmethod
    def publier(cls, sortie=None):
        return subprocess.run([sys.executable, os.path.join(RACINE, 'tools', 'publier.py'), JEU, sortie or cls.sortie],
                              capture_output=True, text=True, encoding='utf-8', errors='replace')

    def lire(self, nom):
        return open(os.path.join(self.sortie, nom), encoding='utf-8').read()

    def test_fichiers_attendus(self):
        for f in ('index.html', 'rpg95.js', 'combat.js', 'son.js', 'parametres.json', '.htaccess', 'jeu/liste.json'):
            self.assertTrue(os.path.isfile(os.path.join(self.sortie, f)), f)

    def test_jeu_sans_exe_ni_sauvegardes(self):
        attendus = sorted(f for f in os.listdir(JEU) if os.path.isfile(os.path.join(JEU, f))
                          and not f.lower().endswith(EXCLUS) and f.lower() != 'liste.json')
        publies = sorted(f for f in os.listdir(os.path.join(self.sortie, 'jeu')) if f != 'liste.json')
        self.assertEqual(publies, attendus)
        self.assertFalse([f for f in publies if f.lower().endswith(EXCLUS)])

    def test_liste_du_jeu(self):
        """jeu/liste.json : nom, taille et empreinte de chaque fichier (la page ne retélécharge que ce qui change)."""
        liste = json.loads(self.lire('jeu/liste.json'))
        jeu = os.path.join(self.sortie, 'jeu')
        self.assertEqual(sorted(n for n, _, _ in liste), sorted(f for f in os.listdir(jeu) if f != 'liste.json'))
        for nom, taille, empreinte in liste:
            self.assertEqual(taille, os.path.getsize(os.path.join(jeu, nom)), nom)
            self.assertEqual(empreinte, md5_8(os.path.join(jeu, nom)), nom)

    def test_page_en_mode_publication(self):
        page = self.lire('index.html')
        self.assertIn('window.PUBLICATION = "parametres.json"', page)
        self.assertIn('<body class="pub">', page)
        lecture = ScriptsDeLaPage()
        lecture.feed(page)
        for f in ('rpg95.js', 'combat.js', 'son.js'):           # scripts appelés avec leur empreinte
            self.assertIn(f'{f}?v={md5_8(os.path.join(RACINE, f))}', lecture.sources)

    def test_service_worker(self):
        if not os.path.isfile(os.path.join(self.sortie, 'sw.js')):
            self.skipTest('pas d\'icônes : publication non installable')
        sw, page = self.lire('sw.js'), self.lire('index.html')
        self.assertNotIn('/*VERSION*/', sw)
        self.assertNotIn('/*COQUILLE*/', sw)
        version = re.search(r"const NOM = BASE \+ '([0-9a-f]{8})'", sw).group(1)
        self.assertIn(f'window.PUB_SW = "sw.js?v={version}"', page)
        for f in re.findall(r'"([^"]+)"', re.search(r'const COQUILLE = \[(.*?)\];', sw).group(1)):
            self.assertTrue(f == './' or os.path.isfile(os.path.join(self.sortie, f.split('?')[0])), f)

    def test_protections_du_htaccess(self):
        h = self.lire('.htaccess')
        for ligne in ('Options -Indexes', '<FilesMatch "^\\.">', 'Require all denied',
                      'Header always set X-Content-Type-Options "nosniff"', 'Header always set Referrer-Policy "same-origin"',
                      'Header always set X-Frame-Options "DENY"'):
            self.assertIn(ligne, h)
        csp = re.search(r'Header always set Content-Security-Policy "([^"]*)"', h).group(1)
        directives = dict(d.strip().split(' ', 1) for d in csp.split(';'))
        self.assertEqual(directives['default-src'], "'self'")
        self.assertEqual(directives['frame-ancestors'], "'none'")
        self.assertEqual(directives['object-src'], "'none'")
        self.assertNotIn('unsafe-inline', directives['script-src'])
        self.assertNotIn('unsafe-eval', directives['script-src'])

    def test_empreintes_des_scripts_de_la_page(self):
        """La politique de sécurité désigne exactement les scripts écrits dans la page : sinon le jeu ne démarre pas."""
        lecture = ScriptsDeLaPage()
        lecture.feed(self.lire('index.html'))
        self.assertTrue(lecture.scripts)
        attendues = sorted("'sha256-" + base64.b64encode(hashlib.sha256(s.encode('utf-8')).digest()).decode() + "'"
                           for s in lecture.scripts)
        csp = re.search(r'Content-Security-Policy "([^"]*)"', self.lire('.htaccess')).group(1)
        script_src = next(d for d in csp.split(';') if d.strip().startswith('script-src')).split()[1:]
        self.assertEqual(sorted(x for x in script_src if x.startswith("'sha256-")), attendues)
        self.assertEqual([x for x in script_src if not x.startswith("'sha256-")], ["'self'"])

    def test_https_et_hsts_ensemble(self):
        """HSTS seulement avec la redirection https (réglage redirectionHttps de parametres.json), gardé d'une fois sur l'autre."""
        sortie = os.path.join(self.tmp, 'https')
        self.assertEqual(self.publier(sortie).returncode, 0)
        h = open(os.path.join(sortie, '.htaccess'), encoding='utf-8').read()
        self.assertNotIn('Strict-Transport-Security', h)
        self.assertNotIn('RewriteRule', h)
        p = os.path.join(sortie, 'parametres.json')
        params = json.load(open(p, encoding='utf-8'))
        params['redirectionHttps'], params['titre'] = True, 'Titre gardé'
        json.dump(params, open(p, 'w', encoding='utf-8'))
        self.assertEqual(self.publier(sortie).returncode, 0)
        h = open(os.path.join(sortie, '.htaccess'), encoding='utf-8').read()
        self.assertIn('Strict-Transport-Security "max-age=31536000"', h)
        self.assertIn('RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]', h)
        self.assertEqual(json.load(open(p, encoding='utf-8'))['titre'], 'Titre gardé')

    def test_dossier_etranger_refuse(self):
        """publier.py vide le dossier de sortie : il refuse un dossier qu'il n'a pas créé."""
        autre = os.path.join(self.tmp, 'autre')
        os.makedirs(autre)
        open(os.path.join(autre, 'important.txt'), 'w').close()
        self.assertNotEqual(self.publier(autre).returncode, 0)
        self.assertTrue(os.path.isfile(os.path.join(autre, 'important.txt')))


if __name__ == '__main__':
    unittest.main(verbosity=2)
