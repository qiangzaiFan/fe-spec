---
title: 手写 encode-fe-lint：第七阶段，Git 提交检查和本地打包
categories:
  - 脚手架规范
tags:
  - 手写实践
  - TypeScript
  - Node.js
  - Git
  - Husky
---

# 手写 encode-fe-lint：第七阶段，Git 提交检查和本地打包

[第六阶段](./encode-fe-lint-handbook-stage-6.md)让工具能生成项目配置。本阶段让工具在 Git 提交时检查暂存的文件和提交说明，并把工具打成本地安装包，供另一个项目使用。

先完成第五、六阶段。本文先在 `packages/my-encode-fe-lint` 手写源码、构建和打包；之后明确进入 `playground/git-demo` 进行 Git 实验。**演示项目会有自己的独立 Git 仓库，命令不要在外层仓库根目录执行。**

完成后可以理解：

- 为什么 Git 提交钩子要检查暂存区，而不是直接读工作区文件。
- 如何用 Husky 调用我们的命令，并让错误阻止提交。
- `bin`、`main`、`types` 与 `files` 如何服务不同的使用方式。

## 1. 安装提交信息检查器

如果终端在外层仓库根目录，先进入练习工具：

```bash
cd packages/my-encode-fe-lint
```

以下源码修改和依赖安装都在这个目录中执行。先核对：

```bash
pwd
node -v
pnpm -v
ls src/cli.ts src/actions/init.ts src/actions/scan.ts src/lints.ts src/report.ts scripts/copy-templates.cjs
```

`pwd` 应以 `/packages/my-encode-fe-lint` 结尾，Node.js 使用 22。如果切换目录后版本变化，先按第五阶段的环境说明切换回来。安装与原包同版本体系的 commitlint：

```bash
pnpm add @commitlint/cli@16.3.0
pnpm add --save-prod @types/eslint@8.56.12
```

工具执行提交信息检查时会启动它，所以 `@commitlint/cli` 是工具的运行时依赖。Husky 则稍后安装在独立演示项目的开发依赖中，由演示项目管理自己的 Git 钩子。

第三阶段把 `@types/eslint` 放在开发依赖中，因为当时只用它编译工具。本阶段要对外提供 TypeScript 类型，而第五阶段的 `Config` 类型引用了 ESLint 的类型声明。使用方安装包后也必须能找到它，因此第二条命令把它移到 `dependencies`；`--save-prod` 表示保存为普通依赖。安装后检查练习工具的 `package.json`，确保它位于 `dependencies`。

创建本阶段的新文件：

```bash
touch src/actions/commit-file-scan.ts src/actions/commit-msg-scan.ts src/index.ts
touch src/templates/commitlint.config.cjs.ejs
```

先完成第 2 至 6 节的所有源码和配置修改，再构建。不要在练习工具目录里手动安装演示用 Git 钩子。

## 2. 检查暂存的文件

打开 `src/actions/commit-file-scan.ts`，写入并保存：

```ts
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from '../config';
import { isEnabled } from '../files';
import { lintText } from '../lints';
import { createReport, printReport } from '../report';
import type { LintMessage } from '../types';

export default async function commitFileScan(strict: boolean): Promise<number> {
  const cwd = process.cwd();
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).trim();
  if (realpathSync(cwd) !== realpathSync(root)) {
    throw new Error('请在 Git 仓库根目录执行 commit-file-scan');
  }

  const output = execFileSync('git', [
    'diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z', '--',
  ], { cwd, encoding: 'utf8' });
  const config = loadConfig(cwd);
  const files = output.split('\0').filter(Boolean)
    .filter((file) => isEnabled(file, config));
  const messages: LintMessage[] = [];

  for (const name of files) {
    const source = execFileSync('git', ['show', ':' + name], {
      cwd, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024,
    });
    const result = await lintText(cwd, resolve(cwd, name), source, config, false);
    messages.push(...result.messages);
  }

  const report = createReport(files.length, messages, !strict);
  printReport(report, cwd);
  return report.errorCount + (strict ? report.warningCount : 0);
}
```

理解这个流程：

1. `git rev-parse --show-toplevel` 找到 Git 仓库根目录；本练习要求从根目录运行这个命令。
2. `git diff --cached --name-only --diff-filter=ACMR -z` 列出本次暂存的新增、复制、修改和重命名文件。`-z` 使用零字节分隔，文件名中有空格也不会被拆错。
3. `git show :文件名` 读取暂存区中的文件内容，再交给第五阶段的 `lintText`。这里只检查已启用的 `.js`、`.css`、`.md`，删除的文件不读取。
4. `strict` 为 `false` 时只报告错误；为 `true` 时也显示警告并让警告阻止提交。两种模式都不自动修改文件。

例如，你先 `git add` 了有错的代码，之后只在编辑器里修复却没有再次 `git add`：工作区是新内容，暂存区仍是旧内容。提交实际使用暂存区，所以这里也检查旧内容。项目配置来自当前工作区的配置文件；示例只保证被检查的**文件内容**来自暂存区。

`execFileSync` 给 Git 传递参数数组，不需要拼接 shell 命令。`maxBuffer` 在这个练习中设为 10 MiB；更大的单个暂存文件需要调整或改为流式处理。

## 3. 调用 commitlint 检查提交说明

打开 `src/actions/commit-msg-scan.ts`，写入并保存：

```ts
import { spawnSync } from 'node:child_process';

export default function commitMessageScan(file: string): void {
  const result = spawnSync(process.execPath, [
    require.resolve('@commitlint/cli/cli.js'), '--edit', file,
  ], { cwd: process.cwd(), stdio: 'inherit' });

  if (result.error) throw result.error;
  if (result.status === null) throw new Error('commitlint 未能正常退出');
  if (result.status !== 0) process.exitCode = result.status;
}
```

Git 会把保存本次提交说明的文件路径交给 `commit-msg` 钩子。这里把路径继续传给 commitlint 的 `--edit` 参数；`stdio: 'inherit'` 让子进程直接显示错误。子进程失败时，把它的退出码传回当前 CLI，Git 就能知道检查没有通过。

`process.execPath` 是当前 Node.js 可执行文件的路径。`require.resolve` 根据工具自己的依赖位置找到 commitlint 入口，不要求用户额外全局安装 commitlint。

## 4. 生成提交信息规则

打开 `src/templates/commitlint.config.cjs.ejs`，写入并保存：

```ejs
module.exports = {
  rules: {
    'type-enum': [2, 'always', ['feat', 'fix', 'docs', 'chore', 'refactor', 'test']],
    'type-empty': [2, 'never'],
    'subject-empty': [2, 'never'],
  },
};
```

这个模板没有变量，但和第六阶段的配置模板一样会被复制并在 `init` 时生成。示例接受 `feat: add example`、`fix: correct button` 等格式，要求类型属于列表、类型和主题均非空。

规则数组中的 `2` 表示错误级别。实际项目可以扩展规则；本教程先用一个独立的最小配置，不依赖额外的规则预设包。

第六阶段的 `init` 会处理 `src/templates` 下的全部 `.ejs` 文件；已经存在的目标文件仍会跳过，不覆盖已有提交规则。

## 5. 提供 Node.js API

打开 `src/index.ts`，写入并保存：

```ts
export { default as scan } from './actions/scan';
export type { Config, LintMessage, ScanOptions, ScanReport } from './types';
```

这使另一个 JavaScript 程序可以导入 `scan`；CLI 仍通过 `src/cli.ts` 运行。`export type` 让 TypeScript 使用者也能引用参数和报告类型。

## 6. 接入 CLI 并整理包入口

打开 `src/cli.ts`，替换并保存：

```ts
#!/usr/bin/env node

import { program } from 'commander';
import init from './actions/init';
import commitFileScan from './actions/commit-file-scan';
import commitMessageScan from './actions/commit-msg-scan';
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
  .command('commit-file-scan')
  .description('检查 Git 暂存区中的代码')
  .option('-s, --strict', '警告也阻止提交')
  .action(async (cmd) => {
    if (await commitFileScan(Boolean(cmd.strict)) > 0) process.exitCode = 1;
  });

program
  .command('commit-msg-scan <file>')
  .description('检查 Git 提交信息文件')
  .action((file: string) => {
    commitMessageScan(file);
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

新增了两个命令：`commit-file-scan` 使用 `--strict` 决定警告是否阻止提交；`commit-msg-scan <file>` 要求传入提交说明文件路径。它们分别交给两个功能文件处理。

接下来打开练习工具的 `tsconfig.json`，在 `compilerOptions` 中加入 `"declaration": true`。最终可以核对为：

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "rootDir": "./src",
    "outDir": "./lib",
    "types": ["node"],
    "strict": true,
    "skipLibCheck": true,
    "declaration": true
  },
  "include": ["src"]
}
```

`declaration` 让 TypeScript 在构建时额外生成 `.d.ts` 类型声明。再打开练习工具的 `package.json`，保留现有依赖和脚本，调整或增加这些字段：

```json
"main": "./lib/index.js",
"types": "./lib/index.d.ts",
"files": ["lib"],
"bin": {
  "my-encode-fe-lint": "./lib/cli.js"
}
```

上面是几个需要核对的字段，不是完整的 `package.json`；已有的 `bin` 只需确认一致，原有 `main` 应替换为上面的值。保留第五、六阶段安装的所有依赖，以及包含复制模板步骤的 `build` 脚本。

| 字段 | 用途 |
| --- | --- |
| `bin` | 安装后让包管理器创建 `my-encode-fe-lint` 命令入口 |
| `main` | JavaScript 中 `require('my-encode-fe-lint')` 的入口 |
| `types` | TypeScript 使用者查找类型声明的入口 |
| `files` | 打包时包含 `lib`，其中也有复制后的模板 |

`package.json` 中继续保留 `"private": true` 即可；本阶段用本地压缩包测试，不需要发布到远程仓库。

## 7. 构建和打本地包

仍在练习工具目录执行：

```bash
pnpm build
ls lib/cli.js lib/index.js lib/index.d.ts lib/templates/commitlint.config.cjs.ejs
node lib/cli.js --help
mkdir -p artifacts
pnpm pack --pack-destination artifacts
```

帮助中应包含 `init`、`scan`、`fix`、`commit-file-scan` 和 `commit-msg-scan`。包名和版本沿用前面阶段的 `my-encode-fe-lint`、`1.0.0`，因此压缩包路径应为 `artifacts/my-encode-fe-lint-1.0.0.tgz`。如果自己改过包名或版本，后面安装命令的文件名也要对应调整。

可以查看压缩包内容：

```bash
tar -tf artifacts/my-encode-fe-lint-1.0.0.tgz
```

其中应包含 `package/lib/cli.js`、`package/lib/index.js`、`package/lib/index.d.ts` 和 `package/lib/templates/` 下的两个模板。修改工具源码或模板后，要重新构建、重新打包，并在演示项目重新安装新压缩包；已有安装不会自动读取你后来修改的源码。

## 8. 创建独立 Git 演示项目并安装本地包

**本节开始命令目录会改变。** 从练习工具目录执行：

```bash
mkdir -p playground/git-demo/src
cd playground/git-demo
pwd
node -v
pnpm -v
```

确认 `pwd` 以 `/packages/my-encode-fe-lint/playground/git-demo` 结尾，Node.js 仍是 22。如果切换目录后版本发生变化，先按第五阶段的环境说明调整。然后初始化演示项目：

```bash
pnpm init
git init
git rev-parse --show-toplevel
```

最后的路径必须以 `/packages/my-encode-fe-lint/playground/git-demo` 结尾。这里的 `git init` 为演示项目创建自己的 `.git`，不是在外层仓库安装钩子。如果这个目录已有不想修改的项目，请先换一个空演示目录，并相应调整后面的相对路径。

为演示仓库单独设置提交身份，再安装本地包和 Husky 8：

```bash
git config --local user.name "Lint Demo"
git config --local user.email "lint-demo@example.invalid"
pnpm --ignore-workspace add -D ../../artifacts/my-encode-fe-lint-1.0.0.tgz husky@8.0.3
```

`--local` 只修改演示仓库的 Git 配置。`--ignore-workspace` 让演示项目按独立项目安装，避免把依赖加到外层 pnpm workspace；它需要联网安装压缩包声明的依赖。

确认安装后的命令可用，再生成两个配置：

```bash
pnpm exec my-encode-fe-lint --help
pnpm exec my-encode-fe-lint init --yes
```

应显示创建了 `my-encode-fe-lint.config.cjs` 和 `commitlint.config.cjs`。`pnpm exec` 会在当前项目的依赖命令中找到 `bin` 建立的入口；它仍不意味着这个命令已经安装为全局命令。

## 9. 为演示仓库安装 Husky 钩子

仍在 `playground/git-demo`，依次执行：

```bash
pnpm exec husky install
pnpm exec husky add .husky/pre-commit 'pnpm exec my-encode-fe-lint commit-file-scan'
pnpm exec husky add .husky/commit-msg 'pnpm exec my-encode-fe-lint commit-msg-scan "$1"'
```

`husky install` 配置这个演示仓库使用 `.husky` 目录。`pre-commit` 在提交前检查暂存代码；`commit-msg` 收到 Git 提供的说明文件路径 `$1`，转交给我们的命令。单引号使当前终端不提前展开 `$1`；双引号让钩子执行时能正确传递包含空格的路径。

这里固定使用 Husky 8 的命令和钩子格式。对于已有的真实项目，要结合它现有的 Husky 版本和钩子配置处理，不要直接覆盖原有钩子。

## 10. 实际验证两道检查

确认仍在独立演示仓库 `playground/git-demo`。创建 `src/example.js`，写入并保存：

```js
const unused = 1;
```

只暂存这个文件并尝试提交：

```bash
git add src/example.js
git commit -m "feat: add example"
```

`pre-commit` 应报告 `no-unused-vars` 并阻止提交。现在把工作区的 `src/example.js` 改成下面这样，保存，但**先不要执行 git add**：

```js
module.exports = 1;
```

再次执行 `git commit -m "feat: add example"`，仍应报告暂存区中的 `unused`。这一步验证：改变工作区内容不会自动改变暂存区。

将修好的内容重新暂存，再试一条不符合规则的提交信息：

```bash
git add src/example.js
git commit -m "invalid message"
```

代码检查应通过，接着 commitlint 会报告类型或主题为空，`commit-msg` 阻止提交。最后输入合规的提交信息：

```bash
git commit -m "feat: add example"
```

应提交成功。这里只提交演示仓库中暂存的 `src/example.js`；不会向远程仓库推送。日志中的提交哈希和文件统计因环境而异。

演示中的配置和 `.husky` 文件仍在工作区。实际项目如果希望团队共用检查，需要把适用的配置文件和钩子文件纳入版本管理，并为新克隆的项目配置 Husky 安装步骤；这里的依赖指向演示目录外的本地压缩包，其他机器必须也能取得该压缩包，或改用可访问的包版本。

## 11. 验证严格模式和程序调用

仍在演示仓库，把 `src/example.js` 暂时改成并保存：

```js
console.log(1);
```

重新暂存后，手动运行两种模式：

```bash
git add src/example.js
pnpm exec my-encode-fe-lint commit-file-scan
pnpm exec my-encode-fe-lint commit-file-scan --strict
```

默认模式隐藏警告，退出码为 0；严格模式显示 `no-console` 警告，退出码为 1。实际钩子如果也希望警告阻止提交，可在演示项目的 `.husky/pre-commit` 中给命令加 `--strict`。

最后将 `src/example.js` 恢复为 `module.exports = 1;` 并重新 `git add`。在演示项目中测试通过 `main` 引入 API：

```bash
node -e "const { scan } = require('my-encode-fe-lint'); scan({ patterns: ['src'] }).then(report => console.log(report.errorCount, report.warningCount)).catch(error => { console.error(error); process.exitCode = 1; })"
```

应输出 `0 0`。这里调用的是安装包的 `lib/index.js`，返回的是第五阶段定义的报告对象，而不是终端命令的退出码。

如果还想验证 TypeScript 类型，在演示项目中安装编译器和 Node.js 类型，然后创建文件：

```bash
pnpm --ignore-workspace add -D typescript@5.9.3 @types/node@22.20.7
touch api-example.ts
```

打开演示项目中的 `api-example.ts`，写入并保存：

```ts
import { scan } from 'my-encode-fe-lint';

scan({ patterns: ['src'] }).then((report) => report.errorCount);
```

执行下面的命令；无错误输出即表示类型检查通过：

```bash
pnpm exec tsc --noEmit --strict --target ES2020 --module commonjs api-example.ts
```

`--noEmit` 只检查类型，不生成 JavaScript 文件。TypeScript 会通过安装包的 `types` 字段找到声明文件。

完成后如需回到练习工具，从演示目录执行：

```bash
cd ../..
```

## 12. 自查与常见问题

- [ ] 能说明工作区、暂存区和一次提交中保存的内容有什么关系。
- [ ] 能说明 `-z` 和 `git show :文件名` 各自的作用。
- [ ] 能在独立仓库验证代码错误、提交信息错误和成功提交。
- [ ] 能说明默认模式和 `--strict` 对警告的处理。
- [ ] 能解释 `bin` 与 `main` 的不同入口，并用本地安装包验证两者。
- [ ] 能说明为什么模板也必须被放进最终压缩包。

| 现象 | 检查方法 |
| --- | --- |
| `commit-file-scan` 提示不在仓库根目录 | 在演示项目运行 `git rev-parse --show-toplevel`，切回该目录 |
| 改了工作区但提交仍报告旧错误 | 修复后是否再次对该文件执行 `git add` |
| `commit-msg-scan` 提示缺少文件参数 | 检查 `.husky/commit-msg` 中是否保留了 `"$1"` |
| 提交时没有运行钩子 | 演示仓库是否执行了 `pnpm exec husky install`；检查 `git config --local core.hooksPath` |
| 命令找不到 | 是否在演示项目安装了本地压缩包并使用 `pnpm exec` |
| `init` 提示找不到模板 | 查看压缩包内是否包含 `lib/templates`；修改模板后要重新构建、打包和安装 |
| `require` 找不到入口或类型 | 核对 `main`、`types`、`declaration` 和压缩包内容 |
| 只出现警告却仍通过提交 | 默认模式只因错误失败；需要时为钩子加 `--strict` |

可以对照原包的 [cli.ts](../../packages/encode-fe-lint/src/cli.ts)、[git.ts](../../packages/encode-fe-lint/src/utils/git.ts)、[configure-hooks.ts](../../packages/encode-fe-lint/src/utils/configure-hooks.ts) 和 [index.ts](../../packages/encode-fe-lint/src/index.ts)。本教程用独立仓库手动配置 Husky，并读取暂存内容；原包还提供自动配置钩子及更多项目兼容逻辑。

## 13. 本阶段的验证范围

本篇源码已在临时项目构建、打包，并用 pnpm 10 安装到独立项目。验证了命令入口、TypeScript 类型声明、暂存区与工作区不一致、文件名包含空格、严格模式，以及代码和提交信息检查的失败与通过。
