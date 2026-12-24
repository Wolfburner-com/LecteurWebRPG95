// Sonde des tests, ajoutée par tests/navigateur.js dans la page du lecteur une fois chargée : elle donne aux tests
// l'état du jeu (variables G et SON du lecteur) sans eval, que la politique de sécurité de la publication interdit.
// Un fichier du même site est permis par cette politique (script-src 'self').
'use strict';
window.__sonde = {
  G: () => (typeof G === 'undefined' ? undefined : G),
  SON: () => (typeof SON === 'undefined' ? undefined : SON),
};
