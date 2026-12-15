"""Lecteur Python de référence pour les fichiers RPG Maker 95 (.RPG et eveNNNNN.dat).

Usage : python tools/rpgparse.py C:\\RPG95\\Wolf\\Wolf.RPG
Format reconstitué d'après game.exe (voir FORMAT.md).
"""
import struct
import sys


def parse_rpg(d: bytes) -> dict:
    p = 0

    def rd(n):
        nonlocal p
        b = d[p:p + n]
        p += n
        return b

    def line():
        nonlocal p
        e = d.index(b'\n', p)
        s = d[p:e]
        p = e + 1
        return s.decode('cp1252')

    title = rd(30).split(b'\0')[0].decode('cp1252')
    ver = rd(5).split(b'\0')[0].decode()
    nmus = 12 if float(ver) >= 0.96 else 11
    music = []
    for _ in range(nmus):
        a, b = struct.unpack('<II', rd(8))
        music.append((a, b, line()))
    rd(12); rd(21); rd(4); rd(4)          # réglages système (à décoder)
    rd(0x1d28)                            # 8 personnages x 933 octets (+0 image, +4 dans l'équipe, +8 nom)
    rd(200); rd(4)                        # inventaire de départ (100 x u16), or de départ
    start = struct.unpack('<III', rd(12))  # départ : carte, x, y (0x46A290)
    maps = {}
    while p + 4 <= len(d):
        idx = struct.unpack('<I', rd(4))[0]
        h = rd(0x51)
        m = dict(idx=idx,
                 name=h[:0x15].split(b'\0')[0].decode('cp1252'),
                 type=struct.unpack_from('<I', h, 0x19)[0],
                 hdr=h)
        maps[idx] = m
        if m['type'] == 2:                # zone : pas de données de tuiles
            continue
        w, hh = struct.unpack_from('<HH', h, 0x25)
        m['w'], m['h'] = w, hh
        m['chips'] = [line() for _ in range(4)]
        n = w * hh
        t = []
        while len(t) < n:                 # couche 1 : tuile (10 bits) + répétition-1 (6 bits)
            v = struct.unpack('<H', rd(2))[0]
            t += [v & 0x3ff] * ((v >> 10) + 1)
        ev = [0] * n
        i = 0
        while i < n:                      # couche 2 : n° d'événement ; bit 15 = sauter (v&0x7fff)+1 cases
            v = struct.unpack('<H', rd(2))[0]
            if v & 0x8000:
                i += (v & 0x7fff) + 1
            else:
                ev[i] = v
                i += 1
        m['tiles'] = t[:n]
        m['events'] = ev
    return dict(title=title, version=ver, music=music, start=start, maps=maps, end=p, size=len(d))


def parse_event(d: bytes):
    if len(d) < 0x88 or struct.unpack_from('<I', d, 0)[0] != 0x88:
        return None
    pages = []
    for pg in range(4):
        g = struct.unpack_from('<H', d, 92 + 2 * pg)[0]
        pages.append(dict(
            trigger=d[12 + pg],
            cond=struct.unpack_from('<I', d, 16 + 4 * pg)[0],
            f8b=d[32 + pg], f8f=d[36 + pg], f93=d[40 + pg],
            f97=d[44 + pg], f9b=d[48 + pg], f9f=d[52 + pg],
            graphic=g,
            chara=(g & 63) if g < 0x100 else None,
            direction=(g >> 6) if g < 0x100 else None,
            tile=(g - 0x100) if g >= 0x100 else None,
        ))
    p = 0x88
    names = []
    for _ in range(4):                    # 4 chaînes (u8 longueur + octets), souvent vides
        n = d[p]
        names.append(d[p + 1:p + 1 + n])
        p += 1 + n
    return dict(pages=pages, names=names, script=d[p:])


if __name__ == '__main__':
    r = parse_rpg(open(sys.argv[1], 'rb').read())
    print(f"{r['title']} v{r['version']} · départ {r['start']} · lu {r['end']}/{r['size']} octets")
    for k, m in sorted(r['maps'].items()):
        if m['type'] == 2:
            print(f"{k:3} zone   {m['name']}")
        else:
            nev = sum(1 for e in m['events'] if e)
            print(f"{k:3} type{m['type']} {m['name']:<20} {m['w']}x{m['h']}  {nev} événements")
