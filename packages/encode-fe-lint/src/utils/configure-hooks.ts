import path from 'path';
import fs from 'fs-extra';
import spawn from 'cross-spawn';
import type { PKG } from '../types';
import log from './log';
import { BIN_NAME } from './constants';

const appendCommand = (existing: string = '', command: string): string => {
  if (existing.includes(command)) return existing;
  return existing ? `${existing} && ${command}` : command;
};

const writeHook = (cwd: string, hook: string, command: string, major: number): void => {
  const file = path.resolve(cwd, '.husky', hook);
  let content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (!content) {
    content = '#!/usr/bin/env sh\n';
    if (major < 9) content += '. "$(dirname -- "$0")/_/husky.sh"\n';
  }
  if (!content.includes(command)) {
    content = `${content.trimEnd()}\n\n${command}\n`;
    fs.outputFileSync(file, content, { mode: 0o755 });
  }
  fs.chmodSync(file, 0o755);
};

/** Configure the project's existing Husky version without replacing its hooks. */
export default (cwd: string, pkg: PKG): void => {
  const installedPath = path.resolve(cwd, 'node_modules/husky/package.json');
  const installed = fs.existsSync(installedPath) ? fs.readJSONSync(installedPath) : undefined;
  const declared = (pkg.devDependencies || {}).husky || (pkg.dependencies || {}).husky;
  const version = (installed && installed.version) || declared || '8';
  const match = String(version).match(/\d+/);
  const major = match ? Number(match[0]) : 8;

  if (major < 5) {
    if (!pkg.husky) pkg.husky = {};
    if (!pkg.husky.hooks) pkg.husky.hooks = {};
    pkg.husky.hooks['pre-commit'] = appendCommand(pkg.husky.hooks['pre-commit'], `${BIN_NAME} commit-file-scan`);
    pkg.husky.hooks['commit-msg'] = appendCommand(pkg.husky.hooks['commit-msg'], `${BIN_NAME} commit-msg-scan`);
    return;
  }

  if (!declared) {
    if (!pkg.devDependencies) pkg.devDependencies = {};
    pkg.devDependencies.husky = '^8.0.3';
  }
  const install = major >= 9 ? 'husky' : 'husky install';
  if (!/\bhusky(?:\s+install)?\b/.test(pkg.scripts.prepare || '')) {
    pkg.scripts.prepare = appendCommand(pkg.scripts.prepare, install);
  }

  const command = `./node_modules/.bin/${BIN_NAME}`;
  writeHook(cwd, 'pre-commit', `${command} commit-file-scan`, major);
  writeHook(cwd, 'commit-msg', `${command} commit-msg-scan "$1"`, major);

  if (!fs.existsSync(path.resolve(cwd, '.git'))) {
    log.warn('未找到项目根目录的 .git；初始化 Git 并安装依赖后，请执行 npm run prepare。');
    return;
  }
  if (!installed) {
    log.warn('未找到 Husky；安装项目依赖后，请执行 npm run prepare。');
    return;
  }

  const configured = spawn.sync('git', ['config', '--get', 'core.hooksPath'], { cwd, encoding: 'utf8' });
  const currentPath = configured.status === 0 ? configured.stdout.trim() : '';
  if (currentPath && path.resolve(cwd, currentPath) !== path.resolve(cwd, '.husky')) {
    log.warn(`Git 已使用 ${currentPath} 作为 hooks 目录，未覆盖该设置；请手动接入 .husky 中的检查。`);
    return;
  }

  const bin = typeof installed.bin === 'string' ? installed.bin : installed.bin.husky;
  const args = [path.resolve(path.dirname(installedPath), bin)];
  if (major < 9) args.push('install');
  const result = spawn.sync(process.execPath, args, { cwd, stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    throw result.error || new Error(`Husky 安装失败（退出码 ${result.status}）`);
  }
};
