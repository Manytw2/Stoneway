<div align="center">
  <img src="./resources/icons/stoneway.png" alt="Stoneway Logo" width="84" />
  <h1>Stoneway</h1>
  <p>把力扣搬进你的 VS Code —— 沉浸式本地算法练习台，不再切回浏览器。</p>

  <p>
    <a href="https://marketplace.visualstudio.com/items?itemName=Manytw2.stoneway">
      <img src="https://vsmarketplacebadges.dev/version-short/Manytw2.stoneway.svg" alt="VS Marketplace Version" />
    </a>
    <a href="https://marketplace.visualstudio.com/items?itemName=Manytw2.stoneway">
      <img src="https://vsmarketplacebadges.dev/installs-short/Manytw2.stoneway.svg" alt="VS Marketplace Installs" />
    </a>
    <a href="https://github.com/Manytw2/Stoneway/releases">
      <img src="https://img.shields.io/github/v/release/Manytw2/Stoneway?label=Release" alt="Release" />
    </a>
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="#核心特性">核心特性</a> ·
    <a href="#界面展示">界面展示</a> ·
    <a href="#快速上手">快速上手</a> ·
    <a href="#本地开发">本地开发</a> ·
    <a href="#致谢与协议">致谢与协议</a>
  </p>
</div>

![Stoneway 的三栏练习界面，左侧为题面，中间为 Java 编辑器，右侧为用例与结果](https://raw.githubusercontent.com/Manytw2/stoneway/main/docs/images/hero.png)

---



## 为什么做 Stoneway？

平时在本地写零散的算法文件时，总要在浏览器和编辑器之间反复切换：找题、抄样例、复制代码、切回网页提交。原版插件虽然解决了部分问题，但交互依然繁琐。

**Stoneway** 基于开源的 `vscode-leetcode` 深度改造，将题库浏览、题面阅读、样例试跑与正式提交全部整合进 VS Code 侧边栏与原生编辑器中，让你留在最顺手的本地环境里专注写代码——顺便无缝配合本地调试器、Git 笔记与你自己的 AI 编程助手。

## 核心特性


| 功能      | 在 Stoneway 中怎么用                                                |
| ------- | -------------------------------------------------------------- |
| 查题与读题   | 在左侧「算法练习」搜索、筛选题目或粘贴题目链接。登录力扣中国站后可点赞和调整所属题单。                    |
| 按需关联题目  | 选定题目后，用 Quick Fix 给现有 Java 文件补上 `@lc` 标记。                      |
| 试跑与提交   | 在编辑器里点击 `Test` 或 `Submit`，在右侧「用例与结果」切换样例、查看运行反馈。               |
| 配套讲解与课件 | 部分题目的题面提供「左神讲解」和「课件代码」入口，可以跳到 B 站对应的讲解时间点或查看课件源码。              |
| 站点与账号   | 从标题栏查看当前站点和登录状态。在「登录状态」面板粘贴 Cookie 或 cURL 登录。站点与文件来源不一致时会收到提醒。 |




## 界面展示



### 给现有 Java 文件关联题目

选好题目后，在 Java 文件顶部点击灯泡或按 `⌘.`（Windows/Linux 为 `Ctrl+.`），选择「补齐力扣题目注释」。

![在 Java 文件中通过 Quick Fix 补齐力扣题目注释](https://raw.githubusercontent.com/Manytw2/stoneway/main/docs/images/demo-bind.gif)

### 在编辑器里试跑与提交

点击 `Test` 对照实际输出和预期结果，再点击 `Submit` 正式提交。在右侧「用例与结果」查看通过用例数、运行耗时和内存占用。

![依次点击 Test 和 Submit，在用例与结果面板查看试跑和正式评测结果](https://raw.githubusercontent.com/Manytw2/stoneway/main/docs/images/demo-run.gif)

### 从题面打开对应讲解

在「爱吃香蕉的珂珂」题面点击「左神讲解」，浏览器会打开 B 站对应课程的讲解片段。

![从爱吃香蕉的珂珂题面跳转到 B 站对应的讲解片段](https://raw.githubusercontent.com/Manytw2/stoneway/main/docs/images/demo-course.gif)

## 快速上手

1. 在 VS Code 扩展市场搜索 **Stoneway** 并安装（或从 [Releases](https://github.com/Manytw2/stoneway/releases) 下载 `.vsix` 手动安装）。
2. 打开命令面板执行 **打开算法练习界面**，或直接点击编辑器标题栏的入口图标。



## 写在后面

对大多数人而言，学算法在很多时候更像是一场「沉浸式的自嗨」——很多人意识到这一点后便选择了放弃。但正如加缪在《西西弗的神话》中所写：

> “迈向高处的挣扎足够填满一个人生活的全部。”

作为一段时间里对抗无聊的消遣，这种专注而纯粹的沉浸，比起放纵，或许更接近生活本身。希望 Stoneway 能陪你走过这段推石上山的路。

## 致谢与协议

本项目基于 [LeetCode-OpenSource/vscode-leetcode](https://github.com/LeetCode-OpenSource/vscode-leetcode) 改造，感谢上游作者与社区贡献者。

遵循 [MIT License](./LICENSE) 开源。
