@echo off
rem Tests de non-régression : outils Python, puis moteur dans Edge ou Chrome sans fenêtre (2 à 3 minutes).
rem Usage : double-clic (jeu C:\RPG95\Wolf), ou tester.bat --jeu "C:\chemin\du\jeu" (autres options : tester.bat --help)
chcp 65001 >nul
cd /d "%~dp0"
py -3.13 tests\lancer.py %*
pause
