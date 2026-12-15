"""Serveur de test local (127.0.0.1) : /app/ = projet, /jeu/ = dossier du jeu, /jeu/liste.json = liste des fichiers.

Usage : py -3.13 -P tools/serveur_test.py <dossier du projet> <dossier du jeu> <port>
Sert à tester lecteur.html dans un navigateur piloté, sans boîte de dialogue de dossier.
Ne sert que sur la machine locale : les fichiers du jeu ne sortent pas.
"""
import http.server, json, os, sys, urllib.parse
APP, JEU, PORT = sys.argv[1], sys.argv[2], int(sys.argv[3])
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = urllib.parse.unquote(urllib.parse.urlparse(path).path)
        for pre, root in (('/app/', APP), ('/jeu/', JEU)):
            if p.startswith(pre):
                return os.path.join(root, os.path.normpath(p[len(pre):]).lstrip('\\/.'))
        return os.path.join(APP, 'introuvable')
    def do_GET(self):
        if self.path == '/jeu/liste.json':
            b = json.dumps(sorted(os.listdir(JEU))).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(b); return
        super().do_GET()
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
