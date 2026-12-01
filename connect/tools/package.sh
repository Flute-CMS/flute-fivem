#!/bin/sh
# Builds dist/FluteFiveMConnect-<version>.zip; the archive holds one folder named FluteFiveMConnect.
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n "s/^version '\(.*\)'/\1/p" fxmanifest.lua)
stage=dist/stage/FluteFiveMConnect
rm -rf dist
mkdir -p "$stage"
cp -R fxmanifest.lua server client html locales ../LICENSE ../docs/connect/README.md ../docs/connect/README.ru.md "$stage"/
(cd dist/stage && zip -qr "../FluteFiveMConnect-$version.zip" FluteFiveMConnect)
rm -rf dist/stage
echo "dist/FluteFiveMConnect-$version.zip"
