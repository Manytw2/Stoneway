<div align="center">
  <img src="./resources/icons/stoneway.png" alt="Stoneway Logo" width="120" height="120" />
  <h1>Stoneway</h1>
  <p>把力扣搬进你的 VS Code —— 沉浸式本地算法练习台，不再切回浏览器。</p>

  <p>
    <a href="https://github.com/Manytw2/stoneway/releases">
      <img src="https://img.shields.io/github/v/release/Manytw2/stoneway?include_prereleases&label=Release" alt="Release" />
    </a>
    <a href="https://code.visualstudio.com/">
      <img src="https://img.shields.io/badge/VS%20Code-%3E%3D%201.57.0-007ACC?logo=visual-studio-code" alt="VS Code >= 1.57.0" />
    </a>
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="#核心特性">核心特性</a> ·
    <a href="#界面展示">界面展示</a> ·
    <a href="#快速上手">快速上手</a> ·
    <a href="#roadmap">Roadmap</a> ·
    <a href="#本地开发">本地开发</a> ·
    <a href="#致谢与协议">致谢与协议</a>
  </p>
</div>

---

## 为什么做 Stoneway？

平时在本地写零散的算法文件时，总要在浏览器和编辑器之间反复切换：找题、抄样例、复制代码、切回网页提交。原版插件虽然解决了部分问题，但交互依然繁琐。

**Stoneway** 基于开源的 `vscode-leetcode` 深度改造，将题库浏览、题面阅读、样例试跑与正式提交全部整合进 VS Code 侧边栏与原生编辑器中，让你留在最顺手的本地环境里专注写代码——顺便无缝配合本地调试器、Git 笔记与你自己的 AI 编程助手。

## 核心特性

- **沉浸式题库与题面**：在左侧「算法练习」面板直接搜索、筛选、切题或粘贴题目链接；登录力扣中国站后支持点赞与调整所属题单。
- **零侵入关联题目**：查题与切题不会擅自修改你的文件。确认题目后，在 Java 文件顶部按 `⌘.`（Windows/Linux 为 `Ctrl+.`）选择「补齐力扣题目注释」，一键生成 `@lc` 标记完成绑定。
- **一体化试跑与提交**：右侧「用例与结果」面板内置默认用例与平台样例；在原生编辑器触发 `Test` 试跑或 `Submit` 正式提交，直接在面板内查看完整运行反馈。
- **清爽的站点与账号管理**：标题栏直观展示当前站点与登录状态，可在「登录状态」面板中分别粘贴两个 Cookie 值，或粘贴完整 Cookie / cURL 快速登录。站点与文件来源不一致时自动提醒。

## 界面展示

> 即将补充主界面与试跑提交流程截图 / 演示动图。

<!--
![Stoneway 主界面](./docs/images/preview.png)
-->

## 快速上手

1. 在 VS Code 扩展市场搜索 **Stoneway** 并安装（或从 [Releases](https://github.com/Manytw2/stoneway/releases) 下载 `.vsix` 手动安装）。
2. 打开命令面板执行 **打开算法练习界面**，或直接点击编辑器标题栏的入口图标。
3. 点击标题栏的账号图标打开右侧「登录状态」面板，按指引在 Chrome 中登录当前站点。在 Chrome 开发者工具中打开 **Application（应用）→ Cookies → 当前站点**，用 **Filter（筛选）** 分别找到 `LEETCODE_SESSION` 和 `csrftoken`。在面板的下拉菜单中依次选中这两个字段，粘贴各自的 `Value`，然后点击「登录」。已有完整 Cookie 或 cURL 时，选择「完整 Cookie / cURL」直接粘贴。

## Roadmap

- [ ] **免费体系课一键联动**：接入 B 站左程云（左神）的免费算法体系课程映射，在题面提供一键直达对应讲解视频的入口，打通「免费系统学 + VS Code 本地练」的闭环，也希望能把这套高质量免费课程安利给更多人。
- [ ] 更完善的跨语言支持与自定义模板。

## 本地开发

需要 Node.js 22+，在仓库根目录执行：

```bash
npm ci
npm --prefix webview-ui ci
```

- 在 VS Code 中打开仓库，按 `F5` 启动扩展开发宿主即可调试。
- 运行 `npm run build` 可在 `release/` 目录下打包生成 `.vsix` 安装包。

## 写在后面

对大多数人而言，学算法在很多时候更像是一场「沉浸式的自嗨」——很多人意识到这一点后便选择了放弃。但正如加缪在《西西弗的神话》中所写：

> “迈向高处的挣扎足够填满一个人生活的全部。”

作为一段时间里对抗无聊的消遣，这种专注而纯粹的沉浸，比起放纵，或许更接近生活本身。希望 Stoneway 能陪你走过这段推石上山的路。

## 致谢与协议

本项目基于 [LeetCode-OpenSource/vscode-leetcode](https://github.com/LeetCode-OpenSource/vscode-leetcode) 改造，感谢上游作者与社区贡献者。

遵循 [MIT License](./LICENSE) 开源。
