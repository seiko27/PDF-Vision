# PDF-Vision

Éditeur et outil de signature PDF qui fonctionne entièrement dans le navigateur : ouvrez `index.html`, aucun document n'est envoyé sur un serveur. Une connexion est nécessaire au chargement pour récupérer les bibliothèques (pdf.js, pdf-lib, fontkit, forge).

## Fonctions
- Modifier, déplacer ou supprimer le texte existant ; ajouter texte, images, dessins, formes
- Surligner, souligner, barrer, caviarder ; remplir les formulaires ; rechercher
- Réordonner, pivoter, dupliquer, supprimer, fusionner des pages ; numérotation et filigrane
- Exporter une page en PNG ou le texte en `.txt`
- **Signer** : signature visible dessinée, tapée ou importée
- **Sceller** : signature cryptographique PAdES, avec un certificat personnel ou un fichier `.p12` / `.pfx` (clé RSA)
- **Vérifier** : contrôle de l'intégrité des signatures d'un PDF

## Limites
- Un certificat personnel garantit l'intégrité du fichier, pas l'identité du signataire. Il n'y a ni horodatage qualifié ni contrôle de révocation.
- Le texte situé dans des objets imbriqués peut être masqué sans être retiré du fichier ; l'application le signale. Utilisez « Caviarder » pour les données confidentielles.
- Les PDF protégés par mot de passe peuvent être lus mais pas réenregistrés.

## Code
`js/core.js` (état, affichage), `editor.js` (détection et conversion), `tools.js` (objets), `pages.js`, `textops.js` (retrait du texte), `export.js`, `signature.js`, `certify.js`, `main.js` (interface).
