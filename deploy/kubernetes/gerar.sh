#!/bin/sh
# Gera infra-arena.yaml a partir do Helm chart. Rode depois de mudar o chart; o CI confere.
# Tira as linhas em branco, que mudam conforme a versão do Helm.
set -eu
cd "$(dirname "$0")"
yaml=$(helm template infra-arena ../helm/infra-arena)
{
  echo "# Gerado por gerar.sh a partir de deploy/helm/infra-arena. Mude lá, não aqui."
  printf '%s\n' "$yaml" | grep -vE '^ *(helm\.sh/chart|app\.kubernetes\.io/managed-by):|^# Source:|^$'
} > infra-arena.yaml
