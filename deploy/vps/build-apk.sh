#!/usr/bin/env bash
# Builds a release APK on Linux (no Windows path-length limits), inside a throwaway container.
# deploy/vps/apk.sh runs it on the VPS; it expects:
#   /src          the repository (with apps/mobile/.env.local for the public Supabase settings)
#   /sdk          Android SDK, cached between runs; /sdk/licenses must hold accepted licenses
#   SERVER_URL    the game server the app talks to
#   APP_VARIANT   staging (default) or production
set -euo pipefail
export ANDROID_HOME=/sdk ANDROID_SDK_ROOT=/sdk
variant=${APP_VARIANT:-staging}

if ! command -v java >/dev/null; then
  apt-get update -qq
  apt-get install -y -qq openjdk-17-jdk-headless unzip >/dev/null
fi
if [ ! -x /sdk/cmdline-tools/latest/bin/sdkmanager ]; then
  curl -fsSL -o /tmp/tools.zip https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip
  mkdir -p /sdk/cmdline-tools && unzip -q /tmp/tools.zip -d /sdk/cmdline-tools
  mv /sdk/cmdline-tools/cmdline-tools /sdk/cmdline-tools/latest
fi

cd /src
corepack enable
CI=1 pnpm install --frozen-lockfile

cd apps/mobile
# PUBLIC_VARIANT: how the app behaves (staging/production); APP_VARIANT: its id and name.
export APP_VARIANT=$variant EXPO_PUBLIC_APP_VARIANT=${PUBLIC_VARIANT:-$variant} EXPO_PUBLIC_SERVER_URL=$SERVER_URL
export SENTRY_DISABLE_AUTO_UPLOAD=true CI=1
# A higher Android version code every build (yymmddHH), so testers can install over the last APK.
export BUILD_NUMBER=${BUILD_NUMBER:-$(date -u +%y%m%d%H)}
npx expo prebuild --platform android --clean --no-install
cd android
NODE_ENV=production ./gradlew assembleRelease --no-daemon \
  -PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64 \
  -Dorg.gradle.jvmargs=-Xmx2g -Dorg.gradle.workers.max=2 -Pkotlin.compiler.execution.strategy=in-process
# Re-sign with our own key instead of Android's public debug key (some phones refuse that
# one). Created on the first run and kept in /sdk/keystore, next to the cached SDK.
store=/sdk/keystore/ochno-test.jks
if [ ! -f "$store" ]; then
  mkdir -p /sdk/keystore
  head -c 18 /dev/urandom | base64 | tr -d '/+=' > /sdk/keystore/password
  keytool -genkeypair -keystore "$store" -alias ochno -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$(cat /sdk/keystore/password)" -dname "CN=Ochno test builds" >/dev/null
fi
apksigner=$(ls -d /sdk/build-tools/*/ | sort -V | tail -1)apksigner
"$apksigner" sign --ks "$store" --ks-key-alias ochno --ks-pass "file:/sdk/keystore/password" \
  --out /src/ochno-$variant.apk app/build/outputs/apk/release/app-release.apk
echo "APK ready: /src/ochno-$variant.apk"
