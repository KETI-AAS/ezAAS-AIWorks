#!/usr/bin/env bash
# Removes the model and training containers of ONE engine stack (label value = stack name). Usage: containers.sh <stack>
set -euo pipefail
[ "$1" = e372 ] || { echo "REFUSED: stack $1"; exit 2; }
ids=$( { docker ps -aq --filter "label=aas.managed=$1"; docker ps -aq --filter "label=aas.train=$1"; } | sort -u)
n=0
for i in $ids; do docker rm -f "$i" >/dev/null; n=$((n + 1)); done
echo "model-containers removed $n"
