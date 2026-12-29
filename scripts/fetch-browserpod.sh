#!/bin/sh
# The browser pod now lives in https://github.com/flisk-sh/linux2wasm. Fleet still serves it at /browserpod/ because other
# sites (chat.flisk.si) load it from here. This fetches a pinned release of pod.js and its downloader (checked against
# sha256), then the engine and Linux image (get.sh checks those). Nothing it fetches is in git. `wrangler deploy` runs it.
set -eu
# GitHub sometimes answers 503 for longer than a few seconds (fleet#307). Seven tries, with about a minute of waiting in all.
RETRY="--retry 6 --retry-all-errors"
mkdir -p "$(dirname "$0")/../web/browserpod"
cd "$(dirname "$0")/../web/browserpod"
TAG=v0.2.0
BASE="https://raw.githubusercontent.com/flisk-sh/linux2wasm/$TAG"
get() { # path-in-repo local-path sha256
  mkdir -p "$(dirname "$2")"
  curl -fsSL --proto '=https' $RETRY -o "$2.part" "$BASE/$1"
  echo "$3  $2.part" | shasum -a 256 -c - >/dev/null || { echo "checksum mismatch: $1" >&2; rm -f "$2.part"; exit 1; }
  mv "$2.part" "$2"
}
get pod.js pod.js 5291d811352282ef53f871b6c53602cb27ffe3ee41f3d51c51e72b178b6ad399
get unkernel.js unkernel.js 10dc10d90e18c15df457e5138fc6d859b7da8991354982ea81c578b35f8405f0
get index.html index.html a07fd822844850f3c1056deb4b3619d0358cea58daa950bee9864eb34642c261
get vendor/get.sh vendor/get.sh 4d7c7d8f4fbf30649e4e536810aa84a262a438def0ff5a8c29b362d7ccc090bb
# get.sh takes the two BIOS files from the master branch of copy/v86, which moved on 2026-12-29 and broke the build. The
# same files come from a fixed commit here, and get.sh then finds them in place. Drop this when linux2wasm pins them itself.
V86="https://raw.githubusercontent.com/copy/v86/b8a39b11dd2076870699e6cac053556271b9bfab/bios"
bios() { # name sha256
  curl -fsSL --proto '=https' $RETRY -o "vendor/$1.part" "$V86/$1"
  echo "$2  vendor/$1.part" | shasum -a 256 -c - >/dev/null || { echo "checksum mismatch: $1" >&2; rm -f "vendor/$1.part"; exit 1; }
  mv "vendor/$1.part" "vendor/$1"
}
bios seabios.bin 73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98
bios vgabios.bin a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880
# get.sh has only its own three short retries and is pinned, so it is called again here. It keeps the files it already has.
for pause in 15 45 0; do
  sh vendor/get.sh && break
  [ "$pause" -gt 0 ] || exit 1
  echo "vendor/get.sh failed, next try in $pause seconds" >&2
  sleep "$pause"
done

# cfworker2browser (https://github.com/flisk-sh/cfworker2browser): runs a Cloudflare Worker in the visitor's tab. Plain JS files, served
# next to the pod at /cfworker2browser/ so a page that loads the pod can load it too (same CSP and CORS).
cd ..
CBASE="https://raw.githubusercontent.com/flisk-sh/cfworker2browser/v0.1.0/src"
cget() { # name sha256
  mkdir -p cfworker2browser/src
  curl -fsSL --proto '=https' $RETRY -o "cfworker2browser/src/$1.part" "$CBASE/$1"
  echo "$2  cfworker2browser/src/$1.part" | shasum -a 256 -c - >/dev/null || { echo "checksum mismatch: $1" >&2; rm -f "cfworker2browser/src/$1.part"; exit 1; }
  mv "cfworker2browser/src/$1.part" "cfworker2browser/src/$1"
}
cget index.js 35539b458e6a5ebdbbd1bcc72878ff3fd1ebbdd5c32d5f0c83513f2ea6f5475f
cget config.js 6e2fd68d109ba4c753635931bc7285f3eec78202745bf584c26d6ae395e09e5a
cget runtime.js 2b4a0ac1732b156353770acaa337d3f1bb0b89f5f18b538e5d00adaa8373e674
cget stores.js 3900a4dbf6dbfc60dbb9fac51da98fb157faad98b76b515621eed6c5c92ed585
cget d1.js 1962fc515bde78011cc85038c4b4517ba612027ffc29e001b4c2dada1bf8a103
cget idb.js be7f65534c7314905b5008fd6f4f280c6c3c7e98bb66098f93be7ded3dee9ad2
cget worker-entry.js 85e7e8094fa3435feee256aee953e93b4eb325c19ca68dd77c3216f73c0d2bcf
