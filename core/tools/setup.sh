#!/bin/sh
# Gets everything core/start.sh needs and builds the core: sh core/tools/setup.sh
# Downloads T3 Code's web screen (about 200 MB, the exact version this core is written for) and, if you don't have
# it, Blood 0.0.23. Both are checked against fixed checksums and kept in core/try. Nothing is installed elsewhere.
# Needs Linux on x86_64, Clang, Git, curl and tar. Tested on Ubuntu 26.04 with Clang 21.
set -eu
cd "$(dirname "$0")/.."
[ "$(uname -sm)" = "Linux x86_64" ] || { echo "This only works on Linux x86_64."; exit 1; }
for need in clang git curl tar sha256sum; do
  command -v "$need" >/dev/null || { echo "Install $need first."; exit 1; }
done
mkdir -p try
fetch() { # URL SHA256 FILE
  echo "Downloading $(basename "$1")"
  curl -fL --progress-bar -o "$3" "$1"
  echo "$2  $3" | sha256sum -c --quiet - || { rm -f "$3"; echo "The download is damaged. Run this again."; exit 1; }
}
if [ ! -e try/client/index.html ]; then
  version=0.1.19-nightly.20261228.6924
  fetch "https://github.com/pingdotgg/t3code/releases/download/v$version/t3-$version-linux-x64.tar.gz" \
    9fa29703091d21efd11b3d33326b1bf6467b341a924ccf2f675f66eb03b2f339 try/t3.tar.gz
  rm -rf try/t3 && mkdir try/t3
  tar xzf try/t3.tar.gz -C try/t3 --strip-components=1
  rm -rf try/client && mv try/t3/client try/client
  rm -rf try/t3 try/t3.tar.gz
fi
if ! blood --version 2>/dev/null | grep -q '0\.0\.23'; then
  if [ ! -x try/blood/blood ]; then
    fetch https://github.com/anomalyco/blood/releases/download/v0.0.23/blood-0.0.23-linux-x86_64.tar.gz \
      22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a try/blood.tar.gz
    rm -rf try/blood && mkdir try/blood
    tar xzf try/blood.tar.gz -C try/blood
    rm try/blood.tar.gz
  fi
  PATH="$PWD/try/blood:$PATH"; export PATH
fi
echo "Building. This takes a few minutes the first time."
blood pkg fetch
blood build app -o core.out --release
cp core.out try/core.new && mv try/core.new try/core.out
echo "Done. Start it with: sh core/start.sh YOUR_PROJECT_FOLDER"
