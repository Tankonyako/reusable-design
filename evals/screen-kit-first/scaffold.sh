#!/bin/bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="$here/fixtures/tempo/design"
if [ ! -d "$src" ]
then
    src="$here/../fixtures/tempo/design"
fi
mkdir -p .design
cp -R "$src/." .design/
