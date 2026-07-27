# 发布到 GitHub Pages

这个项目已经包含 GitHub Pages 自动部署配置，不需要手工上传 `dist` 文件夹。

## 直接通过 GitHub 网页发布（推荐）

1. 解压 `chladni-music-visualizer-v1.1-github-pages.zip`。
2. 打开目标 GitHub 仓库，点击 **Add file → Upload files**。
3. 将解压目录里的全部内容上传到仓库根目录，而不是上传 ZIP 本身。
4. 确认根目录能直接看到 `package.json`、`src/` 和 `.github/`。
   - macOS 可按 `Command + Shift + .` 显示 `.github` 等隐藏目录。
5. 点击 **Commit changes**，提交到 `main` 分支。
6. 打开仓库 **Settings → Pages**。
7. 将 **Build and deployment → Source** 设置为 **GitHub Actions**。
8. 打开仓库顶部 **Actions**，等待 `Deploy to GitHub Pages` 变为绿色。

项目中的 `.github/workflows/deploy-pages.yml` 会自动安装依赖、检查类型、验证圆板物理模型、构建网页、检查部署产物并部署 `dist/client`，不需要手工上传 `dist`。

发布后的地址通常是：

```text
https://你的GitHub用户名.github.io/chladni-music-visualizer/
```

## 后续更新

以后只要更新并推送 `main` 分支，GitHub 会自动执行类型检查、测试和构建，然后更新公开网站。

## 如果 `github.io` 仍无法访问

可以把同一个 GitHub 仓库连接到 Cloudflare Pages、Vercel 或 Netlify，也可以给 GitHub Pages 绑定自己的域名。项目是纯静态前端，不依赖专有服务器。
