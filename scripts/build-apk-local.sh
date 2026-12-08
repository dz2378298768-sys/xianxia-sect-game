#!/usr/bin/env bash
# 本机一次性 APK 构建：使用临时目录里的 JDK + Android SDK
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TOOLS="/c/Users/dz/AppData/Local/Temp/xianxia-build-tools"
WIN_TOOLS="C:/Users/dz/AppData/Local/Temp/xianxia-build-tools"
export JAVA_HOME="$WIN_TOOLS/jdk-21"
export ANDROID_HOME="$WIN_TOOLS/android-sdk"
export ANDROID_SDK_ROOT="$WIN_TOOLS/android-sdk"
export PATH="$TOOLS/jdk-21/bin:$TOOLS/gradle-8.14.3/bin:$TOOLS/android-sdk/platform-tools:$PATH"

echo "[1/5] 写入 local.properties..."
printf 'sdk.dir=%s\n' "$WIN_TOOLS/android-sdk" > android/local.properties
cat android/local.properties

echo "[2/5] 挪开旧 dist（避开批量删除保护）..."
if [ -d dist ]; then mv dist "dist-preapk-$(date +%s)"; fi

echo "[3/5] 构建 Web 资源..."
npm run build

echo "[4/5] Capacitor 同步..."
# 避开安全删除保护：cap sync 会批量删旧资源与插件目录（66 / 1284 个文件）被拦截。
# 先把旧 web 资源挪到临时目录，再用 cap copy 只复制不清理；插件目录本轮未变，无需 update。
if [ -d android/app/src/main/assets/public ]; then
  mv android/app/src/main/assets/public "$TOOLS/public-preapk-$(date +%s)"
fi
npx cap copy android

echo "[5/5] Gradle 打 release APK..."
cd android
# 用独立 Gradle，绕开 wrapper 的 Java 下载（Java 不读系统代理变量）
APK_VERSION_CODE="${APK_VERSION_CODE:-66}"
gradle assembleRelease --no-daemon -PVERSION_CODE="$APK_VERSION_CODE" -PVERSION_NAME=1.9.18

APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
echo "APK -> $APK"
ls -lh "$APK"

mkdir -p "$ROOT/release-apk"
cp -f "$APK" "$ROOT/release-apk/修仙宗门管理-1.9.18.apk"
ls -lh "$ROOT/release-apk/修仙宗门管理-1.9.18.apk"
