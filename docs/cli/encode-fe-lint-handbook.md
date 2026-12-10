---
title: 手写 encode-fe-lint：学习路线与第一阶段
categories:
  - 脚手架规范
tags:
  - 手写实践
  - TypeScript
  - Node.js
---

# 手写 encode-fe-lint：学习路线与第一阶段

这份文档适合会基本 JavaScript，但对 Node.js 工具开发、命令行程序、TypeScript 编译和各种 Lint 工具还不熟悉的同学。

练习方式是：**每次手写一个小功能，理解它为什么存在，运行验证，再增加下一层功能。**

第一阶段的目标是让自己写的程序运行起来，并接收终端参数。完成后，再逐步接入命令解析、代码检查、配置生成和 Git 提交检查。

## 一、先理解这个包在做什么

`encode-fe-lint` 的主要工作，是把 ESLint 等工具组织起来，提供统一的命令和配置。其中的代码检查能力主要来自这些工具。

| 工具 | 主要负责什么 |
| --- | --- |
| ESLint | 检查 JavaScript、TypeScript 等代码，具体支持取决于配置和插件 |
| Stylelint | 检查 CSS 等样式代码 |
| Markdownlint | 检查 Markdown 文档 |
| Prettier | 格式化代码 |
| Commitlint | 检查 Git 提交信息的格式 |
| Husky | 配置 Git 钩子，在提交等时机运行检查命令 |

例如，原包的扫描命令是：

```bash
encode-fe-lint scan
```

主要经过以下流程：

```text
接收 scan 命令
    ↓
读取项目配置，确定要检查哪些文件
    ↓
调用 ESLint、Stylelint、Markdownlint
    ↓
整理检查结果
    ↓
输出报告，设置命令退出码
```

退出码是程序结束时返回给终端的数字。通常 `0` 表示成功，非 `0` 表示失败，Git 钩子和 CI 可以据此判断检查是否通过。

原包在修复模式下还会按配置调用 Prettier。学习时，我们先接通一条最小的检查流程，再增加其他工具。

## 二、按什么顺序手写

按功能之间的依赖顺序复刻。原包的 `init` 涉及交互、模板、安装依赖和 Git 钩子，适合放在后面。

| 阶段 | 亲手完成的功能 | 这一阶段理解什么 |
| --- | --- | --- |
| 1 | 让一个最小程序运行起来 | Node.js、TypeScript 编译、命令参数 |
| 2 | 支持 `scan`、`fix` 和帮助信息 | Commander 如何解析命令 |
| 3 | 用 ESLint 检查一个 JS 文件 | 如何在代码中调用检查工具 |
| 4 | 扫描目录、自动修复、输出结果 | 文件匹配、异步操作、退出码 |
| 5 | 读取项目配置，接入其他检查工具 | 默认配置、配置覆盖、统一结果格式 |
| 6 | 实现 `init` | Inquirer 提问、EJS 模板、文件写入 |
| 7 | 接入 Git 提交检查，整理 npm 包 | Husky、子进程、`bin` 和 `main` |

每一阶段都应该有一个能够独立运行的结果。遇到陌生概念时，先理解当前用到的部分。

本篇展开第一阶段。后续教程依次为 [第二阶段：解析命令](./encode-fe-lint-handbook-stage-2.md)、[第三阶段：用 ESLint 检查一个文件](./encode-fe-lint-handbook-stage-3.md)、[第四阶段：扫描目录与自动修复](./encode-fe-lint-handbook-stage-4.md)、[第五阶段：配置与多工具检查](./encode-fe-lint-handbook-stage-5.md)、[第六阶段：初始化项目](./encode-fe-lint-handbook-stage-6.md)和[第七阶段：Git 提交检查和本地打包](./encode-fe-lint-handbook-stage-7.md)。

## 三、需要时去哪里对照源码

以下链接都指向当前仓库中的源码，可以在完成对应功能后对照阅读。

| 想理解什么 | 对照源码 |
| --- | --- |
| npm 包如何声明入口和命令 | [package.json](../../packages/encode-fe-lint/package.json) |
| TypeScript 如何编译 | [tsconfig.json](../../packages/encode-fe-lint/tsconfig.json) |
| 终端命令如何调用不同功能 | [src/cli.ts](../../packages/encode-fe-lint/src/cli.ts) |
| 扫描流程如何组织 | [src/actions/scan.ts](../../packages/encode-fe-lint/src/actions/scan.ts) |
| 如何调用 ESLint | [src/lints/eslint/doEslint.ts](../../packages/encode-fe-lint/src/lints/eslint/doEslint.ts) |
| 初始化过程如何组织 | [src/actions/init.ts](../../packages/encode-fe-lint/src/actions/init.ts) |
| 如何生成配置文件 | [src/utils/generate-template.ts](../../packages/encode-fe-lint/src/utils/generate-template.ts) |
| 如何配置 Git 钩子 | [src/utils/configure-hooks.ts](../../packages/encode-fe-lint/src/utils/configure-hooks.ts) |
| 如何提供给其他 JavaScript 程序调用 | [src/index.ts](../../packages/encode-fe-lint/src/index.ts) |

原包采用 TypeScript 和 CommonJS，并使用 ESLint 8 等版本的工具。练习也沿用 TypeScript 和 CommonJS；后续接入 ESLint 时按原包的版本体系学习，方便对照其 API 和配置格式。

## 四、第一阶段：让自己的程序运行起来

### 1. 确认开发环境

本练习以 Node.js 22 和 pnpm 为例，目录和文件操作命令按 macOS/Linux 终端编写。先在终端确认它们可以运行：

```bash
node -v
pnpm -v
```

Node.js 负责运行 JavaScript，pnpm 负责安装依赖和执行 `package.json` 中的脚本。

下面的步骤按顺序执行。命令执行失败时，先根据报错解决当前问题，成功后再继续下一步。

**第 2 至第 6 步完成后，再到第 7 步执行 `pnpm build`。** 前面介绍 `build` 字段时，是解释它的作用；当前还需要安装依赖、生成配置、编写源码。

这些命令各自负责不同的事情：

| 操作 | 结果 | 是否生成 `tsconfig.json` |
| --- | --- | --- |
| `pnpm init` | 初始化 `package.json` | 否 |
| `pnpm add -D typescript@5 @types/node@22` | 安装编译依赖 | 否 |
| `pnpm exec tsc --init` | 生成 TypeScript 编译配置 | 是 |
| 手写并保存 `src/cli.ts` | 准备入口源码 | 否 |
| `pnpm build` | 按配置编译源码，生成 `lib/cli.js` | 否 |

**安装 TypeScript 不会自动生成 `tsconfig.json`，构建命令也不会替你创建它。** 生成并保存编译配置是一个必须完成的步骤。

### 2. 用命令初始化练习项目

练习项目统一命名为 `my-encode-fe-lint`，放在当前仓库的 `packages/my-encode-fe-lint` 中。它会作为子包加入仓库已有的 pnpm workspace。

你已经创建了这个项目，从 `fe-spec-project` 仓库根目录执行下面的命令，进入项目后从第 3 步继续：

```bash
cd packages/my-encode-fe-lint
```

如果从零创建，在仓库根目录按顺序执行：

```bash
mkdir -p packages/my-encode-fe-lint
cd packages/my-encode-fe-lint
pnpm init
mkdir -p src
touch src/cli.ts
```

逐条理解这些命令：

- `mkdir -p packages/my-encode-fe-lint`：在仓库的 `packages` 下创建练习目录。
- `cd packages/my-encode-fe-lint`：进入练习目录。
- `pnpm init`：初始化 npm 项目，在当前目录生成 `package.json`。
- `mkdir -p src`：创建源码目录。
- `touch src/cli.ts`：创建一个空的命令行入口文件，稍后再写代码。

后面的命令都在 `packages/my-encode-fe-lint` 中执行，源码和包配置也都写在这个目录里。pnpm 管理的 workspace 锁文件位于仓库根目录。

切换目录后，可以执行 `pwd` 确认当前位置，并再次执行 `node -v`、`pnpm -v`，确认练习目录中使用的开发环境。

执行后，目录结构应该是：

```text
my-encode-fe-lint/
├── package.json
└── src/
    └── cli.ts
```

`tsconfig.json` 会在安装 TypeScript 后，通过第 5 步的命令生成。接下来逐步修改配置、编写入口代码。

### 3. 调整生成的 package.json

打开 `pnpm init` 生成的 `package.json`，按下面的示例核对 `name`、`private`、`type`、`bin` 和 `scripts.build`。已有的版本、其他字段和已安装的依赖保留。

```json
{
  "name": "my-encode-fe-lint",
  "version": "0.0.1",
  "private": true,
  "type": "commonjs",
  "bin": {
    "my-encode-fe-lint": "./lib/cli.js"
  },
  "scripts": {
    "build": "tsc"
  }
}
```

先理解这些字段：

| 字段 | 作用 |
| --- | --- |
| `name` | npm 包的名字 |
| `version` | 当前包的版本 |
| `private` | 设为 `true` 后，npm 会阻止发布这个练习包 |
| `type` | 声明生成的 JavaScript 使用 CommonJS 模块格式，与原包保持一致 |
| `bin` | 声明安装或链接这个包后，`my-encode-fe-lint` 命令应该执行哪个文件 |
| `scripts.build` | 声明构建命令的内容是 `tsc`；到第 7 步再执行 `pnpm build` |

这里的 `lib/cli.js` 暂时不存在，会在编译时生成。

`bin` 中的命令名是 `my-encode-fe-lint`；文件路径指向编译生成的 `.js` 文件，写为 `./lib/cli.js`。

#### 为什么写了 bin，还不能直接运行命令？

**`bin` 是给 pnpm 看的“命令安装说明”。** 上面的配置可以读成一句话：

> pnpm，安装或链接这个包的时候，请帮我创建一个叫 `my-encode-fe-lint` 的命令，让它执行 `lib/cli.js`。

这里有两个独立的动作：

| 动作 | 作用 |
| --- | --- |
| 在 `package.json` 写 `bin` | 告诉 pnpm 命令叫什么、执行哪个文件 |
| 安装或链接这个包 | 让 pnpm 根据 `bin` 创建命令入口 |

**为什么进入项目目录，也不能直接执行？**

假设你在终端输入：

```bash
my-encode-fe-lint
```

终端会去系统指定的一组目录里找这个命令。这组目录叫 **`PATH`**，可以理解成“终端查找命令的地址簿”。

进入项目目录，并不会让终端自动读取里面的 `package.json`。因此，仅仅写下 `bin`，终端还找不到对应的命令。安装或链接创建入口后，入口所在的目录也需要在 `PATH` 中，终端才能直接找到它。后面学习本地链接时，再完成这部分配置。

**为什么通过 `node lib/cli.js` 就能运行？**

安装并配置好 Node.js 后，终端已经能找到 `node` 命令；`lib/cli.js` 则明确告诉 Node.js，要执行哪个文件。只要前面的构建已经生成这个文件，就可以这样运行。

我们最终希望使用的命令是：

```bash
my-encode-fe-lint scan
```

它背后完成的事情，可以近似理解为：

```bash
node lib/cli.js scan
```

**安装或链接的作用，就是把前面的命令和后面的文件连接起来。** `bin` 提供这份对应关系。

本阶段先完成第 4 至第 6 步，再到第 7 步构建，用 `node lib/cli.js scan` 验证代码。

### 4. 安装编译依赖

执行：

```bash
pnpm add -D typescript@5 @types/node@22
```

逐项理解：

- `add`：安装依赖，并写入 `package.json`。
- `-D`：把依赖记录到 `devDependencies`，表示开发这个包时需要它们。
- `typescript@5`：安装 TypeScript 5 系列，提供把 `.ts` 编译为 `.js` 的 `tsc` 命令。
- `@types/node@22`：提供 Node.js 22 的类型声明，让 TypeScript 认识 `process` 等 Node.js 对象。

`@types/node` 只提供类型信息，真正运行代码的是 Node.js。

安装后，当前包的 `package.json` 中会新增或更新 `devDependencies`，并生成包内的依赖链接。因为项目位于 pnpm workspace 中，安装还会更新仓库根目录的 `pnpm-lock.yaml`。保留这些自动生成的内容。如果你已经安装过相应依赖，可以核对版本后继续第 5 步。

依赖安装成功后，继续第 5 步生成编译配置。此时先不执行 `pnpm build`。

### 5. 生成并保存 tsconfig.json（必须完成）

先确认终端仍在 `packages/my-encode-fe-lint` 中：

```bash
pwd
```

`pwd` 输出的路径应以 `/packages/my-encode-fe-lint` 结尾。如果当前位置不对，先进入练习项目。

确认路径后，执行生成命令。如果该目录已经有 `tsconfig.json`，跳过这条命令，继续核对并保存本步骤的配置。

```bash
pnpm exec tsc --init
```

`pnpm exec` 用来运行当前项目依赖提供的命令。这里执行 TypeScript 的 `tsc --init`，在当前目录生成 `tsconfig.json`。

命令成功后，应看到包含下面文字的提示：

```text
Created a new tsconfig.json
```

生成的配置包含较多选项。为了先理解当前需要的部分，打开 **`packages/my-encode-fe-lint/tsconfig.json`**，把内容替换为下面的配置并保存：

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "rootDir": "./src",
    "outDir": "./lib",
    "types": ["node"],
    "strict": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

保存后，在练习项目目录执行：

```bash
ls tsconfig.json
```

预期输出：

```text
tsconfig.json
```

此时项目中应当有：

```text
my-encode-fe-lint/
├── package.json
├── tsconfig.json
└── src/
    └── cli.ts
```

如果提示找不到文件，先核对当前路径以及文件是否已保存，确认它存在后再继续第 6 步。

这个文件告诉 `tsc` 如何编译：

| 配置 | 作用 |
| --- | --- |
| `target` | 设置生成的 JavaScript 语法版本 |
| `module` | 使用 CommonJS 模块格式输出 |
| `rootDir` | 源码根目录是 `src` |
| `outDir` | 生成的文件放进 `lib` |
| `types` | 加载 Node.js 类型声明 |
| `strict` | 开启严格类型检查 |
| `skipLibCheck` | 跳过声明文件内部的类型检查 |
| `include` | 把 `src` 目录中的源码纳入编译范围 |

因此，之后会有这样的对应关系：

```text
你写的源码：src/cli.ts
    ↓ pnpm build
生成的文件：lib/cli.js
```

平时修改 `src` 中的源码，再重新编译。直接修改 `lib` 中的生成文件，下次编译时会被覆盖。

### 6. 手写 src/cli.ts

打开前面通过 `touch` 创建的 `src/cli.ts`，写入：

```ts
#!/usr/bin/env node

console.log('我的 lint 工具启动了');

const args = process.argv.slice(2);

console.log('收到的参数：', args);
```

第一行叫作 shebang：

```text
#!/usr/bin/env node
```

当操作系统把这个文件当作可执行程序启动时，它表示使用环境中的 Node.js 运行这个文件。原包的 `cli.ts` 也有这一行。它必须位于文件第一行，前面不要留空行。

这次先通过 `node lib/cli.js` 显式运行，后面通过 `bin` 命令启动时会用到这个声明。

再看这行：

```ts
const args = process.argv.slice(2);
```

`process` 是 Node.js 提供的全局对象，不需要自己创建，也不需要导入。`process.argv` 是当前进程的命令参数数组。

假设运行：

```bash
node lib/cli.js scan --quiet
```

`process.argv` 的内容大致如下，前两项的具体路径因机器而异：

```js
[
  '/某个路径/node',
  '/某个路径/lib/cli.js',
  'scan',
  '--quiet'
]
```

前两项分别是 Node.js 和当前脚本的路径。数组的下标从 `0` 开始，`slice(2)` 从第三项开始取，所以 `args` 得到：

```js
['scan', '--quiet']
```

这就是工具接收用户命令的起点。

### 7. 编译并验证

先确认第 5 步的 `tsconfig.json` 已保存，第 6 步的代码已写入并保存到 `src/cli.ts`。终端仍在 `packages/my-encode-fe-lint`，执行：

```bash
ls package.json tsconfig.json src/cli.ts
```

三个文件都应存在。确认后，再执行本阶段的第一次构建：

```bash
pnpm build
```

这条命令会运行 `package.json` 中的 `scripts.build`，也就是 `tsc`。pnpm 会让脚本找到本地安装的 TypeScript 编译器，编译器再读取 `tsconfig.json`，把 `src` 下的源码编译到 `lib`。

成功后，应该出现 `lib/cli.js`。此时执行：

```bash
node lib/cli.js scan --quiet
```

预期输出：

```text
我的 lint 工具启动了
收到的参数： [ 'scan', '--quiet' ]
```

再换一组参数：

```bash
node lib/cli.js fix
```

预期输出：

```text
我的 lint 工具启动了
收到的参数： [ 'fix' ]
```

此时 `scan` 和 `fix` 还是普通字符串，程序会打印接收到的参数。下一阶段会引入 Commander，让不同命令调用不同的函数。

不传参数时，也可以正常运行：

```bash
node lib/cli.js
```

预期输出：

```text
我的 lint 工具启动了
收到的参数： []
```

完成后，从仓库根目录看，主要文件如下：

```text
fe-spec-project/
├── pnpm-lock.yaml
└── packages/
    └── my-encode-fe-lint/
        ├── lib/
        │   └── cli.js
        ├── node_modules/
        ├── src/
        │   └── cli.ts
        ├── package.json
        └── tsconfig.json
```

其中 `node_modules` 和锁文件由 pnpm 生成，`lib` 中的文件由 TypeScript 编译生成。以后增加依赖时，使用 `pnpm add` 更新依赖声明和锁文件。

### 8. 亲手改一次再运行

把 `src/cli.ts` 中第一条日志改成你自己的文字，然后重新执行：

```bash
pnpm build
node lib/cli.js scan
```

观察新的文字是否出现。这一步用来确认你理解了源码、编译结果和运行入口之间的关系。

## 五、第一阶段的完成标准

- [ ] 能说明 Node.js 和 TypeScript 分别负责什么。
- [ ] 能通过 `pnpm init` 和 `pnpm exec tsc --init` 生成项目配置。
- [ ] 能说明 `src/cli.ts` 和 `lib/cli.js` 的关系。
- [ ] 能通过 `pnpm build` 生成 `lib/cli.js`。
- [ ] 能运行程序，看到 `scan`、`--quiet` 等参数。
- [ ] 修改源码并重新编译后，能看到新的输出。
- [ ] 知道为什么写了 `bin` 还不能直接运行 `my-encode-fe-lint`。

## 六、常见问题

| 现象 | 优先检查什么 |
| --- | --- |
| `node` 或 `pnpm` 提示 command not found | 对应工具是否安装，以及终端是否能找到它 |
| `pnpm init` 提示 `package.json` 已存在 | 已完成项目初始化，直接核对第 3 步的配置 |
| `tsc --init` 提示 `tsconfig.json` 已存在 | 跳过配置初始化，直接核对第 5 步的配置 |
| 安装依赖时下载失败 | 核对网络和 `pnpm config get registry` 显示的 registry 地址，解决下载问题后重试安装 |
| 找不到 `build` 脚本 | 是否在练习项目目录，以及 `package.json` 是否保存正确 |
| 构建时提示找不到 `tsc` | 是否已在练习项目中成功安装编译依赖 |
| 构建时只打印 TypeScript 帮助信息，最后显示退出码 1 | 当前目录是否缺少 `tsconfig.json`；先完成第 5 步，再编译 |
| TypeScript 不认识 `process` | 是否安装了 `@types/node`，以及 `types` 是否包含 `node` |
| 运行时找不到 `lib/cli.js` | 是否先成功执行了 `pnpm build` |
| 修改源码后，运行结果没变化 | 是否重新编译，以及运行的是否是当前项目的文件 |
| 构建成功，但运行后没有任何输出 | `src/cli.ts` 是否仍为空文件；先完成第 6 步，再重新编译 |
| 直接执行 `my-encode-fe-lint` 提示找不到命令 | 目前先用 `node lib/cli.js`，后续学习本地链接 |
| 安装子包依赖后，仓库根目录的锁文件有变化 | 当前项目属于 pnpm workspace，子包共用根目录的锁文件 |
| JSON 文件报语法错误 | 字段名和字符串是否使用双引号，最后一项后面是否多写了逗号 |

## 七、下一阶段从哪里接着写

第一阶段通过后，继续阅读 [第二阶段：解析命令](./encode-fe-lint-handbook-stage-2.md)，从当前练习项目接入原包使用的 Commander，依次实现：

1. 执行 `node lib/cli.js --help`，输出帮助信息。
2. 执行 `node lib/cli.js scan`，调用扫描函数。
3. 执行 `node lib/cli.js fix`，调用修复函数。
4. 把扫描函数拆到 `src/actions/scan.ts`，理解入口文件与功能模块如何配合。

第二阶段文档包含安装依赖、逐步手写、每一步的预期输出，以及整理后的完整代码，可以直接按顺序继续。

## 八、本篇流程的验证范围

第一阶段已在临时目录中按步骤验证：项目初始化、安装编译依赖、生成 TypeScript 配置、写入入口代码、编译运行，以及修改源码后重新编译。

编译和运行验证使用 Node.js 22.22.2、pnpm 10.33.4 和 TypeScript 5.9.3，`scan --quiet`、`fix` 和不传参数三种情况下的输出都与本篇一致。

第二至第七阶段的具体操作见各阶段文档。
