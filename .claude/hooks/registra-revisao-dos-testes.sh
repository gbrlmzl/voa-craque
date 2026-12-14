#!/usr/bin/env bash
# Hook do revisor-de-testes (o Stop dele vira SubagentStop): grava qual estado dos testes foi
# revisado, para o hook Stop da skill executar-plano liberar o fim do turno.
cat > /dev/null
dir="${CLAUDE_PROJECT_DIR:-.}"
estado=$("$dir/.claude/hooks/estado-dos-testes.sh") || exit 0
printf '%s' "$estado" > "$(git -C "$dir" rev-parse --absolute-git-dir)/revisao-dos-testes"
