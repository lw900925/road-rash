# 公路摩托竞速 · 夕阳公路

使用 Node.js 24 和 npm，在项目根目录运行 `npm ci`。工程依赖由 package-lock.json 锁定。

- `npm run dev` 在本机启动开发页面。
- `npm run typecheck` 检查 TypeScript，`npm test` 在无浏览器环境运行固定输入回放。
- `npm run test:e2e` 使用已安装的 Google Chrome 运行 Playwright，启动临时本地测试页面。
- `npm run build` 生成 dist，`npm run preview` 在本机预览该目录。

设计、阶段范围和进度见[文档索引](docs/文档索引.md)。
