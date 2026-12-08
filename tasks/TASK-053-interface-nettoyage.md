---
id: TASK-053
title: Interface — images, retrait Focus/Journal/Ctrl+K, suivi auto du dossier, menu « + », modèle + effort
status: todo
phase: 5
agent: ui
model: opus
depends_on: []
branch: task/TASK-053-interface-nettoyage
---

## Objectif (demande de l'utilisateur, point par point)
1. **Images** : `Ctrl+V` (déjà en place : `clipboard_image`) **et glisser-déposer** (HTML5 ; le cœur désactive
   `dragDropEnabled`, TASK-052) ajoutent l'image ; **miniature** au-dessus du champ (`data:` URL) avec une croix.
2. **Mode Focus supprimé** : bouton, raccourci, état, palette, dossier `src/features/focus/`, code mort.
3. **Affichage nettoyé** : plus d'indication « Ctrl+K » dans la barre du haut (le raccourci reste) ; plus de panneau
   ni de bouton « Journal » (tiroir, raccourcis, palette, code mort).
4. **Projets et Graphe suivent le contexte** : par défaut « Auto » = dossier de travail de la conversation active
   (bascule seule quand elle change). Un sélecteur permet un choix « Manuel », gardé jusqu'au prochain changement
   de contexte ou au clic « Revenir en auto ». Indicateur « Auto » / « Manuel » visible. Logique pure testée.
5. **Bouton « + »** de la conversation : menu déroulant « dossier de travail » : dossier actuel coché, récents,
   « Parcourir… ». Le CLI ne change pas de dossier en cours de session : si la conversation est vide, elle repart
   dans le nouveau dossier ; sinon une **nouvelle conversation** s'ouvre dans ce dossier (dis-le dans le menu).
   `@` continue d'attacher des fichiers à la frappe.
6. **Modèle + effort** : un seul menu. Plus d'entrée « Default (recommended) » ni « par défaut » : les noms des
   modèles. Au survol (et à la flèche droite) un sous-menu latéral propose `low`, `medium`, `high`, `xhigh`,
   `max` (selon `supportedEffortLevels`) ; un clic choisit modèle **et** effort. Bouton fermé : « Opus 5.5 · high ».
   Sous-menu stable quand la souris va vers lui (zone tolérante ou délai). Même menu sur l'accueil et en session.
   Avant toute session : dernière liste connue (`localStorage`, avec try/catch), sinon opus/sonnet/haiku/fable.

## Contexte utile
`src/features/chat/` (Composer, ChatSession, Chat, Menu, menu.ts, models.ts, images.ts), `src/App.tsx`, `src/shell/`,
`src/features/projects/folder.tsx`, `src/features/graph/`. Styles par tokens, `DESIGN.md §8`, texte en français.
Accessibilité clavier obligatoire pour les menus.

## Fichiers
- **Écrire** : `src/**` (hors `src/components/ui/`), `design/tokens.css` (ajouts)

## Vérification
```bash
npm ci && npm run lint && npm test && npm run build
```
Plus des **captures** de l'interface construite avec IPC simulé (Firefox sans interface, comme TASK-042) : accueil,
menu modèle ouvert avec son sous-menu, menu « + », image jointe, onglet Projets en mode Auto. Chemins dans le rapport.

## Hors périmètre
Les commandes « / » (TASK-054). Aucune dépendance.

## Rapport (rempli par l'agent, 150 mots max)
- Fait :
- Fichiers touchés :
- Vérification (sortie résumée) :
- Raccourcis pris (`shortcut:`) :
- À remonter à l'architecte :
