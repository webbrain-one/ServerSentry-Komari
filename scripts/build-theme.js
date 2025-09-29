#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const archiver = require('archiver');

// 配置路径
const sourceDir = path.join(__dirname, '..', 'out');
const themeDir = path.join(__dirname, '..', '..', 'komari-theme-server-sentry');
const distDir = path.join(themeDir, 'dist');
const zipPath = path.join(__dirname, '..', '..', 'komari-theme-server-sentry.zip');

// 确保目录存在
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`创建目录: ${dirPath}`);
  }
}

// 复制文件
function copyFile(src, dest) {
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

    if (fs.statSync(srcPath).isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      copyFile(srcPath, destPath);
    }
  }
}

// 创建 ZIP 文件
function createZip(sourceDir, zipPath) {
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

    // 添加整个目录到 ZIP
    archive.directory(sourceDir, false);

    archive.finalize();
  });
}

async function main() {
  try {
    console.log('开始构建主题...');

    // 1. 复制构建输出到主题目录
    console.log('复制构建文件...');
    if (fs.existsSync(sourceDir)) {
      copyDir(sourceDir, distDir);
    } else {
      console.error(`错误: 构建输出目录不存在: ${sourceDir}`);
      process.exit(1);
    }

    // 2. 复制主题配置文件
    const themeConfig = path.join(__dirname, '..', 'komari-theme.json');
    const previewImage = path.join(__dirname, '..', 'preview.png');

    if (fs.existsSync(themeConfig)) {
      copyFile(themeConfig, path.join(themeDir, 'komari-theme.json'));
    }

    if (fs.existsSync(previewImage)) {
      copyFile(previewImage, path.join(themeDir, 'preview.png'));
    }

    // 3. 创建 ZIP 文件
    console.log('创建 ZIP 文件...');
    await createZip(themeDir, zipPath);

    console.log('主题构建完成!');

  } catch (error) {
    console.error('构建失败:', error);
    process.exit(1);
  }
}

// 如果直接运行此脚本
if (require.main === module) {
  main();
}

module.exports = { main };
