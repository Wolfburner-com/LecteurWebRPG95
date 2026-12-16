"""Textes affichés d'un jeu RPG Maker 95 : extraction pour relecture, puis réécriture des eveNNNNN.dat.

  py -3.13 -P tools/textes.py extraire <dossier du jeu> <sortie.json>
  py -3.13 -P tools/textes.py appliquer <dossier du jeu> <corrections.json>

Format des événements : voir FORMAT.md (« eveNNNNN.dat »). La table des textes suit les commandes :
un octet n°, le texte terminé par 0 ; un octet 0x1A la termine ; le u32 en +132 vaut la somme des
(longueur + 2) des textes, plus 1 pour l'octet 0x1A (0x42FF3F ; vérifié sur les 727 fichiers de Wolf). Seuls les textes changent ; tout le reste est recopié tel quel.
"""
import glob
import json
import os
import shutil
import struct
import sys

# commandes dont p1 est un texte affiché (les autres textes sont des noms de fichiers : 6, 21, 26, 49)
AFFICHES = {1: 'message', 2: 'choix', 27: 'auberge', 28: 'magasin'}


def lire(d: bytes):
    """Découpe un eveNNNNN.dat : (avant la table, textes {n°: octets}, ordre des n°, fin du fichier, commandes)."""
    if len(d) < 0x88 or struct.unpack_from('<I', d, 0)[0] != 0x88:
        return None
    p = 0x88
    for _ in range(4):
        p += 1 + d[p]
    cmds = []
    for i in range(4):
        n = struct.unpack_from('<I', d, 116 + 4 * i)[0]
        for k in range(n):
            op, p1, p2, p3 = struct.unpack_from('<4i', d, p)
            cmds.append((i, k, op, p1, p2, p3))
            p += 20
    debut = p
    taille = struct.unpack_from('<I', d, 132)[0]
    textes, ordre, lu, prev = {}, [], 0, -1
    while p < len(d):
        k = d[p]
        p += 1
        if k == 0x1A:
            lu += 1
            if prev != 0x19 or lu >= taille:
                break
        e = d.find(b'\0', p)
        if e < 0:
            e = len(d)
        textes[k] = d[p:e]
        ordre.append(k)
        lu += e - p + 2
        p = e + 1
        prev = k
    return d[:debut], textes, ordre, d[p:], cmds


def ecrire(avant: bytes, textes: dict, ordre: list, fin: bytes) -> bytes:
    table = b''.join(bytes([k]) + textes[k] + b'\0' for k in ordre) + b'\x1a'
    taille = sum(len(textes[k]) + 2 for k in ordre) + 1
    avant = bytearray(avant)
    struct.pack_into('<I', avant, 132, taille)
    return bytes(avant) + table + fin


def extraire(dossier, sortie):
    out = []
    for f in sorted({os.path.normcase(x): x for x in glob.glob(os.path.join(dossier, 'eve*.dat')) + glob.glob(os.path.join(dossier, 'EVE*.DAT'))}.values()):
        d = open(f, 'rb').read()
        r = lire(d)
        if not r:
            continue
        avant, textes, ordre, fin, cmds = r
        assert ecrire(avant, textes, ordre, fin) == d, f'relecture différente : {f}'
        usages = {}
        for pg, k, op, p1, p2, p3 in cmds:
            if op in AFFICHES and p1 in textes:
                usages.setdefault(p1, set()).add(AFFICHES[op])
        for n, u in sorted(usages.items()):
            out.append(dict(fichier=os.path.basename(f), n=n, usage=sorted(u), texte=textes[n].decode('cp1252')))
    json.dump(out, open(sortie, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(len(out), 'textes affichés')


def appliquer(dossier, corrections):
    """corrections : liste de {fichier, n, avant, apres}. Le texte actuel doit valoir « avant »."""
    cor = json.load(open(corrections, encoding='utf-8'))
    par_fichier = {}
    for c in cor:
        par_fichier.setdefault(c['fichier'], []).append(c)
    sauve = os.path.join(dossier, 'sauvegarde-textes')
    os.makedirs(sauve, exist_ok=True)
    for nom, liste in par_fichier.items():
        f = os.path.join(dossier, nom)
        d = open(f, 'rb').read()
        avant, textes, ordre, fin, _ = lire(d)
        for c in liste:
            actuel = textes[c['n']].decode('cp1252')
            if actuel != c['avant']:
                raise SystemExit(f"{nom} n° {c['n']} : le texte a changé, rien n'est écrit pour ce fichier")
            textes[c['n']] = c['apres'].encode('cp1252')
        nouveau = ecrire(avant, textes, ordre, fin)
        r = lire(nouveau)
        assert r and all(r[1][c['n']] == c['apres'].encode('cp1252') for c in liste) and r[3] == fin
        if not os.path.exists(os.path.join(sauve, nom)):
            shutil.copy2(f, os.path.join(sauve, nom))
        open(f, 'wb').write(nouveau)
    print(len(cor), 'textes corrigés dans', len(par_fichier), 'fichiers ; originaux dans', sauve)


if __name__ == '__main__':
    {'extraire': extraire, 'appliquer': appliquer}[sys.argv[1]](sys.argv[2], sys.argv[3])
