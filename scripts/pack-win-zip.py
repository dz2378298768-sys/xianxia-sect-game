#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 Electron win-unpacked 目录打成分发用 zip。

关键约束（平台上传要求）：
  1. zip 根部必须直接有 .exe，不能套一层目录（否则平台找不到启动程序）
  2. 启动程序与 resources/locales 等运行资源保持同级相对路径
  3. 单文件 ≤ 2GB

实现：遍历 win-unpacked 内容，arcname 统一用「相对 win-unpacked 的路径」，
      所以解压后就是 exe 与 resources 平铺在同一层，不会产生空目录层级。
中文文件名由 zipfile 自动打 UTF-8 标志位（0x800），避免乱码。
"""
import os
import sys
import zipfile

SRC_DIR = r"C:\Users\dz\WorkBuddy\2026-12-08-11-16-21\xianxia-sect-game\release-assets\win-unpacked"
OUT_ZIP = r"C:\Users\dz\WorkBuddy\2026-12-08-11-16-21\游戏安装包\修仙宗门管理-1.9.18-win-x64.zip"

# 允许跳过一些纯文档体积项以减小包体（可选，默认全部保留）
SKIP_NAMES = set()

def main():
    if not os.path.isdir(SRC_DIR):
        print(f"[pack] 源目录不存在: {SRC_DIR}")
        sys.exit(1)

    entries = []
    total = 0
    for root, dirs, files in os.walk(SRC_DIR):
        dirs.sort()
        for f in sorted(files):
            if f in SKIP_NAMES:
                continue
            abs_path = os.path.join(root, f)
            rel_path = os.path.relpath(abs_path, SRC_DIR).replace("\\", "/")
            size = os.path.getsize(abs_path)
            entries.append((abs_path, rel_path, size))
            total += size

    print(f"[pack] 待打包 {len(entries)} 个文件, 原始总大小 {total/1024/1024:.1f} MB")

    # 校验根层是否有 exe
    root_exe = [rel for _, rel, _ in entries if "/" not in rel and rel.lower().endswith(".exe")]
    if not root_exe:
        print("[pack] 错误：根目录没有 .exe，平台会拒绝")
        sys.exit(2)
    print(f"[pack] 根目录启动程序: {root_exe}")

    os.makedirs(os.path.dirname(OUT_ZIP), exist_ok=True)

    with zipfile.ZipFile(OUT_ZIP, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as zf:
        for i, (abs_path, rel_path, _) in enumerate(entries, 1):
            zf.write(abs_path, arcname=rel_path)
            if i % 200 == 0 or i == len(entries):
                print(f"[pack] 进度 {i}/{len(entries)}")

    out_size = os.path.getsize(OUT_ZIP)
    print(f"[pack] 完成: {OUT_ZIP}")
    print(f"[pack] zip 大小 {out_size/1024/1024:.1f} MB")
    if out_size > 2 * 1024 * 1024 * 1024:
        print("[pack] 警告：超过 2GB 平台限制")
        sys.exit(3)


if __name__ == "__main__":
    main()
