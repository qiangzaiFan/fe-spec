---
title: 手写 encode-fe-lint：第三阶段，用 ESLint 检查一个文件
categories:
  - 脚手架规范
tags:
  - 手写实践
  - TypeScript
  - Node.js
  - ESLint
---

# 手写 encode-fe-lint：第三阶段，用 ESLint 检查一个文件

第二阶段用 Commander 识别 `scan` 和 `fix`，但扫描函数还只是打印日志。本阶段让 `scan` 真正调用 ESLint，检查一个明确的 JavaScript 文件。

继续使用 [第一阶段](./encode-fe-lint-handbook.md) 和 [第二阶段](./encode-fe-lint-handbook-stage-2.md) 中的 `packages/my-encode-fe-lint`。命令和依赖操作都在这个目录中执行；**只按步骤手写，不要在终端里运行下面尚未完成的最终代码。**

本阶段完成后：

- `scan` 调用 ESLint，检查 `src/example.js`。
- `no-unused-vars` 报错误，`no-console` 报警告。
- 默认显示错误和警告；传入 `--quiet` 时只显示错误。
- 发现错误时，命令以非 `0` 退出码结束。

这一阶段只检查一个文件。目录扫描、自动修复、加载项目规则和多种 Lint 工具留到后续阶段。

## 1. 检查第二阶段的项目

如果终端在仓库根目录，进入练习项目：

```bash
cd packages/my-encode-fe-lint
```

在练习项目中确认环境和现有文件：

```bash
pwd
node -v
pnpm -v
ls package.json tsconfig.json src/cli.ts
```

`pwd` 输出应以 `/packages/my-encode-fe-lint` 结尾，Node.js 应为 22，三个文件都应存在。

第二阶段要求功能文件位于 `src/actions/scan.ts`，入口从 `./actions/scan` 导入。如果你也像当前练习代码一样拼成了 `acitons`，请在编辑器中把目录改为 `actions`，并同步修正入口导入路径。本教程统一使用 `actions`。

检查 `src/cli.ts` 第一行是 `#!/usr/bin/env node`。如果是 `#!/user/bin/env node`，请改正其中的目录名。

现在的练习代码只需要能编译、运行第二阶段的命令。本阶段会重新整理 `src/actions/scan.ts` 和 `src/cli.ts`，不需要重新初始化项目或 TypeScript 配置。

## 2. 安装 ESLint 和它的 TypeScript 类型

原包使用 ESLint 8，当前仓库的锁文件解析到 `8.57.1`。先安装 CLI 运行时需要的 ESLint：

```bash
pnpm add eslint@8.57.1
```

接着安装 TypeScript 编译时用到的类型声明：

```bash
pnpm add -D @types/eslint@8.56.12
```

这两个依赖的用途不同：

| 包 | 记录位置 | 用途 |
| --- | --- | --- |
| `eslint` | `dependencies` | CLI 运行时实际执行代码检查 |
| `@types/eslint` | `devDependencies` | 让 TypeScript 认识 ESLint 的类、方法和结果类型 |

### 为什么 ESLint 在这里属于 dependencies？

要从当前正在开发的包来判断：**我们正在开发一个检查代码的工具，用户运行这个工具时，它需要调用 ESLint。**

例如，扫描函数中会写：

```ts
import { ESLint } from 'eslint';
```

按当前 CommonJS 配置编译后，生成的 JavaScript 仍需要通过 `require('eslint')` 加载 ESLint。`pnpm build` 只是编译我们的源码，不会把 ESLint 的实现打包进 `lib`。所以运行 `node lib/cli.js scan` 时，ESLint 必须已经安装。

将来别人安装这个工具时，包管理器会安装它的 `dependencies`，不会安装它的 `devDependencies`。如果我们把 ESLint 只放在 `devDependencies` 中，本地开发时可能运行正常，但别人安装后运行扫描，就可能找不到 `eslint` 模块。

不同项目中的依赖用途可以这样对照：

| 当前开发什么 | ESLint 用来做什么 | 通常放在哪里 |
| --- | --- | --- |
| 业务网站 | 开发时检查源码，网站运行时不调用它 | `devDependencies` |
| `my-encode-fe-lint` 工具 | 用户执行扫描时，工具调用它检查代码 | `dependencies` |

业务项目也可以把 `my-encode-fe-lint` 本身装到 `devDependencies` 中；这个工具内部仍把 ESLint 声明为 `dependencies`，保证工具执行时可以找到它。依赖分类取决于它在各自包中的用途。

`typescript` 和 `@types/eslint` 用于编译、类型检查，运行编译后的 CLI 时不需要它们，所以放在 `devDependencies` 中。

ESLint 8 本身不提供这里需要的 TypeScript 声明，所以两者都要安装。安装成功后分别确认：

```bash
pnpm list eslint --depth 0
pnpm list @types/eslint --depth 0
```

输出中分别应包含 `eslint 8.57.1` 和 `@types/eslint 8.56.12`。pnpm 会更新练习包的 `package.json` 和仓库根目录的 `pnpm-lock.yaml`，这些依赖记录要保留。

如果安装时遇到 `ERR_PNPM_LOCKFILE_MISSING_DEPENDENCY`，先回到仓库根目录修复锁文件：

```bash
cd ../..
pnpm install --no-frozen-lockfile
cd packages/my-encode-fe-lint
```

锁文件修复后再重试上面的依赖安装命令。

## 3. 创建一个 JavaScript 测试文件

在练习项目中创建本阶段唯一要检查的文件：

```bash
mkdir -p src
touch src/example.js
```

打开 `src/example.js`，写入并保存：

```js
function add(left, right) {
  return left + right;
}

add(2, 3);
```

这段代码先不包含我们准备检查的错误或警告。`add` 函数被调用，函数参数也参与计算；`no-unused-vars` 不应报告未使用的变量。

## 4. 在扫描函数中调用 ESLint

打开 `src/actions/scan.ts`，用下面的代码替换文件内容并保存：

```ts
import { ESLint } from 'eslint';

export interface ScanOptions {
  quiet: boolean;
}

export default async function scan(options: ScanOptions): Promise<number> {
  const eslint = new ESLint({
    useEslintrc: false,
    overrideConfig: {
      env: {
        es2021: true,
        node: true,
      },
      parserOptions: {
        ecmaVersion: 2021,
      },
      rules: {
        'no-unused-vars': 'error',
        'no-console': 'warn',
      },
    },
  });

  const results = await eslint.lintFiles('src/example.js');
  let errorCount = 0;
  let warningCount = 0;
  let shownMessageCount = 0;

  for (const result of results) {
    errorCount += result.errorCount;
    if (!options.quiet) {
      warningCount += result.warningCount;
    }

    for (const message of result.messages) {
      if (options.quiet && message.severity !== 2) {
        continue;
      }

      const level = message.severity === 2 ? '错误' : '警告';
      const rule = message.ruleId || '解析错误';
      console.log(
        `${message.line ?? 0}:${message.column ?? 0} ${level} ${rule}: ${message.message}`,
      );
      shownMessageCount += 1;
    }
  }

  if (shownMessageCount === 0) {
    console.log(options.quiet ? '未发现错误' : '未发现规范问题');
  } else {
    console.log(`错误：${errorCount}，警告：${warningCount}`);
  }

  return errorCount;
}
```

先读懂几个关键点：

| 代码 | 作用 |
| --- | --- |
| `new ESLint({...})` | 创建一个 ESLint 检查器 |
| `useEslintrc: false` | 暂时不读取项目中其他 ESLint 配置，避免本阶段混入额外规则 |
| `overrideConfig` | 给这次检查直接提供环境、语法版本和规则 |
| `'no-unused-vars': 'error'` | 未使用变量算错误，级别为 `2` |
| `'no-console': 'warn'` | 使用 `console` 算警告，级别为 `1` |
| `await eslint.lintFiles(...)` | 异步检查指定的文件；`await` 等待检查结果 |
| `result.errorCount`、`warningCount` | 分别统计文件中的错误和警告 |
| `message.ruleId`、`message.message` | 分别表示触发的规则名称和问题说明 |

### `severity` 是什么

`severity` 的意思是“严重程度”。在 ESLint 的检查结果中，`message.severity` 表示这一条问题是警告还是错误。

配置 ESLint 规则时，可以用数字，也可以用对应的字符串：

| 数字 | 字符串 | 含义 |
| --- | --- | --- |
| `0` | `'off'` | 关闭规则，不报告这条规则的问题 |
| `1` | `'warn'` | 启用规则，发现问题时报告警告 |
| `2` | `'error'` | 启用规则，发现问题时报告错误 |

本阶段配置的 `'no-console': 'warn'`，会让使用 `console.log` 的问题带上 `severity: 1`；`'no-unused-vars': 'error'` 则会让未使用变量的问题带上 `severity: 2`。

注意：`0` 是配置规则时用来关闭规则的值。关闭的规则不会产生问题消息，因此 `result.messages` 中每条消息的 `severity` 是 `1` 或 `2`，不会出现“级别为 `0` 的问题”。

再看过滤逻辑：

```ts
if (options.quiet && message.severity !== 2) {
  continue;
}
```

`&&` 表示“并且”，`!== 2` 表示“不等于 `2`”。这段代码的意思是：如果开启了 `--quiet`，并且当前问题不是错误，就跳过当前这条消息，继续处理下一条。`continue` 会跳过本轮循环剩下的代码，所以当前警告不会执行后面的打印语句。

- 普通 `scan`：错误和警告都会显示。
- `scan --quiet`：只显示 `severity` 为 `2` 的错误。

下面这一行则根据级别选择显示文字：

```ts
const level = message.severity === 2 ? '错误' : '警告';
```

`条件 ? 值一 : 值二` 是三元表达式：条件成立时取值一，否则取值二。这里就是级别等于 `2` 时显示“错误”，否则显示“警告”。

### 路径和类型说明

`eslint.lintFiles('src/example.js')` 里的路径相对于运行命令时所在的项目目录。现在它只检查这个文件，不会扫描整个 `src`。

`quiet: boolean` 中的 `boolean` 用小写，表示 TypeScript 的布尔类型。第二阶段 CLI 中的 `Boolean(cmd.quiet)` 是把值转换为布尔值的 JavaScript 函数；类型名和转换函数用途不同。

## 5. 让 CLI 等待异步检查完成

ESLint 的 `lintFiles` 是异步操作。Commander 需要用 `parseAsync` 等待异步 `.action(...)` 完成。本阶段会把 `src/cli.ts` 整理为下面的代码：

```ts
#!/usr/bin/env node

import { program } from 'commander';
import scan from './actions/scan';

program
  .name('my-encode-fe-lint')
  .description('手写前端代码规范工具')
  .version('1.0.0');

program
  .command('scan')
  .description('扫描代码规范问题')
  .option('-q, --quiet', '仅报告错误信息')
  .action(async (cmd) => {
    const errorCount = await scan({
      quiet: Boolean(cmd.quiet),
    });

    if (errorCount > 0) {
      process.exitCode = 1;
    }
  });

program
  .command('fix')
  .description('修复代码规范问题')
  .action(() => {
    console.log('自动修复将在后续阶段实现');
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
```

这里有三个变化：

- `.action(async (cmd) => ...)` 允许回调中使用 `await`，等待扫描函数返回错误数量。
- `program.parseAsync(...)` 用于有异步回调的 Commander 程序；普通同步命令才使用 `program.parse(...)`。
- `process.exitCode = 1` 标记本次命令失败，但让 Node.js 在退出前完成报告输出。`0` 表示成功，非 `0` 表示失败。

`fix` 这阶段保留为提示信息，因为自动修复是下一阶段的内容。

## 6. 编译并运行

确认 `src/actions/scan.ts`、`src/cli.ts` 和 `src/example.js` 都已保存，执行：

```bash
pnpm build
```

第一次运行现在没有问题：

```bash
node lib/cli.js scan
```

预期输出：

```text
未发现规范问题
```

检查命令的退出码：

```bash
echo $?
```

预期是 `0`。它表示 ESLint 检查顺利完成，没有发现错误。

## 7. 加入一个警告和一个错误

打开 `src/example.js`，把内容改成下面这样并保存：

```js
function add(left, right) {
  return left + right;
}

console.log(add(2, 3));
const unused = 1;
```

这里添加了两处问题：`console.log` 触发 `no-console` 警告；没有使用的 `unused` 触发 `no-unused-vars` 错误。

JavaScript 文件由 ESLint 直接读取，不需要 TypeScript 编译。现在直接运行 `scan`：

```bash
node lib/cli.js scan
```

预期输出类似：

```text
5:1 警告 no-console: Unexpected console statement.
6:7 错误 no-unused-vars: 'unused' is assigned a value but never used.
错误：1，警告：1
```

`node lib/cli.js scan` 现在会以退出码 `1` 结束，因为发现了错误。警告会显示，但单独的警告不会让此命令失败。

再试 `--quiet`：

```bash
node lib/cli.js scan --quiet
```

预期只显示错误：

```text
6:7 错误 no-unused-vars: 'unused' is assigned a value but never used.
错误：1，警告：0
```

`quiet` 过滤的是显示出来的警告；错误仍会显示，并继续让命令以 `1` 结束。

最后，删除 `const unused = 1;`，并把 `console.log(add(2, 3));` 改回 `add(2, 3);`，恢复最初的示例。保留函数调用，避免函数本身成为未使用的变量。再次运行后，应输出“未发现规范问题”，退出码为 `0`。

## 8. 这一阶段的代码分工

```text
src/cli.ts
    解析 scan 命令和 --quiet
    等待扫描结果，并设置进程退出码
          ↓
src/actions/scan.ts
    创建 ESLint 实例
    检查 src/example.js
    读取并显示错误和警告
```

这一阶段直接在代码中配置了两条 ESLint 规则。后续再读取项目自己的配置文件，扫描多个文件，并实现修复。

完成后检查：

- [ ] 能说明为什么运行时依赖要安装 `eslint`，还要安装 `@types/eslint`。
- [ ] 能说明 `useEslintrc: false` 与 `overrideConfig` 在本阶段的作用。
- [ ] 能说明 `await eslint.lintFiles(...)` 返回什么。
- [ ] 添加测试问题后，能看到对应的错误和警告。
- [ ] 能说明 `--quiet` 隐藏了什么，为什么错误仍显示。
- [ ] 能说明发现错误时 CLI 为什么返回非 `0` 退出码。

## 9. 常见问题

| 现象 | 优先检查什么 |
| --- | --- |
| 提示找不到 `eslint` 模块 | 是否在练习包中执行 `pnpm add eslint@8.57.1` |
| TypeScript 提示没有 ESLint 类型声明 | 是否安装了开发依赖 `@types/eslint@8.56.12` |
| `Cannot find module './actions/scan'` | 文件夹是否拼成 `src/actions`，入口导入路径是否一致 |
| 执行命令后仍显示旧日志 | 是否编辑了 `src` 下的源码并重新执行 `pnpm build` |
| 提示找不到 `src/example.js` | 终端是否在 `packages/my-encode-fe-lint` 目录，测试文件是否已创建 |
| `console` 被报告为未定义 | `overrideConfig.env` 是否同时包含 `node: true` |
| 修改 JS 后，运行结果没有变化 | JavaScript 文件不需要 TypeScript 编译，但必须确认运行的是当前目录下的 CLI；CLI 源码变动仍要 `pnpm build` |
| 安装依赖时提示锁文件缺少条目 | 回仓库根目录执行 `pnpm install --no-frozen-lockfile`，再重试安装 |

## 10. 下一阶段

继续阅读[第四阶段：扫描目录与自动修复](./encode-fe-lint-handbook-stage-4.md)，把固定的 `src/example.js` 扩展为目录和文件匹配，让 `fix` 真正保存自动修复的改动，并在报告中显示文件路径和汇总结果。
