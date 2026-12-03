const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { ESLint } = require('eslint');
const plugin = require('..');

test('the npm package contains its entry point', () => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'eslint-plugin-pack-'));
  try {
    const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, npm_config_cache: cache },
      encoding: 'utf8',
    });
    const packed = JSON.parse(output)[0];
    const manifest = require('../package.json');
    expect(packed.files.map((file) => file.path)).toContain(manifest.main);
  } finally {
    fs.rmSync(cache, { recursive: true, force: true });
  }
});

test('the recommended configuration loads the custom rules', async () => {
  const eslint = new ESLint({
    useEslintrc: false,
    plugins: { '@qiangzaifan/encode': plugin },
    overrideConfig: { extends: ['plugin:@qiangzaifan/encode/recommended'] },
  });
  const [result] = await eslint.lintText('var password = "example";');
  expect(result.messages.some((message) => message.ruleId === '@qiangzaifan/encode/no-secret-info')).toBe(true);
});
