@echo off
rem Génère le dossier "publication" à mettre en ligne (index.html et tout ce qu'il charge).
rem Usage : double-clic (jeu C:\RPG95\Wolf), ou publier.bat "C:\chemin\du\jeu" [dossier de sortie]
chcp 65001 >nul
cd /d "%~dp0"
set "JEU=%~1"
if "%JEU%"=="" set "JEU=C:\RPG95\Wolf"
set "SORTIE=%~2"
if "%SORTIE%"=="" set "SORTIE=publication"
echo Jeu    : %JEU%
echo Sortie : %SORTIE%
echo.
py -3.13 tools\publier.py "%JEU%" "%SORTIE%"
if errorlevel 1 (
  echo.
  echo La generation a echoue : voir le message ci-dessus.
) else (
  echo.
  echo Termine. Copie le contenu du dossier "%SORTIE%" sur ton hebergement web.
)
pause
