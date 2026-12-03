const os = require('os');
const path = require('path');
const fs = require('fs-extra');
const execa = require('execa');
const packageJson = require('../package.json');

jest.setTimeout(20000);

const cli = (args, options = {}) =>
  execa('node', [path.resolve(__dirname, '../lib/cli.js'), ...args], {
    ...options,
    reject: false,
    all: true,
  });

let project;

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'encode-fe-lint-test-'));
  fs.outputJsonSync(path.join(project, 'package.json'), { name: 'lint-example', version: '1.0.0' });
});

afterEach(() => fs.removeSync(project));

test('--version should output the package version', async () => {
  const result = await cli(['--version']);
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toBe(packageJson.version);
});

test('a scoped package keeps the executable, config, report, and hook names usable', async () => {
  const scopedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'scoped-lint-test-'));
  const toolRoot = path.resolve(__dirname, '..');
  try {
    fs.copySync(path.join(toolRoot, 'lib'), path.join(scopedRoot, 'lib'));
    fs.outputJsonSync(path.join(scopedRoot, 'package.json'), { ...packageJson, name: '@example/encode-fe-lint' });
    fs.symlinkSync(path.join(toolRoot, 'node_modules'), path.join(scopedRoot, 'node_modules'), 'dir');
    const scoped = require(path.join(scopedRoot, 'lib'));
    await scoped.init({
      cwd: project,
      eslintType: 'index',
      enableESLint: false,
      enableStylelint: false,
      enableMarkdownlint: false,
      enablePrettier: false,
      disableNpmInstall: true,
    });
    const pkg = fs.readJsonSync(path.join(project, 'package.json'));
    expect(pkg.scripts['encode-fe-lint-scan']).toBe('encode-fe-lint scan');
    expect(fs.readFileSync(path.join(project, '.husky/pre-commit'), 'utf8')).toContain(
      './node_modules/.bin/encode-fe-lint commit-file-scan',
    );
    fs.outputFileSync(path.join(project, 'bad.js'), 'var unused = 1\n');
    const report = await scoped.scan({ cwd: project, include: project, outputReport: true });
    expect(report.runErrors).toEqual([]);
    expect(report.errorCount).toBe(0);
    expect(fs.existsSync(path.join(project, 'encode-fe-lint-report.json'))).toBe(true);
    const vscode = await execa('node', [path.join(scopedRoot, 'lib/cli.js'), 'init', '--vscode'], {
      cwd: project,
      reject: false,
    });
    expect(vscode.exitCode).toBe(0);
    expect(fs.existsSync(path.join(project, '.vscode/settings.json'))).toBe(true);
  } finally {
    fs.removeSync(scopedRoot);
  }
});

test('scan uses bundled defaults, respects --include and fails on errors', async () => {
  fs.outputFileSync(path.join(project, 'src', 'bad.js'), 'var unused = 1\n');
  fs.outputFileSync(path.join(project, 'outside', 'other.js'), 'var other = 1\n');

  const result = await cli(['scan', '--include', 'src', '--output-report'], { cwd: project });
  expect(result.exitCode).toBe(1);
  expect(result.all).toContain('src/bad.js');
  expect(result.all).not.toContain('outside/other.js');
  expect(result.all).not.toContain('Failed to load config');
  const report = fs.readJsonSync(path.join(project, 'encode-fe-lint-report.json'));
  expect(report.some((item) => item.filePath.endsWith('src/bad.js') && item.errorCount > 0)).toBe(true);
});

test('fix only changes files in the requested directory', async () => {
  const src = path.join(project, 'src', 'bad.js');
  const other = path.join(project, 'outside', 'other.js');
  fs.outputFileSync(src, 'var value = 1\nconsole.log(value)\n');
  fs.outputFileSync(other, 'var outside = 1\n');
  fs.outputFileSync(
    path.join(project, 'encode-fe-lint.config.js'),
    'module.exports = { enablePrettier: false };\n',
  );

  const result = await cli(['fix', '--include', 'src'], { cwd: project });
  expect(result.exitCode).toBe(0);
  expect(fs.readFileSync(src, 'utf8')).toContain('const value = 1;');
  expect(fs.readFileSync(other, 'utf8')).toBe('var outside = 1\n');
});

test('fix reports an unfixable syntax error as a failure', async () => {
  fs.outputFileSync(path.join(project, 'bad.js'), 'const = ;\n');
  fs.outputFileSync(
    path.join(project, 'encode-fe-lint.config.js'),
    'module.exports = { enablePrettier: false };\n',
  );

  const result = await cli(['fix'], { cwd: project });
  expect(result.exitCode).toBe(1);
  expect(result.all).toMatch(/Parsing error/);
});

test('commit-file-scan fails when the linter cannot load its configuration', async () => {
  await execa('git', ['init', '-q'], { cwd: project });
  fs.outputFileSync(path.join(project, 'file with spaces.js'), 'const value = 1;\n');
  fs.outputFileSync(
    path.join(project, 'encode-fe-lint.config.js'),
    "module.exports = { enableStylelint: false, enableMarkdownlint: false, eslintOptions: { useEslintrc: false, overrideConfig: { extends: ['missing-lint-config'] } } };\n",
  );
  await execa('git', ['add', 'file with spaces.js'], { cwd: project });

  const result = await cli(['commit-file-scan'], { cwd: project });
  expect(result.exitCode).toBe(1);
  expect(result.all).toContain('missing-lint-config');
});

test('commit-msg-scan accepts a Git hook message file', async () => {
  await execa('git', ['init', '-q'], { cwd: project });
  const config = require.resolve('@qiangzaifan/commitlint-config-encode');
  fs.outputFileSync(
    path.join(project, 'commitlint.config.js'),
    `module.exports = { extends: [${JSON.stringify(config)}] };\n`,
  );
  const message = path.join(project, 'commit message');
  fs.writeFileSync(message, 'invalid message\n');
  const invalid = await cli(['commit-msg-scan', message], { cwd: project });
  expect(invalid.exitCode).toBe(1);
  fs.writeFileSync(message, 'feat: add example\n');
  const valid = await cli(['commit-msg-scan', message], { cwd: project });
  expect(valid.exitCode).toBe(0);
});
