---
id: TASK-054
title: Commandes « / » complètes et réellement exécutées
status: todo
phase: 5
agent: ui
model: opus
depends_on: [TASK-052, TASK-053]
branch: task/TASK-054-commandes-slash
---

## Objectif (demande de l'utilisateur)
Le menu `/` liste **toutes** les commandes : intégrées (`/resume /compact /clear /model /context /cost /init /review
/memory /agents /mcp /permissions /config /status /export /rewind /help`…), commandes perso (`.claude/commands`) et
skills. Chaque entrée : nom + courte description. Filtrage en direct, clavier ↑ ↓ Entrée Échap. **Chacune s'exécute.**

## Contexte utile
- Liste réelle : `session_info(key, "commands")` (`contracts/ipc.md §17`) = `{name, description, argumentHint, aliases?}`
  (≈ 77 entrées, skills et perso compris). Avant toute session (accueil) : dernière liste connue (`localStorage`,
  try/catch) + les commandes de l'app.
- Les commandes propres au terminal **n'existent pas** en mode piloté ; l'app les fait elle-même, sans les envoyer au CLI :
  `/resume` sélecteur des sessions passées (`sessionsList`) · `/clear` nouvelle conversation, même dossier ·
  `/model` et `/effort` ouvrent le menu modèle · `/permissions` ouvre le menu des modes · `/config` onglet Réglages ·
  `/cost` et `/usage` onglet Usage · `/agents` onglet Agents · `/status` panneau droit · `/help` la liste complète ·
  `/context` boîte (`session_info "context"`) · `/mcp` boîte (`session_info "mcp"`) · `/memory` choix
  « personnelle » ou « projet » puis `memory_open` · `/export` copie la conversation en Markdown dans le presse-papiers ·
  `/rewind` liste des tours (`session_info "turns"`), confirmation, `session_rewind` : **restaure les fichiers seulement**,
  dis-le dans la boîte.
- `/compact`, `/init`, `/review` (ou `/code-review` si `review` absent), skills et commandes perso : envoyés tels quels
  comme message. Une commande du CLI sans effet en mode piloté (`/color`, `/focus`, `/heapdump`…) : masquée, liste courte
  et commentée. Les réponses du CLI à une commande doivent s'afficher.
- Tableau de commandes dans un module pur testé (fusion, alias, filtrage, qui exécute quoi). Texte en français.
- Le mode Focus n'existe plus : ne le réintroduis pas.

## Fichiers
- **Lire** : `contracts/ipc.md §17`, `src/features/chat/`, `src/App.tsx`, `src/ipc/`
- **Écrire** : `src/**` (hors `src/components/ui/`)

## Vérification
```bash
npm ci && npm run lint && npm test && npm run build
```
Plus des captures avec IPC simulé (menu `/` filtré, une boîte `/context`, le sélecteur `/resume`), hors du dépôt.

## Rapport (rempli par l'agent, 150 mots max)
- Fait : menu `/` complet (`session_info "commands"`, cache `localStorage`, commandes de l'app), nom + argument + description, filtrage nom/alias/description, ↑ ↓ Entrée (exécute si sans argument) Tab Échap. Commandes de l'app exécutées localement (boîtes `<dialog>` : resume, help, context, mcp, memory, rewind « fichiers seulement »). `/review` → `/code-review` si absent. Sorties CLI (`local_command_output`, `<local-command-stdout>`, compactage) affichées.
- Fichiers touchés : `src/features/chat/{slash.ts,slash.test.ts,SlashBox.tsx,Composer.tsx,ChatSession.tsx,Chat.tsx,Menu.tsx,ModelMenu.tsx,reduce.ts,reduce.test.ts,mention.ts,mention.test.ts,chat.css}`, `src/ipc/{claude,desktop}.ts`, `src/App.tsx` (événement `atelier:panel`).
- Vérification (sortie résumée) : lint OK, 131 tests OK, build OK ; trois captures avec IPC simulé.
- Raccourcis pris (`shortcut:`) : aucun.
- À remonter à l'architecte : liste des commandes masquées à confirmer sur un vrai CLI ; boîte fermée tant qu'une permission est en attente.
