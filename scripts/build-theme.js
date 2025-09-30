#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import archiver from 'archiver';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 配置路径
const sourceDir = path.join(__dirname, '..', 'out');
const themeDir = path.join(__dirname, '..', '..', 'komari-theme-server-sentry');
const distDir = path.join(themeDir, 'dist');
const zipPath = path.join(__dirname, '..', 'komari-theme-server-sentry.zip');

// 过滤规则（复制与打包阶段都会应用）
function shouldIncludeFile(absPath, relPath) {
  // 排除浏览器 SourceMap
  if (/\.map$/i.test(absPath)) return false;
  // 排除预压缩产物
  if (/\.(br|gz)$/i.test(absPath)) return false;
  // 排除许可与多余说明（保留 out 根目录的 index.txt）
  if (/\.LICENSE\.txt$/i.test(absPath)) return false;
  if (/\.txt$/i.test(absPath) && !/(^|[\\/])index\.txt$/i.test(relPath)) return false;
  // 排除系统垃圾文件
  if (/[\\\/]\.DS_Store$/i.test(absPath)) return false;
  if (/[\\\/]Thumbs\.db$/i.test(absPath)) return false;

  return true;
}

// 确保目录存在
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`创建目录: ${dirPath}`);
  }
}

// 复制文件（带过滤）
function copyFile(src, dest) {
  const rel = path.relative(sourceDir, src);
  if (!shouldIncludeFile(src, rel)) return;

  const destDir = path.dirname(dest);
  ensureDir(destDir);

  fs.copyFileSync(src, dest);
  console.log(`复制文件: ${src} -> ${dest}`);
}

// 复制目录
function copyDir(src, dest) {
  ensureDir(dest);

  const items = fs.readdirSync(src);
  for (const item of items) {
    const srcPath = path.join(src, item);
    const destPath = path.join(dest, item);

    const stat = fs.statSync(srcPath);
    if (stat.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      copyFile(srcPath, destPath);
    }
  }
}

// 创建 ZIP 文件（仅打包 dist 与主题元数据）
function createZip(distDir, zipPath, themeConfigPath, previewImagePath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', {
      zlib: { level: 9 } // 最高压缩级别
    });

    output.on('close', () => {
      console.log(`ZIP 文件已创建: ${zipPath} (${archive.pointer()} bytes)`);
      resolve();
    });

    archive.on('error', (err) => {
      reject(err);
    });

    archive.pipe(output);

    // 仅将 dist 放入 zip，且继续应用过滤
    archive.directory(distDir, 'dist', {
      filter: (entry) => {
        const rel = entry.name;
        const abs = path.join(distDir, rel);
        return shouldIncludeFile(abs, rel);
      }
    });

    // 附带主题元数据文件
    if (themeConfigPath && fs.existsSync(themeConfigPath)) {
      archive.file(themeConfigPath, { name: 'komari-theme.json' });
    }
    if (previewImagePath && fs.existsSync(previewImagePath)) {
      archive.file(previewImagePath, { name: 'preview.png' });
    }

    archive.finalize();
  });
}

async function main() {
  try {
    console.log('开始构建主题...');

    // 1. 复制构建输出到主题目录（过滤无用文件）
    console.log('复制构建文件...');
    if (fs.existsSync(sourceDir)) {
      // 清理旧 dist（可选）
      if (fs.existsSync(distDir)) {
        fs.rmSync(distDir, { recursive: true, force: true });
      }
      copyDir(sourceDir, distDir);
    } else {
      console.error(`错误: 构建输出目录不存在: ${sourceDir}`);
      process.exit(1);
    }

    // 2. 准备主题配置文件与预览图
    const themeConfig = path.join(__dirname, '..', 'komari-theme.json');
    const previewImage = path.join(__dirname, '..', 'preview.png');

    if (fs.existsSync(themeConfig)) {
      // 同步到主题目录（非必须，但便于开发查看）
      const target = path.join(themeDir, 'komari-theme.json');
      copyFile(themeConfig, target);
    }

    if (fs.existsSync(previewImage)) {
      const target = path.join(themeDir, 'preview.png');
      copyFile(previewImage, target);
    }

    // 3. 创建 ZIP 文件（仅 dist + 元数据）
    console.log('创建 ZIP 文件...');
    await createZip(
      distDir,
      zipPath,
      fs.existsSync(themeConfig) ? themeConfig : null,
      fs.existsSync(previewImage) ? previewImage : null
    );

    console.log('主题构建完成!');

  } catch (error) {
    console.error('构建失败:', error);
    process.exit(1);
  }
}

// 如果直接运行此脚本（ESM 兼容判断）
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}

export { main };
