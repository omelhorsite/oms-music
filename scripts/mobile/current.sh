#!/usr/bin/env bash
# Don't let a queued run publish an older master after a newer merge.
set -euo pipefail
head="$(git ls-remote --exit-code origin refs/heads/master | cut -f1)"
if [ "$head" != "${GITHUB_SHA:?}" ]; then
  echo '::error::master avançou durante a compilação. Esta build não vai ser enviada.'
  exit 1
fi
