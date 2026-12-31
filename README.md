# Fléchettes 501

Compteur de points pour le 501 (règles PDC), pour iPhone et iPad.

## Fonctions
- Solo ou 2 à 4 joueurs, manches et sets gagnants, finish sur un double
- Saisie en touchant la cible, correction, validation de la volée
- Propositions de finish (option), annonces en anglais ou en français avec des voix [ElevenLabs](https://elevenlabs.io), usage personnel non commercial (`tools/make-voice.py`)
- Revanche, résumé de fin de match, premier lanceur au bull ou tiré au sort
- Option : prénom des invités dit par la synthèse vocale de l’appareil
- Prénoms enregistrés au micro ou importés, partagés seulement par le dépôt privé
- Profils permanents et invités (non enregistrés), statistiques et face-à-face
- Synchronisation entre appareils par un dépôt GitHub privé
- Fonctionne hors ligne une fois installée

## Mise en ligne
Sur GitHub : **Settings → Pages → Deploy from a branch → `main` / `(root)`**.

## Synchronisation
1. Créer un dépôt **privé**, par exemple `darts-501-data`.
2. Créer une [clé d'accès *fine-grained*](https://github.com/settings/personal-access-tokens/new) limitée à ce dépôt, avec **Contents : Read and write**.
3. Sur chaque appareil, dans l'application installée : **Statistiques et profils → Synchronisation**, coller la clé.

## Installation sur iPhone / iPad
Ouvrir l'adresse de la page dans **Safari**, puis **Partager → Sur l'écran d'accueil**.

## Tests
`node --test tests/*.test.js`
