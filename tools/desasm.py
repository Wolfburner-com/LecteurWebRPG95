"""Désassemble une portion de l'exe du jeu (syntaxe Intel), en remplacement d'objdump.

Usage : py -3.13 tools/desasm.py EXE ADRESSE [NB_OCTETS]
  ADRESSE en hexadécimal (VA, ex. 41BC94), NB_OCTETS par défaut 0x200.
Exemple : py -3.13 tools/desasm.py C:/RPG95/Wolf/Wolfdemo2.exe 41BC94 400
Dépendances : pip install --user capstone pefile
"""
import sys

import capstone
import pefile


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    pe = pefile.PE(sys.argv[1])
    base = pe.OPTIONAL_HEADER.ImageBase
    va = int(sys.argv[2], 16)
    taille = int(sys.argv[3], 16) if len(sys.argv) > 3 else 0x200
    image = pe.get_memory_mapped_image()
    code = image[va - base:va - base + taille]
    md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_32)
    for ins in md.disasm(code, va):
        print(f"{ins.address:08x}  {ins.mnemonic:<6} {ins.op_str}")


if __name__ == "__main__":
    main()
