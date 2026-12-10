---
title: 手写 encode-fe-lint：第四阶段，扫描目录与自动修复
categories:
  - 脚手架规范
tags:
  - 手写实践
  - TypeScript
  - Node.js
  - ESLint
---

# 手写 encode-fe-lint：第四阶段，扫描目录与自动修复

[第三阶段](./encode-fe-lint-handbook-stage-3.md)让 `scan` 检查固定的 `src/example.js`。这一阶段让它接收目录、文件路径和匹配模式，并让 `fix` 真正修改文件。

继续在 `packages/my-encode-fe-lint` 中手写。**除进入目录的命令外，本文后面的命令都在这个练习目录执行，文件路径也相对于这个目录。** 不需要重新初始化项目。

完成后，你会得到这些能力：

| 命令 | 行为 |
| --- | --- |
| `node lib/cli.js scan` | 默认检查 `src` 目录下的 JS 文件，包括子目录 |
| `node lib/cli.js scan src/example.js` | 只检查指定文件 |
| `node lib/cli.js scan "src/**/*.js"` | 检查匹配模式命中的 JS 文件 |
| `node lib/cli.js fix` | 检查 `src`，将能够自动修复的改动写回文件 |
| `node lib/cli.js fix --quiet` | 执行修复，报告时隐藏警告 |

先按第 1 至第 5 节准备文件并理解代码，再从第 6 节开始编译运行。我们仍然只检查普通 JavaScript；读取项目配置、检查 TypeScript、接入其他工具留到后续阶段。

## 1. 确认第三阶段的基础

如果终端在仓库根目录，进入练习项目：

```bash
cd packages/my-encode-fe-lint
```

先核对两个容易写错的名字：

- 功能目录是 `src/actions`。如果你的目录仍叫 `src/acitons`，请在编辑器中重命名，并把 `src/cli.ts` 的导入路径改为 `./actions/scan`。
- `src/cli.ts` 第一行应为 `#!/usr/bin/env node`，其中是 `usr`，不是 `user`。

然后检查环境、文件和第三阶段安装的依赖：

```bash
pwd
node -v
pnpm -v
ls package.json tsconfig.json src/cli.ts src/actions/scan.ts src/example.js
pnpm list commander eslint @types/eslint --depth 0
```

`pwd` 应以 `/packages/my-encode-fe-lint` 结尾；Node.js 使用 22。依赖应包含 `commander 6.2.1`、`eslint 8.57.1`、`@types/eslint 8.56.12`。缺少依赖时先回到第三阶段补齐。

**本阶段不新增依赖，也不修改 `package.json` 和 `tsconfig.json`。** ESLint 已经能接收目录和匹配模式，也提供自动修复 API；这次直接使用它们。

本阶段需要手写或修改的文件：

```text
my-encode-fe-lint/
├── package.json                已有，保持现有配置
├── tsconfig.json               已有，保持现有配置
└── src/
    ├── cli.ts                 修改：接收路径参数，让 fix 执行修复
    ├── actions/
    │   └── scan.ts            修改：检查多个文件、修复和汇总结果
    ├── example.js             修改：保留警告和不可自动修复的错误
    └── examples/
        └── double.js          新建：演示子目录和可自动修复的错误
```

`lib` 仍由 `pnpm build` 生成，不要在那里手写代码。

## 2. 准备两种不同的问题

第三阶段的 `no-unused-vars` 和 `no-console` 不会在本例中直接自动修复问题。为了观察修复前后的变化，这次增加 ESLint 8 的 `semi` 规则，要求语句末尾有分号。

先打开已有的 `src/example.js`，整理为下面的内容并保存：

```js
function add(left, right) {
  return left + right;
}

console.log(add(2, 3));
const unused = 1;
```

这个文件会产生一个 `no-console` 警告和一个 `no-unused-vars` 错误。后面执行 `fix` 时，这两条消息仍会保留。

再用命令创建子目录和文件：

```bash
mkdir -p src/examples
touch src/examples/double.js
```

打开 `src/examples/double.js`，写入并保存：

```js
function double(value) {
  return value * 2
}

double(3)
```

这里故意少写了两个分号。待会儿启用 `semi` 后，`scan` 会报告两个错误，`fix` 可以把分号补上。

这两个文件是 ESLint 要读取的输入文件。修改它们只需要保存，不需要 TypeScript 编译。接下来还要修改两份 TypeScript 源码，等它们都写好以后再统一构建。

## 3. 改造扫描函数

打开 `src/actions/scan.ts`，替换为下面的内容并保存。这里先写完整个函数；第 4 节会同步修改它的调用方，**两个文件都保存后再执行 `pnpm build`**。

```ts
import { relative } from 'node:path';
import { ESLint } from 'eslint';

export interface ScanOptions {
  patterns: string[];
  fix: boolean;
  quiet: boolean;
}

export default async function scan(options: ScanOptions): Promise<number> {
  const eslint = new ESLint({
    useEslintrc: false,
    extensions: ['.js'],
    fix: options.fix,
    overrideConfig: {
      env: {
        es2021: true,
        node: true,
      },
      parserOptions: {
        ecmaVersion: 2021,
      },
      ignorePatterns: ['lib/**'],
      rules: {
        'no-unused-vars': 'error',
        'no-console': 'warn',
        semi: ['error', 'always'],
      },
    },
  });

  const results = await eslint.lintFiles(options.patterns);

  if (options.fix) {
    await ESLint.outputFixes(results);
  }

  let errorCount = 0;
  let warningCount = 0;
  let fixableErrorCount = 0;
  let fixableWarningCount = 0;
  let shownMessageCount = 0;

  for (const result of results) {
    errorCount += result.errorCount;
    fixableErrorCount += result.fixableErrorCount;

    if (!options.quiet) {
      warningCount += result.warningCount;
      fixableWarningCount += result.fixableWarningCount;
    }

    const messages = result.messages.filter(
      (message) => !options.quiet || message.severity === 2,
    );

    if (messages.length === 0) {
      continue;
    }

    console.log(relative(process.cwd(), result.filePath));

    for (const message of messages) {
      const level = message.severity === 2 ? '错误' : '警告';
      const rule = message.ruleId || '解析错误';
      console.log(
        `  ${message.line ?? 0}:${message.column ?? 0} ${level} ${rule}: ${message.message}`,
      );
      shownMessageCount += 1;
    }
  }

  if (shownMessageCount === 0) {
    console.log(options.quiet ? '未发现错误' : '未发现规范问题');
  }

  console.log(
    `检查文件：${results.length}，错误：${errorCount}，警告：${warningCount}`,
  );
  console.log(
    `剩余可自动修复：错误 ${fixableErrorCount}，警告 ${fixableWarningCount}`,
  );

  return errorCount;
}
```

对照第三阶段，这里主要多了三部分：

| 新代码 | 作用 |
| --- | --- |
| `patterns: string[]` | 接收一个字符串数组，里面可以是文件、目录或匹配模式 |
| `extensions: ['.js']` | 传入目录时，检查其中的 `.js` 文件，包括子目录 |
| `fix: options.fix` | 决定这次检查是否尝试自动修复 |
| `ignorePatterns: ['lib/**']` | 排除当前项目的编译产物，避免扫描 `.` 时把 `lib` 也检查一遍 |
| `semi: ['error', 'always']` | 缺少分号时报告错误，并允许 ESLint 自动补上 |
| `ESLint.outputFixes(results)` | 把结果中的修复内容写回对应的文件 |
| `relative(process.cwd(), result.filePath)` | 把结果中的绝对路径转换成相对于当前工作目录的路径 |
| `result.fixableErrorCount`、`fixableWarningCount` | 表示这份结果中还有多少错误、警告能够自动修复 |

`semi` 配置使用数组：第一项 `'error'` 是严重程度，第二项 `'always'` 是这条规则的具体选项，表示要求分号。不同规则支持的选项不同，不能给所有规则都套用 `'always'`。

`relative` 来自 Node.js 自带的 `node:path` 模块，不需要额外安装 npm 包。例如它会把 `/某个目录/my-encode-fe-lint/src/example.js` 转换成 `src/example.js`，让多文件报告更容易定位。

这里继续用小写的 `boolean` 表示 TypeScript 布尔类型；`Boolean(...)` 只在需要把值转换成布尔值时使用。

## 4. 让命令接收路径，并接通 fix

打开 `src/cli.ts`，替换为下面的内容并保存：

```ts
#!/usr/bin/env node

import { program } from 'commander';
import scan from './actions/scan';

program
  .name('my-encode-fe-lint')
  .description('手写前端代码规范工具')
  .version('1.0.0');

program
  .command('scan [patterns...]')
  .description('扫描代码规范问题，默认检查 src')
  .option('-q, --quiet', '仅报告错误信息')
  .action(async (patterns: string[], cmd) => {
    const errorCount = await scan({
      patterns: patterns.length > 0 ? patterns : ['src'],
      fix: false,
      quiet: Boolean(cmd.quiet),
    });

    if (errorCount > 0) {
      process.exitCode = 1;
    }
  });

program
  .command('fix [patterns...]')
  .description('自动修复代码规范问题，默认检查 src')
  .option('-q, --quiet', '仅报告错误信息')
  .action(async (patterns: string[], cmd) => {
    const errorCount = await scan({
      patterns: patterns.length > 0 ? patterns : ['src'],
      fix: true,
      quiet: Boolean(cmd.quiet),
    });

    if (errorCount > 0) {
      process.exitCode = 1;
    }
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
```

### 为什么回调现在有两个参数？

第三阶段没有声明位置参数，所以 Commander 6.2.1 的回调直接收到命令对象 `cmd`。现在 `.command('scan [patterns...]')` 增加了位置参数，回调先收到路径数组，再收到命令对象：

```ts
.action(async (patterns: string[], cmd) => {
  // patterns 接收路径，cmd.quiet 接收 --quiet 选项
})
```

`[patterns...]` 是写给 Commander 的声明：

- `patterns` 是参数名称，不是要求用户输入的固定单词。
- 方括号 `[]` 表示可以不传；不传时，这个版本的 Commander 会给我们空数组 `[]`。
- `...` 表示可以传多个值；回调收到的是字符串数组。

例如这些命令会传入不同的数组：

| 用户输入 | 回调收到的 `patterns` |
| --- | --- |
| `scan` | `[]` |
| `scan src/example.js` | `['src/example.js']` |
| `scan src/example.js src/examples/double.js` | `['src/example.js', 'src/examples/double.js']` |
| `scan "src/**/*.js"` | `['src/**/*.js']` |

`patterns.length > 0 ? patterns : ['src']` 表示：传了路径就使用用户传入的数组，没有传就使用默认数组 `['src']`。默认检查 `src` 是我们在代码中决定的行为。

`scan` 和 `fix` 共用同一个扫描函数，两者传入的 `fix` 值不同。它们都可能执行异步检查和文件写入，所以继续使用 `async`、`await` 和 `program.parseAsync(process.argv)`。

### 匹配模式为什么要加引号？

`src/**/*.js` 是文件匹配模式，也叫 glob：`**/` 可以匹配零层或多层子目录，`*.js` 匹配名称以 `.js` 结尾的文件。

在命令中写 `"src/**/*.js"`，终端会把整个字符串原样交给 CLI，再由 ESLint 解释它。双引号本身不会进入参数内容。如果不加引号，终端可能先展开它；zsh 在没有匹配文件时还可能直接提示 `no matches found`，导致 CLI 根本没有运行。

本阶段传目录时只找 `.js` 文件。即使我们的工具源码是 TypeScript，也不代表它现在已经支持检查 `.ts`；请先用本文的 JS 示例验证。ESLint 默认忽略 `node_modules`，这里还额外排除了编译目录 `lib`。

## 5. 先理解自动修复和报告的关系

自动修复需要两步配合：

```ts
const eslint = new ESLint({ fix: true });
const results = await eslint.lintFiles(['src']);
await ESLint.outputFixes(results);
```

这三行用于说明 API 的调用关系，**不需要再复制到项目中**；第 3 节已经把它们接进了完整配置和 `options.fix` 判断。

设置 `fix: true` 后，`lintFiles` 会尝试修复，并把修改后的内容放进相应结果的 `output` 字段。此时文件还没有写回磁盘；`ESLint.outputFixes(results)` 才负责保存这些改动。它是 `ESLint` 类提供的方法，所以这里写大写的 `ESLint`，不是实例名 `eslint`。

`results` 中的消息和计数反映本次自动修复后仍然存在的问题。因此 `fix` 会先写回修复内容，再打印剩余问题，并根据剩余错误数量设置退出码。

| 执行情况 | 是否写入修复 | 本文 CLI 的退出码 |
| --- | --- | --- |
| `scan` 发现错误 | 不写入 | `1` |
| `fix` 修好了所有错误 | 写入可修复的改动 | `0` |
| `fix` 后仍有错误 | 写入可修复的改动 | `1` |
| 只剩警告 | `fix` 模式仍会保存可修复的改动 | `0` |
| 路径不存在、读取或写入失败 | 抛出异常，进入入口的 `.catch(...)` | `1` |

`no-unused-vars` 不能在本例中直接自动修复，所以“修复后仍有错误”是预期结果。`fix` 只应用规则提供的自动修复，不能保证所有问题都消失。

报告中的“剩余可自动修复”也来自本次结果：`scan` 时它会告诉你哪些问题可以交给 `fix`；`fix` 后已经修好的问题不会再计入其中。剩余可修复数为 `0`，仍可能存在需要手动处理的错误。

### quiet 只影响报告

第三阶段在循环里用 `continue` 跳过警告。这次先用 `filter` 得到要显示的消息数组：

```ts
const messages = result.messages.filter(
  (message) => !options.quiet || message.severity === 2,
);
```

`filter` 保留回调返回 `true` 的元素。这里的 `!` 表示取反，`||` 表示“或者”：没有开启 `quiet` 时保留所有消息；开启后只保留 `severity === 2` 的错误。

ESLint 仍然检查所有启用的规则，修复也发生在过滤消息之前。因此 `fix --quiet` 仍会修复规则允许自动修复的警告；它只是不显示警告。本文同时把报告中的警告计数显示为 `0`，与第三阶段保持一致。

## 6. 保存、编译并检查帮助

确认两份 TS 源码和两个 JS 示例都已保存，然后执行：

```bash
pnpm build
```

构建成功后，查看两个子命令的帮助：

```bash
node lib/cli.js scan --help
node lib/cli.js fix --help
```

用法中应分别出现 `scan [options] [patterns...]` 和 `fix [options] [patterns...]`，两个命令都应包含 `-q, --quiet`。

如果帮助中看不到路径参数，先确认编辑的是 `src/cli.ts`，并且已经重新构建。修改 TypeScript 后必须构建；后面只改两个 JS 示例时，保存即可。

## 7. 验证目录扫描和文件匹配

先不修复，直接检查默认的 `src` 目录：

```bash
node lib/cli.js scan
```

按第 2 节原样输入的文件，预期输出类似：

```text
src/example.js
  5:1 警告 no-console: Unexpected console statement.
  6:7 错误 no-unused-vars: 'unused' is assigned a value but never used.
src/examples/double.js
  2:19 错误 semi: Missing semicolon.
  5:10 错误 semi: Missing semicolon.
检查文件：2，错误：3，警告：1
剩余可自动修复：错误 2，警告 0
```

报告现在会先打印文件路径，再打印这个文件的问题。没有可显示问题的文件不单独打印路径，但仍计入“检查文件”。

紧接着检查退出码：

```bash
echo $?
```

应输出 `1`。`$?` 表示上一条命令的退出码，必须在要检查的命令之后立即执行；中间运行其他命令会覆盖它。

此时打开 `src/examples/double.js`，它仍然缺少分号，因为 `scan` 传入的是 `fix: false`。

再检查 quiet 模式：

```bash
node lib/cli.js scan --quiet
```

应隐藏 `no-console` 警告，保留三个错误，汇总显示“错误：3，警告：0”。退出码仍为 `1`。

接着分别尝试文件、子目录和匹配模式：

```bash
node lib/cli.js scan src/example.js
node lib/cli.js scan src/examples
node lib/cli.js scan "src/**/*.js"
node lib/cli.js scan src/example.js src/examples/double.js
```

每条命令单独执行。预期分别是：

| 参数 | 检查文件数 | 错误数 | 警告数 |
| --- | --- | --- | --- |
| `src/example.js` | 1 | 1 | 1 |
| `src/examples` | 1 | 2 | 0 |
| `"src/**/*.js"` | 2 | 3 | 1 |
| 两个明确的文件路径 | 2 | 3 | 1 |

这些命令都会发现错误，因此退出码都是 `1`。到这里，所有示例文件的内容仍应保持第 2 节的样子。

## 8. 验证 fix 确实修改了文件

现在执行：

```bash
node lib/cli.js fix
```

预期只报告无法自动修复的部分：

```text
src/example.js
  5:1 警告 no-console: Unexpected console statement.
  6:7 错误 no-unused-vars: 'unused' is assigned a value but never used.
检查文件：2，错误：1，警告：1
剩余可自动修复：错误 0，警告 0
```

紧接着执行 `echo $?`，应为 `1`，因为未使用的变量还没有处理。这个退出码不代表刚才的分号修复没有生效。

打开磁盘上的 `src/examples/double.js`，应已经变成：

```js
function double(value) {
  return value * 2;
}

double(3);
```

如果编辑器提示文件被外部修改，重新加载磁盘内容。不要再把编辑器中未保存的旧内容覆盖回去。`src/example.js` 中的 `console.log` 和 `unused` 仍会保留，需要你自己处理。

再次执行扫描，不需要重新构建：

```bash
node lib/cli.js scan
```

仍应只有一个错误和一个警告，说明刚才的分号修改已经保存。再执行：

```bash
node lib/cli.js fix --quiet
```

应只显示 `no-unused-vars` 错误，汇总为“错误：1，警告：0”，退出码为 `1`。

如果想单独试验修复某个文件，可以先手动删掉 `double.js` 中刚补上的两个分号，保存后执行：

```bash
node lib/cli.js fix src/examples/double.js
```

这次应只检查一个文件，补回两个分号，显示“未发现规范问题”，退出码为 `0`。运行完后保持两个分号都已补齐，再继续下一节。

## 9. 验证只有警告和完全通过的情况

先在 `src/example.js` 中只删除 `const unused = 1;` 这一行，保留 `console.log(add(2, 3));` 并保存，然后执行：

```bash
node lib/cli.js scan
```

应只剩一个警告，没有错误；紧接着执行 `echo $?`，应为 `0`。

此时执行：

```bash
node lib/cli.js scan --quiet
```

应输出：

```text
未发现错误
检查文件：2，错误：0，警告：0
剩余可自动修复：错误 0，警告 0
```

这里的“警告：0”表示报告中隐藏了警告，不表示 `no-console` 已经被关闭。

最后，把 `src/example.js` 恢复成干净的示例并保存：

```js
function add(left, right) {
  return left + right;
}

add(2, 3);
```

注意要保留最后的 `add(2, 3);` 调用；如果只留下函数定义，函数本身就会触发 `no-unused-vars`。

再次运行：

```bash
node lib/cli.js scan
```

预期输出：

```text
未发现规范问题
检查文件：2，错误：0，警告：0
剩余可自动修复：错误 0，警告 0
```

退出码应为 `0`。

## 10. 常见问题

| 现象 | 优先检查什么 |
| --- | --- |
| `Cannot find module './actions/scan'` | 目录是否仍拼成 `acitons`；重命名后是否同步改了导入路径 |
| TS 提示缺少 `patterns` 或 `fix` 属性 | 是否同时更新了 `ScanOptions` 和 CLI 中两处 `scan({...})` 调用 |
| `fix` 仍显示“自动修复将在后续阶段实现” | 是否替换了旧的 `fix` 回调，并保存、重新构建 |
| 没有报告缺少分号 | 是否配置了 `semi: ['error', 'always']`，并重新构建 |
| 修复后的报告没有分号错误，磁盘文件却没变 | 是否在 `fix` 分支执行并等待了 `ESLint.outputFixes(results)` |
| `fix` 后仍有 `no-unused-vars`、`no-console` | 这两个示例问题需要手动处理；自动修复只处理规则提供的修复 |
| `fix` 后退出码还是 `1` | 看报告中是否仍有错误，错误数量不是“这次修复了多少处” |
| zsh 提示 `no matches found` | 匹配模式是否写在引号中，例如 `"src/**/*.js"` |
| 提示 `No files matching ... were found` | 路径相对于终端当前目录；检查 `pwd`、拼写和文件是否存在 |
| 把 `.ts` 路径传进去后出现解析错误 | 本阶段还没有配置 TypeScript 解析器，先检查 `.js` 文件 |
| 检查文件数大于 2 | `src` 下是否还有其他 JS 文件；总数包括没有问题的文件 |

没有匹配文件时，本阶段保留 ESLint 的报错行为，入口 `.catch(...)` 会打印错误并设置退出码 `1`。例如 `node lib/cli.js scan src/not-exist.js` 应失败，避免路径输错却误以为检查通过。

## 11. 完成后自己说明一遍

```text
终端输入 scan 或 fix，以及路径和 --quiet
    ↓
src/cli.ts 解析参数；没有路径时默认使用 src
    ↓
src/actions/scan.ts 调用 ESLint 检查多个 JS 文件
    ↓
fix 模式：尝试修复，再将修复结果写回文件
    ↓
按文件显示剩余消息，汇总问题数量
    ↓
src/cli.ts 根据剩余错误数量设置退出码
```

- [ ] 能说明 `[patterns...]` 的方括号和省略号分别是什么意思。
- [ ] 能用目录、文件路径、带引号的匹配模式检查文件。
- [ ] 能说明 `fix: true` 与 `ESLint.outputFixes` 各自负责什么。
- [ ] 能从磁盘文件确认分号确实被补上。
- [ ] 能说明为什么 `fix` 后仍可能返回退出码 `1`。
- [ ] 能说明为什么 quiet 隐藏警告，但不阻止修复。
- [ ] 能区分“错误数”和“可自动修复的错误数”。

写完后，可以对照原包的 [doEslint.ts](../../packages/encode-fe-lint/src/lints/eslint/doEslint.ts)：它同样先调用 `lintFiles`，在修复模式下执行 `ESLint.outputFixes`，然后整理结果。原包还拆分了文件查找、配置加载和结果格式化，后续再逐步拆开。

## 12. 本阶段的验证范围

本篇的两份 TS 源码和 JS 示例已从文档中提取到临时项目，复用第三阶段已安装的依赖，执行 `pnpm build` 并通过 21 项命令验证。验证环境为 Node.js 22.22.2、pnpm 10.33.4、TypeScript 5.9.3、Commander 6.2.1 和 ESLint 8.57.1。

验证包括目录、文件、匹配模式和多个路径，确认 `scan` 不改文件、`fix` 保存改动、quiet 过滤报告，以及错误、仅有警告、全部通过和路径不存在时的退出码。本文列出的四段完整报告与实际输出一致。

## 13. 下一阶段

继续阅读[第五阶段：配置与多工具检查](./encode-fe-lint-handbook-stage-5.md)，把写在函数中的配置移出来，学习如何读取项目配置、让用户配置覆盖默认值，再接入其他检查工具和统一的结果格式。
