#!/usr/bin/env bash
# 一次性准备 APK 构建工具链：JDK 17 + Android command line tools + SDK 36
# 安装的工具放在系统临时目录，不污染项目仓库。
set -euo pipefail

TOOLS="/c/Users/dz/AppData/Local/Temp/xianxia-build-tools"
mkdir -p "$TOOLS/downloads" "$TOOLS/android-sdk/cmdline-tools"
cd "$TOOLS"

JDK_URL="https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse"
SDK_URL="https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip"

if [ ! -f "$TOOLS/downloads/jdk17.zip" ]; then
  echo "[1/6] 下载 JDK 17 (~190MB)..."
  curl -L --fail --retry 3 -o "$TOOLS/downloads/jdk17.zip" "$JDK_URL"
fi
if [ ! -f "$TOOLS/downloads/cmdline-tools.zip" ]; then
  echo "[2/6] 下载 Android command line tools (~150MB)..."
  curl -L --fail --retry 3 -o "$TOOLS/downloads/cmdline-tools.zip" "$SDK_URL"
fi

export JAVA_HOME="$TOOLS/jdk-17"
if [ ! -x "$JAVA_HOME/bin/java.exe" ]; then
  echo "[3/6] 解压 JDK..."
  rm -rf "$JAVA_HOME"
  python -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$TOOLS/downloads/jdk17.zip" "$TOOLS"
  for d in "$TOOLS"/jdk-17*; do
    if [ -f "$d/bin/java.exe" ]; then mv "$d" "$JAVA_HOME"; break; fi
  done
fi
"$JAVA_HOME/bin/java.exe" -version 2>&1 | head -3

SDKMANAGER="$TOOLS/android-sdk/cmdline-tools/latest/bin/sdkmanager.bat"
if [ ! -f "$SDKMANAGER" ]; then
  echo "[4/6] 解压 Android command line tools..."
  rm -rf "$TOOLS/android-sdk/cmdline-tools/latest"
  python -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$TOOLS/downloads/cmdline-tools.zip" "$TOOLS/android-sdk/cmdline-tools"
  mv "$TOOLS/android-sdk/cmdline-tools/cmdline-tools" "$TOOLS/android-sdk/cmdline-tools/latest"
fi

echo "[5/6] 接受 SDK 许可..."
yes | "$SDKMANAGER" --sdk_root="$TOOLS/android-sdk" --licenses >/dev/null 2>&1 || true

echo "[6/6] 安装 platform 36 / build-tools 36 / platform-tools..."
"$SDKMANAGER" --sdk_root="$TOOLS/android-sdk" "platforms;android-36" "build-tools;36.0.0" "platform-tools"

echo "TOOLS_ROOT=$TOOLS"
echo "JAVA_HOME=$JAVA_HOME"
echo "ANDROID_SDK_ROOT=$TOOLS/android-sdk"
echo "READY"
