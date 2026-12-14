#!/usr/bin/env bash
# Estado de tests/ e cypress/ em relacao a base da branch em origin/main, contando o que foi
# commitado, o que nao foi e os arquivos novos. Sem argumento imprime um id que so depende do
# conteudo (vazio se nada mudou); com --diff imprime o diff.
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"
base=$(git merge-base origin/main HEAD)
# Indice temporario com a pasta como ela esta, sem tocar no indice real.
indice=$(mktemp)
trap 'rm -f "$indice"' EXIT
cp "$(git rev-parse --git-path index)" "$indice"
GIT_INDEX_FILE=$indice git add -A -- tests cypress
arvore=$(GIT_INDEX_FILE=$indice git write-tree)
if [ "${1:-}" = "--diff" ]; then
  git diff "$base" "$arvore" -- tests cypress
  exit 0
fi
git diff --quiet "$base" "$arvore" -- tests cypress && exit 0
git rev-parse "$arvore:tests" "$arvore:cypress" | sha256sum | cut -d' ' -f1
