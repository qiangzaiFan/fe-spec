---
title: 手写 encode-fe-lint：第六阶段，初始化项目和生成配置
categories:
  - 脚手架规范
tags:
  - 手写实践
  - TypeScript
  - Node.js
  - EJS
---

# 手写 encode-fe-lint：第六阶段，初始化项目和生成配置

[第五阶段](./encode-fe-lint-handbook-stage-5.md)已经能读取项目根目录的 `my-encode-fe-lint.config.cjs`。这一阶段手写 `init`：先询问需要启用哪些检查，再根据回答生成这个配置文件。

本篇继续修改 `packages/my-encode-fe-lint`；除进入目录和进入演示项目的命令外，所有命令都在练习工具目录执行。测试初始化时会明确进入 `playground` 中的独立演示项目。请先完成第五阶段。

## 1. 安装本阶段的依赖

如果终端在仓库根目录，先进入练习工具：

```bash
cd packages/my-encode-fe-lint
```

确认当前目录和第五阶段的文件：

```bash
pwd
node -v
pnpm -v
ls package.json tsconfig.json src/cli.ts src/config.ts src/actions/scan.ts
```

`pwd` 应以 `/packages/my-encode-fe-lint` 结尾，Node.js 使用 22。如果切换目录后版本变化，先按第五阶段的环境说明切换回来。安装运行时依赖：

```bash
pnpm add inquirer@7.3.3 ejs@3.1.10
```

安装 TypeScript 编译时使用的类型：

```bash
pnpm add -D @types/inquirer@7.3.3 @types/ejs@3.1.5
```

| 依赖 | 作用 | 位置 |
| --- | --- | --- |
| `inquirer` | 在终端提出问题并读取回答 | `dependencies` |
| `ejs` | 把模板和回答合成配置文件内容 | `dependencies` |
| `@types/inquirer`、`@types/ejs` | 给 TypeScript 提供类型声明 | `devDependencies` |

版本固定是为了与原包使用的 CommonJS API 对照。不要在本教程中直接换成最新版后照搬本阶段代码。

## 2. 创建源码、模板和构建脚本

以下命令在练习工具目录执行：

```bash
mkdir -p src/actions src/templates scripts
touch src/actions/init.ts src/templates/my-encode-fe-lint.config.cjs.ejs scripts/copy-templates.cjs
touch .gitignore
```

`touch` 不会清空已有文件。打开练习工具根目录的 `.gitignore`，在已有内容末尾补上以下两行；已有相同配置就不用重复写：

```gitignore
playground/
artifacts/
```

后面在 `playground` 创建演示项目，第七阶段会在 `artifacts` 生成本地压缩包。忽略规则作用于尚未跟踪的文件；不会自动移除 Git 已跟踪的文件。

## 3. 写 EJS 配置模板

打开 `src/templates/my-encode-fe-lint.config.cjs.ejs`，写入并保存：

```ejs
module.exports = {
  include: ['src'],
  enableESLint: true,
  enableStylelint: <%= enableStylelint %>,
  enableMarkdownlint: <%= enableMarkdownlint %>,
};
```

这不是直接给 Node.js 运行的配置：`<%= enableStylelint %>` 是 EJS 模板标记。假设用户回答 CSS 检查选否、Markdown 检查选是，渲染后会得到：

```js
module.exports = {
  include: ['src'],
  enableESLint: true,
  enableStylelint: false,
  enableMarkdownlint: true,
};
```

生成的文件名会去掉末尾的 `.ejs`，正好是第五阶段读取的 `my-encode-fe-lint.config.cjs`。没有写出来的规则继续使用第五阶段的默认值。

## 4. 写 init 函数

打开 `src/actions/init.ts`，写入并保存：

```ts
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import inquirer = require('inquirer');
import ejs = require('ejs');

interface Answers {
  enableStylelint: boolean;
  enableMarkdownlint: boolean;
}

export default async function init(yes: boolean, cwd = process.cwd()): Promise<void> {
  if (!existsSync(resolve(cwd, 'package.json'))) {
    throw new Error('当前目录没有 package.json，请先进入要初始化的项目');
  }

  const answers: Answers = yes
    ? { enableStylelint: true, enableMarkdownlint: true }
    : await inquirer.prompt<Answers>([
      { type: 'confirm', name: 'enableStylelint', message: '启用 CSS 检查吗？', default: true },
      { type: 'confirm', name: 'enableMarkdownlint', message: '启用 Markdown 检查吗？', default: true },
    ]);

  const templateDir = resolve(__dirname, '../templates');
  const names = (await readdir(templateDir)).filter((name) => name.endsWith('.ejs')).sort();
  if (names.length === 0) throw new Error('没有找到初始化模板');

  for (const name of names) {
    const source = await readFile(resolve(templateDir, name), 'utf8');
    const content = ejs.render(source, answers);
    const targetName = name.slice(0, -4);
    try {
      await writeFile(resolve(cwd, targetName), content, { encoding: 'utf8', flag: 'wx' });
      console.log('已创建：' + targetName);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        console.log('已存在，跳过：' + targetName);
      } else {
        throw error;
      }
    }
  }
}
```

逐步理解这段代码：

1. `yes` 为 `true` 时直接使用默认回答；否则用 Inquirer 依次提两个 `confirm` 问题。
2. `__dirname` 是编译后当前模块所在目录；从 `lib/actions` 向上找到 `lib/templates`。
3. 读取每个 `.ejs` 模板，用 `ejs.render(source, answers)` 生成实际内容。
4. `name.slice(0, -4)` 去掉文件名末尾的 `.ejs`。
5. `writeFile` 的 `flag: 'wx'` 只在目标不存在时创建；已存在时会收到 `EEXIST`，打印“跳过”并保留原文件。

这里检查演示项目是否有 `package.json`，并生成配置；本阶段不自动安装依赖或改写现有配置。第七阶段会在独立项目里安装打好的工具并配置 Git 钩子。

## 5. 把模板复制到 lib

TypeScript 的 `tsc` 会编译 `.ts`，不会自动把 `.ejs` 文件复制到 `lib`。因此还需要一个构建脚本。

打开 `scripts/copy-templates.cjs`，写入并保存：

```js
const { cp, mkdir } = require('node:fs/promises');
const { resolve } = require('node:path');

async function copyTemplates() {
  const source = resolve(__dirname, '../src/templates');
  const destination = resolve(__dirname, '../lib/templates');
  await mkdir(destination, { recursive: true });
  await cp(source, destination, { recursive: true });
}

copyTemplates().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
```

打开练习工具的 `package.json`，在已有的 `scripts` 对象中，把 `build` 的值改成：

```json
"build": "tsc && node scripts/copy-templates.cjs"
```

只修改这一项，保留其他字段和依赖；如果 `scripts` 内还有其他项目，注意用逗号分隔。`&&` 表示前面的编译成功后才执行复制。`cp`、`mkdir` 和 `resolve` 来自 Node.js 自带模块。

## 6. 把 init 接入 CLI

打开 `src/cli.ts`，替换并保存：

```ts
#!/usr/bin/env node

import { program } from 'commander';
import init from './actions/init';
import scan from './actions/scan';
import { printReport } from './report';

program.name('my-encode-fe-lint').description('手写前端代码规范工具').version('1.0.0');

program
  .command('init')
  .description('为当前项目生成检查配置')
  .option('-y, --yes', '使用默认选项，跳过交互提问')
  .action(async (cmd) => {
    await init(Boolean(cmd.yes));
  });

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

`init` 接受 `-y, --yes`。不传时先询问；传入时使用默认值。配置写入是异步的，所以命令回调用 `async/await`；错误仍由入口的 `parseAsync(...).catch(...)` 处理。

## 7. 构建并检查模板是否复制

确认上面所有文件已保存，仍在练习工具目录中执行：

```bash
pnpm build
ls lib/templates/my-encode-fe-lint.config.cjs.ejs
node lib/cli.js init --help
```

`ls` 应能找到模板，帮助中应包含 `-y, --yes`。如果找不到模板，检查 `build` 脚本是否包含复制步骤，或者源模板路径是否拼错。

## 8. 在独立演示项目中验证交互

从练习工具目录创建一个演示项目：

```bash
mkdir -p playground/init-demo/src
cd playground/init-demo
node -v
pnpm -v
```

现在命令目录是 `packages/my-encode-fe-lint/playground/init-demo`。确认 Node.js 仍是 22；如果切换目录后版本发生变化，先按第五阶段的环境说明调整。然后创建项目清单：

```bash
pnpm init
```

`pnpm init` 创建的是演示项目的 `package.json`，不会重新初始化练习工具。

从这个目录运行编译后的 CLI：

```bash
node ../../lib/cli.js init
```

CLI 的文件在练习工具的 `lib` 中；`process.cwd()` 是当前演示项目，因此生成的配置会写在 `init-demo`。当出现问题时，输入 `n` 回车关闭 CSS 检查，在 Markdown 问题处直接回车使用默认的“是”。

查看生成结果：

```bash
cat my-encode-fe-lint.config.cjs
```

应看到 `enableStylelint: false` 和 `enableMarkdownlint: true`。再运行一次 `node ../../lib/cli.js init --yes`，应提示“已存在，跳过”，内容仍保持刚才的选择。

为演示项目创建测试文件：

```bash
touch src/example.js
```

打开演示项目的 `src/example.js`，写入并保存：

```js
module.exports = 1;
```

执行 `node ../../lib/cli.js scan`，应显示“检查文件：1，错误：0，警告：0”，退出码为 0。这说明刚生成的配置能被第五阶段的扫描流程读取。

本阶段演示项目还没有安装这个工具，所以先用 `node ../../lib/cli.js` 指向练习工具的构建产物；第七阶段会通过本地压缩包安装，届时再用 `pnpm exec my-encode-fe-lint`。

## 9. 验证 --yes 和缺少项目清单的情况

先从 `playground/init-demo` 回到练习工具目录，再创建另一个演示项目：

```bash
cd ../..
mkdir -p playground/init-default
cd playground/init-default
pnpm init
node ../../lib/cli.js init --yes
```

命令不会提问，生成的配置中两个开关均为 `true`。如果对没有 `package.json` 的目录执行 `init`，命令会报错并返回非 0 退出码，不会生成配置。

完成后从 `playground/init-default` 回到练习工具目录：

```bash
cd ../..
```

## 10. 自查与常见问题

- [ ] 能说明 Inquirer 的回答怎样变成 EJS 模板变量。
- [ ] 能说明 `process.cwd()` 和 `__dirname` 在这个流程中分别指向哪里。
- [ ] 能说明为什么构建时要复制模板。
- [ ] 能用 `--yes` 跳过问题，也能验证已有配置没有被覆盖。
- [ ] 能解释工具位置和被初始化项目目录为什么可以不同。

| 现象 | 检查方法 |
| --- | --- |
| TS 提示找不到 Inquirer 或 EJS 声明 | 是否安装了第 1 节的两个 `@types` 包 |
| `ENOENT` 找不到 `lib/templates` | 是否保存模板并执行包含复制脚本的 `pnpm build` |
| `init` 没有出现在帮助中 | 是否保存 CLI 并重新构建 |
| 生成的位置不对 | 执行 `pwd`；`init` 写到命令运行时的当前目录 |
| 提示配置已存在 | 本阶段按文件跳过已有目标；打开原文件检查，不会自动覆盖 |
| 演示项目提示缺少 `package.json` | 是否进入了 `playground/init-demo` 并执行 `pnpm init` |

可以对照原包的 [init.ts](../../packages/encode-fe-lint/src/actions/init.ts) 和 [generate-template.ts](../../packages/encode-fe-lint/src/utils/generate-template.ts)。原包还有更多交互、冲突处理和依赖安装，这里先完成可重复运行的最小流程。

## 11. 本阶段的验证范围

本篇源码已在临时项目编译并复制模板；交互提问、`--yes`、已有文件跳过、缺少项目清单时报错和演示项目扫描均已验证。交互提问也在 Node.js 22 的终端中验证过。

完成后继续：[第七阶段：Git 提交检查和本地打包](./encode-fe-lint-handbook-stage-7.md)。
