const os = require('os');
const path = require('path');
const fs = require('fs-extra');
const execa = require('execa');
const { init } = require('../lib');

jest.setTimeout(60000);

test('initialized Husky hooks check staged code and the commit message', async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'encode-hooks-test-'));
  const toolRoot = path.resolve(__dirname, '..');
  const toolModules = path.join(toolRoot, 'node_modules');
  const modules = path.join(project, 'node_modules');
  try {
    await execa('git', ['init', '-q'], { cwd: project });
    await execa('git', ['config', 'user.name', 'Test User'], { cwd: project });
    await execa('git', ['config', 'user.email', 'test@example.invalid'], { cwd: project });
    fs.outputJsonSync(path.join(project, 'package.json'), {
      name: 'hook-example',
      version: '1.0.0',
      devDependencies: { husky: '^8.0.3', 'encode-fe-lint': '1.0.9' },
    });
    fs.ensureDirSync(modules);
    for (const name of fs.readdirSync(toolModules)) {
      if (name === '.bin' || name === 'husky') continue;
      fs.symlinkSync(path.join(toolModules, name), path.join(modules, name), 'dir');
    }
    fs.symlinkSync(path.resolve(toolRoot, '../../node_modules/husky'), path.join(modules, 'husky'), 'dir');
    fs.symlinkSync(toolRoot, path.join(modules, 'encode-fe-lint'), 'dir');
    fs.outputFileSync(
      path.join(modules, '.bin/encode-fe-lint'),
      `#!/usr/bin/env sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(toolRoot, 'lib/cli.js'))} "$@"\n`,
      { mode: 0o755 },
    );
    await init({
      cwd: project,
      eslintType: 'index',
      enableStylelint: false,
      enableMarkdownlint: false,
      enablePrettier: false,
      disableNpmInstall: true,
    });

    const file = path.join(project, 'file with spaces.js');
    fs.writeFileSync(file, 'var unused = 1\n');
    await execa('git', ['add', 'file with spaces.js'], { cwd: project });
    const commit = (message) => execa('git', ['commit', '-m', message], {
      cwd: project,
      env: { HUSKY: '1' },
      reject: false,
      all: true,
      timeout: 15000,
    });
    const invalidCode = await commit('feat: add example');
    expect(invalidCode.exitCode).not.toBe(0);
    expect(invalidCode.all).toContain('no-unused-vars');

    fs.writeFileSync(file, 'module.exports = 1;\n');
    await execa('git', ['add', 'file with spaces.js'], { cwd: project });
    const invalidMessage = await commit('invalid message');
    expect(invalidMessage.exitCode).not.toBe(0);
    expect(invalidMessage.all).toMatch(/subject-empty|type-empty/);

    const valid = await commit('feat: add example');
    expect(valid.exitCode).toBe(0);
  } finally {
    fs.removeSync(project);
  }
});
