#!/data/data/com.termux/files/usr/bin/bash
# Waits for the latest APK build and saves the APK to your Downloads folder.
set -e
cd "$(dirname "$0")"
RUN="$(gh run list -L 1 --json databaseId -q '.[0].databaseId')"
echo "Waiting for build $RUN (this takes a few minutes the first time)..."
gh run watch "$RUN" --exit-status
mkdir -p ~/storage/downloads/rayui
gh run download "$RUN" -n rayui-debug-apk -D ~/storage/downloads/rayui
echo "APK saved to: ~/storage/downloads/rayui  (open the app-debug.apk file to install)"
