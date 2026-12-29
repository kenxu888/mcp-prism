# Contributing to MCP Prism

感谢关注并参与 **MCP Prism**！这是一个零运行时依赖、MIT 开源的 MCP 多客户端配置互转、安全体检与权限拓扑工具。

## 开发环境要求

- Node.js 20+（Node 26 用于原生 SEA 二进制打包）
- npm 10+

## 快速开始

```bash
npm ci
npm run build
npm run typecheck
npm test
npm run test:release
```

## 核心设计约束

1. **零第三方运行时依赖**：`packages/core`、`packages/cli`、`packages/action`、`apps/web` 与 `scripts/` 的运行时代码仅使用标准 JavaScript/TypeScript API 与 Node.js 内置 `node:*` 模块（`packages/core` 与 `apps/web` 严禁任何 `node:*` 导入，保证 100% 浏览器纯本地运行）。
2. **隐私与安全**：禁止引入外链 CDN、字体或任何网络遥测；禁止在示例、测试或快照中使用真实或拟真凭据，统一使用无害占位值（如 `demo-local-value`）。
3. **可复现 Action Bundle**：若修改了 `packages/core` 或 `packages/action`，提交前请运行 `npm run build` 并确保 `packages/action/dist/action.cjs` 已同步更新。
4. **测试覆盖**：新增规则、客户端格式或修复 Bug 时，请补充对应单元测试与回归测试，确保 `npm run typecheck`、`npm test` 与 `npm run test:release` 全部通过。

## 提交 Pull Request

- 保持每个 PR 聚焦单一功能或修复。
- 使用清晰、规范的提交说明（如 `feat(core): ...`、`fix(web): ...`）。
- 若涉及 UI 改动，建议附带浅色珠光与深色蓝宝石双主题截图。
