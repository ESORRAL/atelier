---
id: TASK-052
title: Cœur — informations de session, retour arrière, mémoire, glisser-déposer et miniatures
status: todo
phase: 5
agent: core
model: sonnet
depends_on: []
branch: task/TASK-052-coeur-commandes-images
---

## Objectif
`contracts/bridge-protocol.md` (« v1.5 ») et `contracts/ipc.md §17`, entièrement.

## Contexte utile
- Pont : `bridge/main.mjs` (voir `list_models` pour le modèle d'aller-retour ; le faux SDK de `main.test.mjs`).
- Rust : `src-tauri/src/claude/` (`session_models` = modèle d'attente par `requestId`), `src-tauri/src/desktop/`
  (`open_detached`). `tauri.conf.json` : `dragDropEnabled` et CSP. Rust dans `~/.cargo/bin`.
- Aucune dépendance nouvelle. Le test d'isolation des capabilities doit rester vert.

## Fichiers
- **Lire** : les deux sections de contrat, les dossiers ci-dessus, `src-tauri/src/lib.rs`
- **Écrire** : `bridge/main.mjs`, `bridge/main.test.mjs`, `src-tauri/src/claude/**`, `src-tauri/src/desktop/**`,
  `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/tests/claude.rs`

## Vérification
```bash
export PATH="$HOME/.cargo/bin:$PATH" CARGO_TARGET_DIR="$HOME/.cache/atelier-target"
(cd bridge && node --test) && npm run build:bridge && cd src-tauri && cargo fmt --check && cargo clippy -- -D warnings && cargo test
```
Plus un essai réel du pont (sans envoyer de message) : `info` `commands`, `mcp`, `context`.

## Hors périmètre
Pas d'interface (TASK-053/054).

## Rapport (rempli par l'agent, 150 mots max)
- Fait :
- Fichiers touchés :
- Vérification (sortie résumée) :
- Raccourcis pris (`shortcut:`) :
- À remonter à l'architecte :
