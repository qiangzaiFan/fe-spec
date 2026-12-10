---
title: 手写 encode-fe-lint：第五阶段，配置与多工具检查
categories:
  - 脚手架规范
tags:
  - 手写实践
  - TypeScript
  - ESLint
  - Stylelint
  - Markdownlint
---

# 手写 encode-fe-lint：第五阶段，配置与多工具检查

[第四阶段](./encode-fe-lint-handbook-stage-4.md)已经可以检查和修复 JavaScript。这一阶段继续在 `packages/my-encode-fe-lint` 中手写：把默认规则移到配置模块，允许项目覆盖规则，再接入 CSS 和 Markdown 检查。

本阶段的目标：

- 用 `my-encode-fe-lint.config.cjs` 设置检查范围、工具开关和规则。
- 用 ESLint 检查 `.js`，Stylelint 检查 `.css`，Markdownlint 检查 `.md`。
- 把三个工具的结果转换成同一种结构，统一输出和计算退出码。
- `fix` 应用工具提供的自动修复，并报告修复后剩余的问题。

除进入项目的命令外，本文命令都在 `packages/my-encode-fe-lint` 中执行。先完成第四阶段；新源码依赖彼此配合，**按顺序写完第 3 至 8 节，保存所有文件后再构建**。

## 1. 确认已有项目并安装依赖

如果终端在仓库根目录，执行：

```bash
cd packages/my-encode-fe-lint
```

先确认当前目录和运行环境：

```bash
pwd
node -v
pnpm -v
```

`pwd` 应以 `/packages/my-encode-fe-lint` 结尾，`node -v` 应为 22。

如果进入目录后 `node -v` 变成 16，而你已经将 Node.js 22 安装在 `~/.local/node`，可在当前终端执行：

```bash
export PATH="$HOME/.local/node/bin:$PATH"
node -v
pnpm -v
```

这只调整当前终端查找命令的顺序；先确认 `node -v` 是 22，再继续。若你的 Node.js 22 安装在别处，请使用自己的版本管理器切换，不要直接照搬这个路径。

然后确认已完成第四阶段：

```bash
ls package.json tsconfig.json src/cli.ts src/actions/scan.ts src/example.js src/examples/double.js
node lib/cli.js scan
```

第四阶段最后的两个 JS 文件都干净时，最后一条命令应检查到两个文件，错误和警告都是 0。如果文件或命令还不一致，先回第四阶段补齐。

在练习项目中安装四个运行时依赖：

```bash
pnpm add fast-glob@3.3.3 stylelint@14.16.1 markdownlint@0.25.1 markdownlint-rule-helpers@0.13.0
```

| 依赖 | 用途 |
| --- | --- |
| `fast-glob` | 从目录或匹配模式找出候选文件 |
| `stylelint` | 检查 CSS |
| `markdownlint` | 检查 Markdown |
| `markdownlint-rule-helpers` | 根据 Markdownlint 提供的修复信息生成修复后的文本 |

它们都在工具运行时被调用，所以属于练习工具的 `dependencies`。上面的版本与原项目使用的版本体系兼容；它们已有需要的类型声明，修复辅助包的一个方法会在代码中手动标注类型。安装后可以用 `pnpm list fast-glob stylelint markdownlint markdownlint-rule-helpers --depth 0` 核对。依赖安装会更新当前包的 `package.json` 和仓库根目录的锁文件。

新建本阶段用到的文件：

```bash
touch src/types.ts src/config.ts src/files.ts src/lints.ts src/report.ts
touch src/example.css src/example.md
```

已有的 `src/actions/scan.ts` 和 `src/cli.ts` 要替换。`lib` 是构建结果，不直接编辑。

## 2. 准备三类测试文件

打开 `src/example.js`，保存以下代码：

```js
function add(left, right) {
  return left + right;
}

console.log(add(2, 3));
const unused = 1;
```

打开 `src/example.css`，保存：

```css
.box { color: #ABC; }
```

打开 `src/example.md`，保存下面这一行：

```markdown
#学习笔记
```

CSS 中的大写颜色值会违反下面设置的 `color-hex-case`；Markdown 标题的 `#` 后少了空格，会违反 `MD018`。`src/examples/double.js` 保留第四阶段修复后的干净内容。

## 3. 定义统一的结果类型

打开 `src/types.ts`，写入并保存：

```ts
import type { Linter } from 'eslint';
import type stylelint = require('stylelint');
import type markdownlint = require('markdownlint');

export interface Config {
  include: string[];
  enableESLint: boolean;
  enableStylelint: boolean;
  enableMarkdownlint: boolean;
  eslintRules: Linter.RulesRecord;
  stylelintRules: stylelint.ConfigRules;
  markdownlintRules: markdownlint.Configuration;
}

export interface ScanOptions {
  cwd?: string;
  patterns?: string[];
  fix?: boolean;
  quiet?: boolean;
}

export interface LintMessage {
  tool: 'eslint' | 'stylelint' | 'markdownlint';
  filePath: string;
  line: number;
  column: number;
  severity: 1 | 2;
  rule: string;
  message: string;
}

export interface LintOutput {
  text: string;
  messages: LintMessage[];
}

export interface ScanReport {
  fileCount: number;
  messages: LintMessage[];
  errorCount: number;
  warningCount: number;
}
```

第四阶段只处理 ESLint 结果；现在三个工具返回的数据格式不同。`LintMessage` 定义每条问题统一包含哪些信息：来源、文件、行列、严重程度、规则名和说明。`ScanReport` 是一次扫描的汇总。

`severity` 继续沿用 `1` 为警告、`2` 为错误。Markdownlint 在这份练习里统一作为警告处理，与原项目的 Markdown 结果处理方式一致。

`import type` 只引入类型，编译后的 JavaScript 不需要这一条导入。`import type 名称 = require(...)` 用于当前 CommonJS 配置下声明使用 `export =` 的包的类型。

## 4. 定义默认配置和项目覆盖配置

打开 `src/config.ts`，写入并保存：

```ts
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Config } from './types';

export const defaultConfig: Config = {
  include: ['src'],
  enableESLint: true,
  enableStylelint: true,
  enableMarkdownlint: true,
  eslintRules: {
    'no-unused-vars': 'error',
    'no-console': 'warn',
    semi: ['error', 'always'],
  },
  stylelintRules: {
    'color-no-invalid-hex': true,
    'color-hex-case': 'lower',
  },
  markdownlintRules: {
    default: false,
    MD018: true,
  },
};

export function loadConfig(cwd: string): Config {
  const file = resolve(cwd, 'my-encode-fe-lint.config.cjs');
  let custom: Partial<Config> = {};

  if (existsSync(file)) {
    delete require.cache[require.resolve(file)];
    custom = require(file);
    if (!custom || typeof custom !== 'object' || Array.isArray(custom)) {
      throw new Error('配置文件必须通过 module.exports 导出对象');
    }
  }

  const config: Config = {
    ...defaultConfig,
    ...custom,
    eslintRules: { ...defaultConfig.eslintRules, ...custom.eslintRules },
    stylelintRules: { ...defaultConfig.stylelintRules, ...custom.stylelintRules },
    markdownlintRules: {
      ...defaultConfig.markdownlintRules,
      ...custom.markdownlintRules,
    },
  };

  if (!Array.isArray(config.include) || config.include.length === 0 ||
      config.include.some((item) => typeof item !== 'string' || !item.trim())) {
    throw new Error('include 必须是非空字符串数组');
  }
  for (const enabled of [config.enableESLint, config.enableStylelint, config.enableMarkdownlint]) {
    if (typeof enabled !== 'boolean') {
      throw new Error('enableESLint、enableStylelint、enableMarkdownlint 必须是布尔值');
    }
  }

  return config;
}
```

运行时以当前项目目录为起点查找 `my-encode-fe-lint.config.cjs`：没有文件就用 `defaultConfig`；有文件就读取其中导出的对象。

合并的顺序是：先放默认值，再放项目中的值，所以用户配置优先。三个规则对象再分别合并一次：例如只覆盖 `no-console`，仍然保留默认的 `no-unused-vars` 和 `semi`。**规则的某个值本身直接替换，不做无限层级的深合并。**

`include` 必须是非空字符串数组，三个 `enable...` 必须是布尔值；这里做基本校验。规则内容是否有效由对应工具校验。

文件扩展名 `.cjs` 表示 CommonJS，可以用 `module.exports` 导出对象；即使使用这个工具的项目声明了 `"type": "module"`，它也仍按 CommonJS 读取。每次加载前删除 Node.js 的对应模块缓存，让同一进程再次扫描时能读到更新后的配置。

## 5. 查找需要检查的文件

打开 `src/files.ts`，写入并保存：

```ts
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import fg = require('fast-glob');
import type { Config } from './types';

export function isEnabled(file: string, config: Config): boolean {
  switch (extname(file)) {
    case '.js': return config.enableESLint;
    case '.css': return config.enableStylelint;
    case '.md': return config.enableMarkdownlint;
    default: return false;
  }
}

export async function getFiles(cwd: string, patterns: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const pattern of patterns) {
    const absolute = resolve(cwd, pattern);
    const glob = existsSync(absolute) && statSync(absolute).isDirectory()
      ? join(pattern, '**/*.{js,css,md}').split(sep).join('/')
      : pattern;
    const matched = await fg(glob, {
      cwd,
      absolute: true,
      onlyFiles: true,
      unique: true,
      ignore: ['**/node_modules/**', '**/lib/**', '**/dist/**', '**/playground/**', '**/artifacts/**'],
    });
    const supported = matched.filter((file) => ['.js', '.css', '.md'].includes(extname(file)));
    if (supported.length === 0) {
      throw new Error('没有匹配到 JS、CSS 或 Markdown 文件：' + pattern);
    }
    files.push(...supported);
  }
  return [...new Set(files)].sort();
}
```

目录会转换为检查其子目录的匹配模式；用户传入文件名或 glob 时，直接交给 `fast-glob`。结果去重并排序，再由 `isEnabled` 根据扩展名和开关决定是否检查。

`node_modules`、`lib`、`dist`、`playground`、`artifacts` 是本教程排除的目录。每个输入路径都必须匹配到至少一个支持的文件；路径输错时直接报错，避免误以为检查通过。被开关关闭的文件不会计入最终检查数量。

本阶段只支持普通的 `.js`、`.css` 和 `.md`，还没有为 TypeScript、Vue、SCSS 等配置解析器。

## 6. 接入三个检查工具

打开 `src/lints.ts`，写入并保存：

```ts
import { extname } from 'node:path';
import { ESLint } from 'eslint';
import stylelint = require('stylelint');
import markdownlint = require('markdownlint');
import type { Config, LintOutput } from './types';

const helpers: {
  applyFixes(text: string, errors: markdownlint.LintError[]): string;
} = require('markdownlint-rule-helpers');

export async function lintText(
  cwd: string,
  filePath: string,
  source: string,
  config: Config,
  fix: boolean,
): Promise<LintOutput> {
  if (extname(filePath) === '.js') {
    const eslint = new ESLint({
      cwd,
      useEslintrc: false,
      fix,
      overrideConfig: {
        env: { es2021: true, node: true },
        parserOptions: { ecmaVersion: 2021 },
        rules: config.eslintRules,
      },
    });
    const [result] = await eslint.lintText(source, { filePath });
    return {
      text: result.output ?? source,
      messages: result.messages.map((message) => ({
        tool: 'eslint', filePath,
        line: message.line ?? 0, column: message.column ?? 0,
        severity: message.severity === 2 ? 2 as const : 1 as const,
        rule: message.ruleId || '解析错误', message: message.message,
      })),
    };
  }

  if (extname(filePath) === '.css') {
    const options = { codeFilename: filePath, config: { rules: config.stylelintRules } };
    let text = source;
    let report = await stylelint.lint({ ...options, code: text, fix: false });
    const hasSyntaxError = (result: stylelint.LinterResult) => result.results.some(
      (file) => file.parseErrors.length > 0 ||
        file.warnings.some((warning) => warning.rule === 'CssSyntaxError'),
    );

    if (fix && !hasSyntaxError(report)) {
      const fixed = await stylelint.lint({ ...options, code: text, fix: true });
      if (hasSyntaxError(fixed)) throw new Error('CSS 修复后出现语法错误：' + filePath);
      text = fixed.output;
      report = await stylelint.lint({ ...options, code: text, fix: false });
    }
    const invalid = report.results.flatMap((result) => result.invalidOptionWarnings);
    if (invalid.length > 0) {
      throw new Error(invalid.map((warning) => warning.text).join('\n'));
    }
    return {
      text,
      messages: report.results.flatMap((result) => [
        ...result.warnings.map((warning) => ({
          tool: 'stylelint' as const, filePath,
          line: warning.line ?? 0, column: warning.column ?? 0,
          severity: warning.severity === 'error' ? 2 as const : 1 as const,
          rule: warning.rule, message: warning.text,
        })),
        ...result.parseErrors.map((error) => ({
          tool: 'stylelint' as const, filePath,
          line: error.line ?? 0, column: error.column ?? 0,
          severity: 2 as const, rule: 'CssSyntaxError', message: error.text,
        })),
      ]),
    };
  }

  let text = source;
  const check = () => markdownlint.sync({
    strings: { [filePath]: text },
    config: config.markdownlintRules,
    resultVersion: 3,
  })[filePath];
  let errors = check();
  if (fix) {
    text = helpers.applyFixes(text, errors);
    errors = check();
  }
  return {
    text,
    messages: errors.map((error) => ({
      tool: 'markdownlint', filePath,
      line: error.lineNumber, column: error.errorRange?.[0] ?? 1,
      severity: 1,
      rule: error.ruleNames[0], message: error.ruleDescription,
    })),
  };
}
```

`lintText` 接收文件路径和文本，返回统一的 `{ text, messages }`：`text` 是原文或修复后的文本，`messages` 是仍然存在的问题。

| 工具 | 这里如何检查 | 修复后如何得到剩余问题 |
| --- | --- | --- |
| ESLint | `eslint.lintText` | 使用返回的消息和 `output` |
| Stylelint | `stylelint.lint` | 没有语法错误时尝试修复，再检查一次 |
| Markdownlint | `markdownlint.sync` | 用 `applyFixes` 处理修复信息，再检查一次 |

第四阶段使用 `lintFiles` 和 `ESLint.outputFixes`。这里为了让三个工具都接收文本、返回文本，改用 `lintText`；第 8 节统一负责把变化写入磁盘。它也为第七阶段检查 Git 暂存区中的文本做准备。

`resultVersion: 3` 让 Markdownlint 0.25.1 保留 `fixInfo`；没有这个选项，默认结果不包含修复信息，`applyFixes` 就无法执行这里的修复。不是所有规则都提供自动修复，修复后仍有问题时要手动处理。

Stylelint 先检查 CSS 语法。若存在 `CssSyntaxError`，这里会报告错误并保留原文，不对该文件尝试自动修复；这样可以先由使用者处理损坏的语法。

`markdownlint-rule-helpers` 这里没有直接使用的声明文件，因此只给需要的 `applyFixes` 写出参数和返回值类型。ESLint 的类型还把 `0` 包含在级别联合类型中；实际消息是警告或错误，这里明确转换成统一的 `1 | 2`。

## 7. 汇总并打印结果

打开 `src/report.ts`，写入并保存：

```ts
import { relative } from 'node:path';
import type { LintMessage, ScanReport } from './types';

export function createReport(fileCount: number, messages: LintMessage[], quiet: boolean): ScanReport {
  const shown = messages.filter((message) => !quiet || message.severity === 2);
  return {
    fileCount,
    messages: shown,
    errorCount: shown.filter((message) => message.severity === 2).length,
    warningCount: shown.filter((message) => message.severity === 1).length,
  };
}

export function printReport(report: ScanReport, cwd = process.cwd()): void {
  for (const message of report.messages) {
    const file = relative(cwd, message.filePath);
    const level = message.severity === 2 ? '错误' : '警告';
    console.log('[' + message.tool + '] ' + file + ':' + message.line + ':' + message.column +
      ' ' + level + ' ' + message.rule + ': ' + message.message);
  }
  console.log('检查文件：' + report.fileCount + '，错误：' + report.errorCount + '，警告：' + report.warningCount);
}
```

`createReport` 将消息汇总为一个对象。开启 `quiet` 时先隐藏警告，错误数保持不变，报告中的警告数显示为 0；它不会改变检查规则或阻止修复。`printReport` 只负责展示，不负责调用检查工具。

## 8. 连接扫描流程和 CLI

先打开 `src/actions/scan.ts`，替换并保存：

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadConfig } from '../config';
import { getFiles, isEnabled } from '../files';
import { lintText } from '../lints';
import { createReport } from '../report';
import type { LintMessage, ScanOptions, ScanReport } from '../types';

export default async function scan(options: ScanOptions = {}): Promise<ScanReport> {
  const cwd = resolve(options.cwd || process.cwd());
  const config = loadConfig(cwd);
  const patterns = options.patterns?.length ? options.patterns : config.include;
  const files = (await getFiles(cwd, patterns)).filter((file) => isEnabled(file, config));
  const messages: LintMessage[] = [];

  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const result = await lintText(cwd, file, source, config, Boolean(options.fix));
    if (options.fix && result.text !== source) {
      await writeFile(file, result.text, 'utf8');
    }
    messages.push(...result.messages);
  }

  return createReport(files.length, messages, Boolean(options.quiet));
}
```

流程是：读取配置 → 确定路径 → 找文件 → 读文件 → 交给对应工具 → 必要时写入修复 → 生成统一报告。`scan` 现在返回 `ScanReport`，不再只返回错误数量，因此调用它的 CLI 也要一起改。

再打开 `src/cli.ts`，替换并保存：

```ts
#!/usr/bin/env node

import { program } from 'commander';
import scan from './actions/scan';
import { printReport } from './report';

program.name('my-encode-fe-lint').description('手写前端代码规范工具').version('1.0.0');

program
  .command('scan [patterns...]')
  .description('扫描代码规范问题，默认使用项目配置的 include')
  .option('-q, --quiet', '仅报告错误信息')
  .action(async (patterns: string[], cmd) => {
    const report = await scan({ patterns, fix: false, quiet: Boolean(cmd.quiet) });
    printReport(report);
    if (report.errorCount > 0) process.exitCode = 1;
  });

program
  .command('fix [patterns...]')
  .description('自动修复代码规范问题，默认使用项目配置的 include')
  .option('-q, --quiet', '仅报告错误信息')
  .action(async (patterns: string[], cmd) => {
    const report = await scan({ patterns, fix: true, quiet: Boolean(cmd.quiet) });
    printReport(report);
    if (report.errorCount > 0) process.exitCode = 1;
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
```

这里把 Commander 收到的 `patterns` 原样传入；`scan` 收到空数组时才使用配置中的 `include`。显式传入的路径优先于 `include`，但工具开关仍然生效。

## 9. 构建并验证默认配置

确认第 3 至 8 节所有 TS 文件已保存，在练习项目中执行：

```bash
pnpm build
node lib/cli.js scan
```

假设 `src` 下只有第四阶段的两个 JS 文件和本阶段新建的 CSS、Markdown 文件，输出类似：

```text
[stylelint] src/example.css:1:15 错误 color-hex-case: Expected "#ABC" to be "#abc" (color-hex-case)
[eslint] src/example.js:5:1 警告 no-console: Unexpected console statement.
[eslint] src/example.js:6:7 错误 no-unused-vars: 'unused' is assigned a value but never used.
[markdownlint] src/example.md:1:1 警告 MD018: No space after hash on atx style heading
检查文件：4，错误：2，警告：2
```

这次 CSS 的颜色大小写算错误，Markdown 标题算警告。JS、CSS、Markdown 的文件会按路径排序；没有问题的 `double.js` 不打印消息，但计入文件数。`scan` 的退出码是 1，因为有错误。

执行 `node lib/cli.js scan --quiet`，应只显示两条错误，汇总中警告为 0。再执行：

```bash
node lib/cli.js fix
```

修复后 CSS 应变为 `#abc`，Markdown 标题应变为 `# 学习笔记`；JS 的未使用变量和 `console` 仍在。报告应为“检查文件：4，错误：1，警告：1”，退出码仍为 1。打开文件核对修复内容；修改 JS/CSS/Markdown 内容只需保存，修改 TS 源码后才要重新执行 `pnpm build`。

## 10. 手写项目配置并验证覆盖

在练习项目根目录新建配置文件：

```bash
touch my-encode-fe-lint.config.cjs
```

写入并保存：

```js
module.exports = {
  include: ['src'],
  enableStylelint: false,
  eslintRules: {
    'no-console': 'off',
  },
};
```

再次执行 `node lib/cli.js scan`：CSS 检查被关闭，`no-console` 也被关闭；在第 9 节修复 CSS 和 Markdown 后，报告应为“检查文件：3，错误：1，警告：0”。未使用的变量仍是错误，说明没有被覆盖的默认规则继续生效。

编辑配置后不需要构建：`.cjs` 是运行时直接读取的文件。把 `enableStylelint` 改回 `true` 或移除它可恢复默认值。显式传文件也可以验证：

```bash
node lib/cli.js scan src/example.js
node lib/cli.js scan "src/**/*.css"
```

第二条命令在 `enableStylelint: false` 时找到 CSS，但没有启用的文件，故汇总为 0 个检查文件；重新启用后才会检查它。通配符加引号的原因见第四阶段。

接下来把 `src/example.js` 恢复为第四阶段的干净示例，再执行 `node lib/cli.js scan`，应没有错误。这个手写的配置可以保留；第六阶段会在独立演示项目中生成同名配置，不会覆盖已有文件。

## 11. 自查与常见问题

- [ ] 能解释默认配置和项目配置按什么顺序合并。
- [ ] 能说明显式路径与 `include` 的优先级。
- [ ] 能说出三个文件类型分别交给哪个工具。
- [ ] 能说出为什么 Markdownlint 要设置 `resultVersion: 3`。
- [ ] 能说明扫描只读文件，而修复会写回有变化的文件。
- [ ] 能说明 `quiet` 隐藏警告，但不关闭规则。

| 现象 | 检查方法 |
| --- | --- |
| 构建提示找不到模块 | 是否在练习项目安装了第 1 节的四个依赖 |
| 提示 `include` 必须是数组 | 配置是否写成 `['src']`，而不是单独的字符串 |
| 提示没有匹配文件 | 先看 `pwd`，再检查文件名和带引号的 glob |
| CSS 不检查 | 检查 `enableStylelint` 是否被设置为 `false` |
| Markdown 标题仍不自动修复 | 是否使用了 `resultVersion: 3`，并重新构建 |
| CSS 报告 `CssSyntaxError` 且没有自动修改 | 先手动处理 CSS 语法错误，再重试修复 |
| 修改源码结果没变 | TS 需要重新构建；配置与被检查的文件只需保存 |
| 有警告但退出码为 0 | 普通扫描只因错误失败；第七阶段会学习严格模式 |

可以对照原包的 [scan.ts](../../packages/encode-fe-lint/src/actions/scan.ts)、[doStylelint.ts](../../packages/encode-fe-lint/src/lints/stylelint/doStylelint.ts) 和 [doMarkdownlint.ts](../../packages/encode-fe-lint/src/lints/markdownlint/doMarkdownlint.ts)。原包支持更多文件类型与配置项，这里先完成一条能够运行的简化流程。

## 12. 本阶段的验证范围

本篇源码已从文档提取到临时项目，使用 Node.js 22、pnpm 10 和已安装的指定版本依赖构建。验证覆盖三种文件的扫描与修复、配置覆盖、quiet、路径不存在，以及 CSS 语法错误时保留原文件。

完成后继续：[第六阶段：初始化项目和生成配置](./encode-fe-lint-handbook-stage-6.md)。
