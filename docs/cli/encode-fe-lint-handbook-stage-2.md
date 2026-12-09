---
title: 手写 encode-fe-lint：第二阶段，解析命令
categories:
  - 脚手架规范
tags:
  - 手写实践
  - TypeScript
  - Node.js
  - Commander
---

# 手写 encode-fe-lint：第二阶段，解析命令

第一阶段中，`scan`、`fix` 和 `--quiet` 都只是打印出来的字符串。这一阶段引入 Commander，让程序识别命令，调用对应的函数，并自动生成帮助信息。

继续使用 [第一阶段](./encode-fe-lint-handbook.md) 的 `packages/my-encode-fe-lint`。按步骤手写，每完成一步就编译、运行，确认结果后再继续。

这一阶段完成后，可以这样运行：

| 命令 | 结果 |
| --- | --- |
| `node lib/cli.js --help` | 查看工具的帮助信息 |
| `node lib/cli.js --version` | 查看工具的版本 |
| `node lib/cli.js scan` | 调用扫描函数，打印扫描模式 |
| `node lib/cli.js scan --quiet` | 把 `quiet: true` 传给扫描函数 |
| `node lib/cli.js fix` | 调用同一个函数，传入修复模式 |

**本阶段用日志确认命令是否正确分发。真正检查代码从第三阶段接入 ESLint 开始；`--quiet` 也先完成参数传递，后续再实现只报告错误。**

## 1. 确认第一阶段的文件可以运行

如果终端在仓库根目录，先进入练习项目：

```bash
cd packages/my-encode-fe-lint
```

如果已经在练习项目中，直接继续。**本篇后面的命令都在 `packages/my-encode-fe-lint` 中执行。**

核对环境和文件：

```bash
pwd
node -v
pnpm -v
ls package.json tsconfig.json src/cli.ts
```

`pwd` 的输出应以 `/packages/my-encode-fe-lint` 结尾，Node.js 使用 22，三个文件都应存在。无需重新执行 `pnpm init` 或 `tsc --init`。

继续前，核对第一阶段代码的两处细节：

- 第一行是 `#!/usr/bin/env node`，其中是 `usr`。
- 提取用户输入的参数用 `process.argv.slice(2)`。`slice(0)` 会保留整个数组，包括 Node.js 和脚本的路径。

保存后执行：

```bash
pnpm build
node lib/cli.js scan --quiet
```

如果沿用第一阶段的日志，预期输出是：

```text
我的 lint 工具启动了
收到的参数： [ 'scan', '--quiet' ]
```

如果你修改过第一条日志，文字可以不同。构建或运行报错时，先按第一阶段的常见问题排查，再继续。

## 2. 安装 Commander

执行：

```bash
pnpm add commander@6.2.1
```

Commander 是处理命令行输入的库，可以识别命令、解析选项、生成帮助信息。这里固定使用 `6.2.1`，与原包的 Commander 6 版本体系保持一致，方便对照源码。

这次没有加 `-D`，因为编译后的 CLI 运行时也需要 Commander，它应该记在 `dependencies` 中。TypeScript 只在编译时使用，记在 `devDependencies` 中。Commander 自带类型声明，无需再安装 `@types/commander`。

安装成功后，执行：

```bash
pnpm list commander --depth 0
```

这条检查命令建议在 `packages/my-encode-fe-lint` 目录中运行，可以这样拆开看：

| 部分 | 意思 |
| --- | --- |
| `pnpm list` | 查看当前项目已经安装的依赖；它只查看，不会安装或更新依赖 |
| `commander` | 只显示名为 Commander 的包 |
| `--depth 0` | 只看项目直接依赖，不展开这些依赖自己的依赖 |

输出中应包含 `commander 6.2.1`，表示当前练习包直接安装了预期版本。`package.json` 会增加这项依赖，仓库根目录的 `pnpm-lock.yaml` 也会更新，保留 pnpm 生成的改动。

## 3. 先让帮助信息运行起来

打开 `src/cli.ts`，把第一阶段的内容替换为下面的代码并保存：

```ts
#!/usr/bin/env node

import { program } from 'commander';

program
  .name('my-encode-fe-lint')
  .description('手写前端代码规范工具')
  .version('1.0.0');

program.parse(process.argv);
```

逐项理解：

| 代码 | 作用 |
| --- | --- |
| `import { program } from 'commander'` | 从 Commander 中取出用于配置 CLI 的对象 |
| `.name(...)` | 设置帮助信息中显示的工具名称 |
| `.description(...)` | 设置帮助信息中的工具说明 |
| `.version(...)` | 设置 `--version` 输出的版本号 |
| `.parse(process.argv)` | 读取终端输入，按前面配置的规则解析并执行 |

连续写 `.name(...).description(...).version(...)` 叫链式调用。这里每个方法都返回当前对象，所以可以继续调用下一个方法。

示例版本号与当前练习包的 `1.0.0` 对应。如果你的 `package.json` 版本不同，手动把 `.version(...)` 改成相同的版本即可；本阶段先直接填写字符串。

**`.name(...)` 设置的是程序显示的名字。终端能否直接找到 `my-encode-fe-lint`，仍取决于第一阶段讲过的安装或链接和 `PATH`。本阶段继续使用 `node lib/cli.js`。**

第一阶段自己读取参数时用了 `slice(2)`，是因为那时由我们自己从参数数组里剔除 Node.js 和脚本的路径。这里把完整的 `process.argv` 交给 Commander，它会处理前两项路径，所以写成 `program.parse(process.argv)`。

例如，运行 `node lib/cli.js scan --quiet` 时，`process.argv` 大致是：

```js
[
  '/某个路径/node',
  '/某个路径/lib/cli.js',
  'scan',
  '--quiet'
]
```

Commander 6 默认按 Node.js 参数格式解析，自动跳过前两项，从 `scan` 开始处理。不要把这里写成 `program.parse(process.argv.slice(2))`：这样数组只剩下 `scan` 和 `--quiet`，但 Commander 仍会按默认规则跳过前两项，命令和选项就都读不到。若手头只有用户参数，需要使用 Commander 提供的 `from: 'user'` 解析模式；本教程直接传完整的 `process.argv`。

保存后执行：

```bash
pnpm build
node lib/cli.js --help
node lib/cli.js --version
```

`--help` 应显示包含以下内容的帮助信息：

```text
Usage: my-encode-fe-lint [options]

手写前端代码规范工具

Options:
  -V, --version  output the version number
  -h, --help     display help for command
```

`--version` 应输出 `1.0.0`，或你自己填写的版本号。`--help` 由 Commander 自动提供。

## 4. 添加 scan 命令

保留刚才的工具名称、说明和版本配置，在 **`program.parse(process.argv)` 前面**插入：

```ts
program
  .command('scan')
  .description('扫描代码规范问题')
  .action(() => {
    console.log('执行扫描命令');
  });
```

`program.parse(process.argv)` 保留在文件最后，只写一次。先声明命令，再解析输入，Commander 才知道有哪些命令可用。

用一个具体输入理解顺序：你运行 `node lib/cli.js scan` 时，Commander 读到 `scan` 后，需要先查找是否注册了名为 `scan` 的命令，再决定调用哪个 `.action(...)`。如果在注册 `scan` 之前就开始解析，Commander 只能把 `scan` 当作尚未注册的命令处理；之后才写的 `.command('scan')` 来不及影响这次已经开始的解析。因此，要先注册命令和回调，最后调用一次 `program.parse(process.argv)`。

- `.command('scan')`：注册一个名叫 `scan` 的子命令。
- `.description(...)`：在帮助信息中说明这个子命令的用途。
- `.action(...)`：指定识别到这个命令后，要调用哪个函数。

`() => { ... }` 是传给 `.action` 的回调函数。注册时先保存这个函数，之后解析到 `scan` 时才执行函数体里的日志。

保存、编译并运行：

```bash
pnpm build
node lib/cli.js scan
```

预期输出：

```text
执行扫描命令
```

再执行 `node lib/cli.js --help`，应能在 `Commands` 中看到 `scan`。这时先运行不带 `--quiet` 的 `scan`，第 6 步再注册这个选项。

## 5. 添加 fix 命令

在 `scan` 的配置后面、`program.parse(process.argv)` 前面继续插入：

```ts
program
  .command('fix')
  .description('修复代码规范问题')
  .action(() => {
    console.log('执行修复命令');
  });
```

保存后执行：

```bash
pnpm build
node lib/cli.js scan
node lib/cli.js fix
```

两次运行分别输出：

```text
执行扫描命令
```

```text
执行修复命令
```

现在同一个入口可以根据输入的命令，执行不同的回调函数。

## 6. 给 scan 添加 --quiet 选项

命令决定“做什么”，选项决定“按什么方式做”。例如，`scan` 表示扫描，`--quiet` 表示只报告错误。

把刚才注册 `scan` 的整段代码替换为：

```ts
program
  .command('scan')
  .description('扫描代码规范问题')
  .option('-q, --quiet', '仅报告错误信息')
  .action((cmd) => {
    console.log('执行扫描命令');
    console.log('仅报告错误：', Boolean(cmd.quiet));
  });
```

`-q` 和 `--quiet` 是同一个选项的短写与完整写法。这个选项后面没有 `<值>`，属于开关：传了表示开启。

**本篇使用 Commander 6.2.1。** 在这里没有位置参数的 `.action((cmd) => ...)` 中，`cmd` 是当前子命令对象，`cmd.quiet` 可以读取解析后的选项值。变量名 `cmd` 是我们起的名字，可以理解成 command 的缩写。

没有传 `--quiet` 时，这个版本的 `cmd.quiet` 是 `undefined`；传了之后是 `true`。`Boolean(...)` 把它统一转换成 `false` 或 `true`，方便后面交给扫描函数。不同大版本的 Commander 有不同的选项读取方式，对照其他教程时先看版本。

保存后执行：

```bash
pnpm build
node lib/cli.js scan
node lib/cli.js scan --quiet
node lib/cli.js scan -q
```

第一次输出：

```text
执行扫描命令
仅报告错误： false
```

后两次都输出：

```text
执行扫描命令
仅报告错误： true
```

还可以查看 `scan` 自己的帮助信息：

```bash
node lib/cli.js scan --help
```

其中应包含 `-q, --quiet`。这个选项注册在 `scan` 上，本阶段按 `scan --quiet` 的顺序传入；`fix` 暂时没有注册它。

## 7. 把扫描函数拆到独立文件

接下来让两个命令调用同一个函数：`scan` 传入 `fix: false`，`fix` 传入 `fix: true`。原包也会把两种模式交给同一个扫描流程处理。

先在练习项目目录创建文件：

```bash
mkdir -p src/actions
touch src/actions/scan.ts
```

打开 `src/actions/scan.ts`，手写并保存：

```ts
export interface ScanOptions {
  fix: boolean;
  quiet: boolean;
}

export default function scan(options: ScanOptions) {
  console.log('执行模式：', options.fix ? '修复' : '扫描');
  console.log('仅报告错误：', options.quiet);
}
```

逐项理解：

- `interface ScanOptions`：描述传入对象应有哪些字段，这里要求 `fix`、`quiet` 都是布尔值。TypeScript 在编译时检查这个约定。
- `options: ScanOptions`：表示参数 `options` 要满足上面的类型要求。
- `export default`：把这个函数作为当前文件的默认导出，供入口文件导入。
- `options.fix ? '修复' : '扫描'`：三元表达式，`fix` 为 `true` 时得到“修复”，否则得到“扫描”。

然后把 **`src/cli.ts` 的全部内容**整理为下面的最终版本。可以对照前几步手写，注意删除已经被替换的回调日志，避免重复注册命令：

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
  .action((cmd) => {
    scan({
      fix: false,
      quiet: Boolean(cmd.quiet),
    });
  });

program
  .command('fix')
  .description('修复代码规范问题')
  .action(() => {
    scan({
      fix: true,
      quiet: false,
    });
  });

program.parse(process.argv);
```

`import scan from './actions/scan'` 导入刚才默认导出的函数。这里用相对路径，由 TypeScript 按现有配置编译为 CommonJS，运行时再加载编译生成的 `lib/actions/scan.js`。

两个文件各自负责的事情是：

| 文件 | 负责什么 |
| --- | --- |
| `src/cli.ts` | 识别命令、读取选项、调用功能函数 |
| `src/actions/scan.ts` | 接收参数，执行扫描或修复流程；本阶段先打印日志 |

这样后续接入 ESLint 时，可以主要修改扫描函数。

## 8. 验证整理后的完整流程

确认两个源码文件都已保存，再执行：

```bash
pnpm build
```

现有 `tsconfig.json` 的 `include` 包含整个 `src`，会把新文件一起编译，无需额外修改配置。编译后主要文件应为：

```text
my-encode-fe-lint/
├── lib/
│   ├── actions/
│   │   └── scan.js
│   └── cli.js
├── src/
│   ├── actions/
│   │   └── scan.ts
│   └── cli.ts
├── package.json
└── tsconfig.json
```

依次运行以下命令，对照结果：

| 命令 | 预期结果 |
| --- | --- |
| `node lib/cli.js --help` | 帮助信息包含 `scan`、`fix` |
| `node lib/cli.js --version` | 输出 `1.0.0`，或你填写的版本号 |
| `node lib/cli.js scan --help` | 帮助信息包含 `-q, --quiet` |
| `node lib/cli.js scan` | 执行模式为“扫描”，仅报告错误为 `false` |
| `node lib/cli.js scan --quiet` | 执行模式为“扫描”，仅报告错误为 `true` |
| `node lib/cli.js scan -q` | 与 `scan --quiet` 相同 |
| `node lib/cli.js fix` | 执行模式为“修复”，仅报告错误为 `false` |

例如，运行 `node lib/cli.js scan --quiet`，最终预期输出：

```text
执行模式： 扫描
仅报告错误： true
```

再故意输入一个没有注册的命令：

```bash
node lib/cli.js scna
```

应提示包含 `unknown command` 的错误，并以非 `0` 退出码结束。这表示 Commander 在校验输入。

也可以试一下 `node lib/cli.js scan --unknown`，应提示包含 `unknown option` 的错误。这两次是故意验证错误输入，无需修改代码消除提示。

## 9. 亲手改一次，再检查理解

把扫描函数中“扫描”改成“检查”，保存后重新执行：

```bash
pnpm build
node lib/cli.js scan
node lib/cli.js fix
```

`scan` 应显示新的文字，`fix` 仍显示“修复”。再把文字改回来并重新编译。这个小练习帮助你确认：命令负责传入参数，函数根据参数选择行为。

完成这一阶段后，试着自己说明：

- [ ] Commander 如何把 `scan` 对应到 `.action(...)` 的函数。
- [ ] 为什么声明命令的代码要放在 `program.parse(process.argv)` 之前。
- [ ] 为什么给 Commander 传入完整的 `process.argv`。
- [ ] `scan --quiet` 中哪个是命令，哪个是选项。
- [ ] 为什么把 `cmd.quiet` 转换成布尔值再传入函数。
- [ ] 为什么两个命令可以调用同一个 `scan` 函数。
- [ ] 修改源码后，为什么还要重新执行 `pnpm build`。

### 上面两个问题的答案

**为什么声明命令的代码要放在 `program.parse(process.argv)` 之前？**

`.command('scan')` 是把命令登记到 Commander 中，`.action(...)` 是登记收到这条命令后要运行的函数。`program.parse(process.argv)` 开始读取并处理用户输入，所以必须先完成命令和回调的登记，解析时 Commander 才能找到对应的命令。若先解析再登记，运行 `scan` 时这次解析还不知道 `scan`，后面的登记也不会重新处理刚才的输入。

**为什么给 Commander 传入完整的 `process.argv`？**

用 `node lib/cli.js scan --quiet` 运行时，Node.js 提供的数组前两项是 Node.js 程序路径和脚本路径；用户真正输入的 `scan`、`--quiet` 从第三项开始。Commander 6 的默认解析模式知道这是 Node.js 参数数组，会自动跳过前两项。因此传完整数组：

```ts
program.parse(process.argv);
```

如果只传 `process.argv.slice(2)`，这两个用户参数会被当成数组的前两项，而 Commander 默认仍会跳过前两项，于是解析不到 `scan` 和 `--quiet`。Commander 6 也支持对纯用户参数使用 `program.parse(userArgs, { from: 'user' })`；本教程使用完整数组和默认模式。

## 10. 常见问题

| 现象 | 优先检查什么 |
| --- | --- |
| 提示找不到 `commander` 模块 | 是否在练习包中成功执行 `pnpm add commander@6.2.1` |
| 帮助信息里没有 `scan` 或 `fix` | 是否保存、重新编译，命令注册是否放在 `parse` 前面 |
| 一运行就出现第一阶段的启动日志 | 是否替换了旧入口，运行的是否为重新编译后的 `lib/cli.js` |
| `scan --quiet` 提示 unknown option | 是否完成第 6 步，在 `scan` 上注册了这个选项并重新编译 |
| `fix --quiet` 提示 unknown option | 本篇只在 `scan` 上注册了 `--quiet`，`fix` 不接受该选项 |
| 回调中读取选项的方式与其他教程不同 | 核对 `pnpm list commander --depth 0`；本篇按 Commander 6.2.1 编写 |
| 找不到 `./actions/scan` | 核对文件位置为 `src/actions/scan.ts`，以及入口中的导入路径和大小写 |
| 提示传入对象缺少 `fix` 或 `quiet` | 按 `ScanOptions` 的约定，把两个布尔字段都传入 |
| `--quiet` 已变成 `true`，却没有检查文件 | 本阶段只验证参数传递，第三阶段再接入 ESLint |

## 11. 下一阶段从哪里继续

第三阶段在 `src/actions/scan.ts` 中接入 ESLint，先检查一个明确指定的 JavaScript 文件，再读取真实的错误数量和检查结果。继续阅读[第三阶段：用 ESLint 检查一个文件](./encode-fe-lint-handbook-stage-3.md)。

## 12. 本篇示例的验证范围

本篇代码已从文档中提取到临时项目，使用 Node.js 22.22.2、pnpm 10.33.4、TypeScript 5.9.3 和 Commander 6.2.1 逐步编译、运行验证。

验证包含第 3 至第 7 步的中间版本，以及帮助信息、版本号、`scan`、`fix`、`--quiet`、`-q`、错误命令、错误选项和修改源码后重新编译。共完成 7 次构建、23 次命令运行检查，输出与本篇示例一致。
