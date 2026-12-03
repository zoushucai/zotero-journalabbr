# Zotero 10 适配版

基于 [zoushucai/zotero-journalabbr](https://github.com/zoushucai/zotero-journalabbr) 0.7.15 制作的非官方适配版本，版本号 0.7.16。
此 fork 维护于 [AIxBits/zotero-journalabbr](https://github.com/AIxBits/zotero-journalabbr)。
目标版本为 Zotero 10.0.x（包括 10.0.8）；兼容性声明范围为 `8.0`–`10.0.*`。

## 修改

- 将 manifest.json 的版本上限从 `8.*` 更新为 `10.0.*`。
- 将 zotero-plugin-toolkit 从 4.1.2 升级到 5.2.0，使用支持新 Mozilla 平台的工具模块。
- 显式组合需要的工具，替换已移除的 ZoteroToolkit 聚合接口。
- 将旧工具库右键菜单迁移至 Zotero.MenuManager，避免重复注册，并在插件关闭时清理。
- 保留全局工具实例，避免关闭一个窗口后移除其他窗口仍需要的全局注册。
- 等待异步启动完成，使初始化失败可以被插件加载器捕获。

新版工具库及原生菜单 API 以 Zotero 8 为最低版本，因此本适配包不再声明支持 Zotero 7。

## 安装

在 Zotero 的“工具 → 插件”页面，打开齿轮菜单，选择“从文件安装插件”，
选中构建生成的 zotero-journalabbr.xpi。按 Zotero 的提示完成安装或重启。

## 验证

- npm run build 成功，包含 TypeScript 类型检查。
- 在独立的配置目录和空数据目录中，用 Zotero 10.0.9 执行真实启动测试。
- 通过启动、两个原生菜单组注册与渲染、重复注册、内置缩写、ISO-4 缩写、
  自定义字段读取、窗口卸载后菜单保留、插件关闭后菜单清理检查。
- 实测未使用个人文献库。未直接在 Zotero 10.0.8 上运行，也未验证全部导出功能及 Windows/Linux。

## 从源码构建

```sh
npm ci
npm run build
```

生成的安装包位于 .scaffold/build/zotero-journalabbr.xpi。

上游源码与本地修改均保留原 AGPL-3.0-or-later 许可证。
