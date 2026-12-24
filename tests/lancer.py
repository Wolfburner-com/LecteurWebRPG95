"""Tests de non-régression du lecteur : outils Python, puis moteur dans un navigateur sans fenêtre.

    py -3.13 tests/lancer.py                    tous les tests, jeu C:\\RPG95\\Wolf
    py -3.13 tests/lancer.py --jeu D:\\MonJeu     un autre dossier de jeu
    py -3.13 tests/lancer.py --voir             navigateur visible (pour regarder les tests se dérouler)
    py -3.13 tests/lancer.py --filtre combat    seulement les tests du navigateur dont le nom contient « combat »
    py -3.13 tests/lancer.py --sans-navigateur  seulement les tests Python

Aucune dépendance : Python 3.13 et Edge ou Chrome déjà installés. Les fichiers du jeu restent sur ce PC : un
serveur local (127.0.0.1, port libre) les sert à la page de tests, qui renvoie ses résultats à ce script.
Les tests qui ont besoin de la sauvegarde du jeu original (--sauvegarde, captures/Sav1.sav par défaut) sont
passés si elle manque. Code de sortie : 0 si tout réussit, 1 sinon.
"""
import argparse
import http.server
import json
import mimetypes
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.parse

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
NAVIGATEURS = [
    os.path.join(os.environ.get(v, 'C:\\'), *chemin)
    for chemin in (('Microsoft', 'Edge', 'Application', 'msedge.exe'), ('Google', 'Chrome', 'Application', 'chrome.exe'))
    for v in ('ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA')
]
mimetypes.add_type('text/javascript', '.js')      # le registre de Windows peut dire autre chose
mimetypes.add_type('application/json', '.json')


def entetes_htaccess(dossier):
    """En-têtes « Header always set » du .htaccess de la publication, comme Apache les enverrait. Pour les tests, la
    page doit pouvoir s'afficher dans un cadre (frame-ancestors, X-Frame-Options retirés), et chaque infraction à la
    politique de sécurité du contenu est signalée au serveur (report-uri)."""
    t = open(os.path.join(dossier, '.htaccess'), encoding='utf-8').read()
    r = []
    for nom, valeur in re.findall(r'^\s*Header always set (\S+) "(.*)"\s*$', t, re.M):
        if nom == 'X-Frame-Options':
            continue
        if nom == 'Content-Security-Policy':
            valeur = re.sub(r";\s*frame-ancestors [^;]*", '', valeur) + '; report-uri /csp'
        r.append((nom, valeur))
    return r


class Serveur(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, jeu, sauvegarde, publication):
        super().__init__(('127.0.0.1', 0), Gestion)
        self.jeu, self.sauvegarde, self.publication = jeu, sauvegarde, publication
        self.messages = queue.Queue()                 # ('journal', ligne) ou ('fin', résultats)
        self.rapports_csp = []
        self.entetes_pub = entetes_htaccess(publication) if publication else []


class Gestion(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def chemin_local(self):
        """Adresse → fichier : /app/ projet, /jeu/ dossier du jeu, /pub/ publication générée, /donnees/sav1.sav."""
        p = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if p == '/donnees/sav1.sav':
            return self.server.sauvegarde
        for prefixe, racine in (('/app/', RACINE), ('/jeu/', self.server.jeu), ('/pub/', self.server.publication)):
            if racine and p.startswith(prefixe):
                reste = p[len(prefixe):]
                if any(x in ('..', '') or x.startswith('.') for x in reste.split('/')[:-1]) or reste.startswith('.'):
                    return None
                f = os.path.normpath(os.path.join(racine, reste or 'index.html'))
                return f if f.startswith(os.path.normpath(racine)) else None
        return None

    def do_GET(self):
        p = urllib.parse.urlsplit(self.path).path
        if p == '/jeu/liste.json':                    # liste des fichiers du jeu, comme tools/serveur_test.py
            return self.repondre(200, json.dumps(sorted(os.listdir(self.server.jeu))).encode(), 'application/json')
        if p == '/csp-rapports':
            return self.repondre(200, json.dumps(self.server.rapports_csp).encode(), 'application/json')
        f = self.chemin_local()
        if not f or not os.path.isfile(f):
            return self.repondre(404, b'introuvable', 'text/plain')
        genre = mimetypes.guess_type(f)[0] or 'application/octet-stream'
        self.repondre(200, open(f, 'rb').read(), genre, p.startswith('/pub/'))

    def do_POST(self):
        corps = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        p = urllib.parse.urlsplit(self.path).path
        if p == '/csp':
            self.server.rapports_csp.append(corps.decode('utf-8', 'replace'))
        elif p == '/journal':
            self.server.messages.put(('journal', corps.decode('utf-8')))
        elif p == '/resultats':
            self.server.messages.put(('fin', json.loads(corps)))
        self.repondre(204, b'', 'text/plain')

    def repondre(self, code, corps, genre, publication=False):
        self.send_response(code)
        self.send_header('Content-Type', genre)
        self.send_header('Content-Length', str(len(corps)))
        self.send_header('Cache-Control', 'no-store')
        if publication:
            for nom, valeur in self.server.entetes_pub:
                self.send_header(nom, valeur)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(corps)


def tests_python(jeu):
    print('== Outils Python')
    os.environ['RPG95_JEU'] = jeu
    sys.path.insert(0, ICI)
    suite = unittest.defaultTestLoader.discover(ICI, pattern='test_*.py', top_level_dir=ICI)
    r = unittest.TextTestRunner(verbosity=2, stream=sys.stdout).run(suite)
    return r.wasSuccessful()


def tests_navigateur(o):
    navigateur = o.navigateur or next((n for n in NAVIGATEURS if os.path.isfile(n)), None)
    if not navigateur:
        print('Ni Edge ni Chrome trouvé : tests du navigateur impossibles (--navigateur pour en donner un).')
        return False
    sauvegarde = o.sauvegarde if os.path.isfile(o.sauvegarde) else None
    with tempfile.TemporaryDirectory(prefix='tests-rpg95-') as tmp:
        print('\n== Publication générée pour les tests')
        publication = os.path.join(tmp, 'publication')
        r = subprocess.run([sys.executable, os.path.join(RACINE, 'tools', 'publier.py'), o.jeu, publication],
                           capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode:
            print(r.stdout, r.stderr)
            return False
        serveur = Serveur(o.jeu, sauvegarde, publication)
        threading.Thread(target=serveur.serve_forever, daemon=True).start()
        params = urllib.parse.urlencode({'filtre': o.filtre or '', 'sauvegarde': '1' if sauvegarde else ''})
        adresse = f'http://127.0.0.1:{serveur.server_port}/app/tests/navigateur.html?{params}'
        print(f'\n== Moteur, dans {os.path.basename(navigateur)}' + ('' if sauvegarde else ' (sans sauvegarde du jeu original)'))
        profil = os.path.join(tmp, 'profil')
        ordre = [navigateur, f'--user-data-dir={profil}', '--no-first-run', '--no-default-browser-check',
                 '--disable-extensions', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
                 '--window-size=1280,1000', adresse]
        if not o.voir:
            ordre.insert(1, '--headless=new')
        proc = subprocess.Popen(ordre, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        fin, debut = None, time.time()
        try:
            while fin is None:
                try:
                    genre, valeur = serveur.messages.get(timeout=1)
                except queue.Empty:
                    if time.time() - debut > o.delai:
                        print(f'Délai de {o.delai} s dépassé : tests interrompus.')
                        break
                    if proc.poll() is not None:
                        print('Le navigateur s\'est fermé avant la fin des tests.')
                        break
                    continue
                if genre == 'journal':
                    print(valeur, flush=True)
                else:
                    fin = valeur
        finally:
            subprocess.run(['taskkill', '/T', '/F', '/PID', str(proc.pid)], capture_output=True)
            proc.wait()
            serveur.shutdown()
            time.sleep(1)                                 # le navigateur libère son profil avant l'effacement
    if fin is None:
        return False
    ok = sum(1 for t in fin if t['etat'] == 'ok')
    passes = sum(1 for t in fin if t['etat'] == 'passé')
    echecs = [t for t in fin if t['etat'] == 'échec']
    print(f'\n{ok} réussis, {len(echecs)} en échec, {passes} passés ({time.time() - debut:.0f} s)')
    return not echecs and bool(fin)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('--jeu', default=r'C:\RPG95\Wolf', help='dossier du jeu (celui du .RPG)')
    a.add_argument('--sauvegarde', default=os.path.join(RACINE, 'captures', 'Sav1.sav'),
                   help='sauvegarde du jeu original pour les tests de chargement')
    a.add_argument('--navigateur', help='chemin de msedge.exe ou chrome.exe (sinon cherché dans Program Files)')
    a.add_argument('--filtre', help='seulement les tests du navigateur dont le nom contient ce texte')
    a.add_argument('--voir', action='store_true', help='navigateur visible')
    a.add_argument('--sans-navigateur', action='store_true', help='seulement les tests Python')
    a.add_argument('--delai', type=int, default=900, help='durée maximale des tests du navigateur, en secondes')
    o = a.parse_args()
    sys.stdout.reconfigure(encoding='utf-8', line_buffering=True)
    o.jeu = os.path.abspath(o.jeu)
    if not os.path.isdir(o.jeu) or not any(f.lower().endswith('.rpg') for f in os.listdir(o.jeu)):
        sys.exit(f'Pas de fichier .RPG dans {o.jeu} : donner le dossier du jeu avec --jeu.')
    ok = True
    if not o.filtre:
        ok = tests_python(o.jeu)
    if not o.sans_navigateur:
        ok = tests_navigateur(o) and ok
    print('\nTOUS LES TESTS RÉUSSISSENT' if ok else '\nDES TESTS ÉCHOUENT')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
