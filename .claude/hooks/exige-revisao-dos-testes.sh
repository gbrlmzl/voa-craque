#!/usr/bin/env bash
# Hook Stop da skill executar-plano: nao deixa o turno acabar com testes alterados que o
# subagente revisor-de-testes ainda nao revisou.
cat > /dev/null # a entrada JSON do hook nao e usada
dir="${CLAUDE_PROJECT_DIR:-.}"
estado=$("$dir/.claude/hooks/estado-dos-testes.sh") || exit 0 # sem origin/main: nao bloqueia
[ -z "$estado" ] && exit 0 # nenhum teste mudou
selo="$(git -C "$dir" rev-parse --absolute-git-dir)/revisao-dos-testes"
[ "$(cat "$selo" 2>/dev/null)" = "$estado" ] && exit 0 # este estado ja foi revisado
echo "Os testes mudaram desde a ultima revisao. Chame o subagente revisor-de-testes (passo 8 de /executar-plano) e leve os achados ao relatorio." >&2
exit 2
