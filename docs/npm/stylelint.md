---
title: "@qiangzaifan/stylelint-config-encode"
categories:
  - 工程规范
tags:
  - 工程规范
author:
  name: 强仔
  link: https://github.com/encode-studio-fe-web/fe-spec
---

# @qiangzaifan/stylelint-config-encode

:::tip
强仔 CSS 规范
:::

支持配套的 [stylelint 可共享配置](https://stylelint.io/user-guide/configure)。

## 安装

需要先行安装 [stylelint](https://www.npmjs.com/package/stylelint) 和 [stylelint-scss](https://www.npmjs.com/package/stylelint-scss)：

```bash
npm install @qiangzaifan/stylelint-config-encode stylelint stylelint-scss --save-dev
```

## 使用

在 `.stylelintrc` 中继承本包:

```json
{
  "extends": "@qiangzaifan/stylelint-config-encode"
}
```
