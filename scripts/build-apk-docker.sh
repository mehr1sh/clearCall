#!/usr/bin/env bash
# Build the debug APK inside Docker (no local JDK / Android SDK needed).
# Usage: ./scripts/build-apk-docker.sh
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
npx cap sync android
docker build -t clearcall-android-builder -f scripts/android-builder.Dockerfile scripts
docker run --rm -u "$(id -u):$(id -g)" -e GRADLE_USER_HOME=/workspace/.gradle-cache \
  -v "$PWD":/workspace clearcall-android-builder ./gradlew --no-daemon assembleDebug
echo "APK: android/app/build/outputs/apk/debug/app-debug.apk"
