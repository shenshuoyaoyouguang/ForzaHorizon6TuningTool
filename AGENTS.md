# AGENTS.md - Forza Horizon 6 Tuning Tool

## 项目概述

这是一个用于《极限竞速：地平线6》的车辆调校工具，基于TypeScript、React和Electron构建。

## 技术栈

- **前端**: React 19.2.1, TypeScript 5.9.3
- **构建工具**: Vite 7.2.4
- **桌面端**: Electron 39.2.6
- **代码质量**: ESLint 9.39.1 (TypeScript + React配置)
- **样式**: CSS模块化
- **服务器**: Node.js社区服务器 (cloudflare-worker支持)

## 构建与开发命令

### 开发环境
```bash
# 启动开发服务器
npm run dev

# 桌面应用开发模式（配合开发服务器）
npm run desktop:dev

# 启动社区服务器
npm run backend:community
```

### 构建命令
```bash
# 构建项目
npm run build

# 打包桌面应用（目录格式）
npm run pack

# 构建Windows安装包
npm run dist:win

# 构建桌面应用并运行
npm run desktop

# 预览生产构建
npm run preview
```

### 代码质量
```bash
# 运行ESLint检查
npm run lint

# TypeScript类型检查（通过tsc）
npm run build  # 包含tsc编译检查
```

## 代码风格指南

### TypeScript配置
- **目标版本**: ES2022
- **严格模式**: 启用 (`strict: true`)
- **JSX**: React JSX (react-jsx)
- **模块系统**: ESNext (ES Modules)
- **路径别名**: 未配置（使用相对路径）

### 导入规范
```typescript
// 第三方库优先，按字母顺序分组
import { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';

// 内部模块按功能分组
import App from './App';
import { APP_VERSION } from './appInfo';
import './styles.css';
```

### 类型定义
- 使用TypeScript严格类型
- 导出类型使用 `export type` 而非 `export interface`
- 枚举值使用字面量联合类型而非enum
- 类型定义文件: `src/types.ts`

### 命名约定
- **接口/类型**: PascalCase (如 `CarClass`, `EngineUpgradeParts`)
- **变量/函数**: camelCase (如 `calculateTuning`, `handleChange`)
- **常量**: UPPER_SNAKE_CASE (如 `APP_VERSION`, `HERO_IMAGE_URL`)
- **组件**: PascalCase (如 `App`, `TuningComponent`)
- **文件**: kebab-case (如 `engine-swaps.ts`, `fh6-compatibility.ts`)

### 组件结构
```typescript
// 函数组件优先，使用React Hooks
import { useState, useEffect } from 'react';

const MyComponent: React.FC = () => {
  // 状态声明
  const [state, setState] = useState<string>('');
  
  // 副作用
  useEffect(() => {
    // 逻辑
  }, []);
  
  // 事件处理
  const handleClick = () => {
    // 逻辑
  };
  
  return (
    <div>
      {/* JSX */}
    </div>
  );
};

export default MyComponent;
```

### 错误处理
- 使用TypeScript严格类型检查避免运行时错误
- 关键函数应有参数验证
- 使用可选链操作符 (`?.`) 和空值合并操作符 (`??`)
- 避免使用 `any` 类型

### 文件组织
```
src/
├── data/           # 数据文件（如车辆数据）
├── types.ts        # 全局类型定义
├── appInfo.ts      # 应用配置
├── i18n.ts         # 国际化
├── storage.ts      # 本地存储
├── tuning.ts       # 调校逻辑
├── upgrades.ts     # 升级系统
├── engineSwaps.ts  # 发动机交换
├── bodyKits.ts     # 车身套件
└── units.ts        # 单位转换
```

### CSS样式
- 全局样式在 `src/styles.css`
- 内联样式使用React的style对象
- CSS类名使用kebab-case
- 避免使用!important

## 项目结构说明

### 主要目录
- `src/`: 前端源代码
- `electron/`: 桌面应用主进程代码（CommonJS）
- `server/`: 社区服务器代码
- `build/`: 构建相关文件（图标等）
- `dist/`: 生产构建输出（git忽略）

### 关键文件
- `src/App.tsx`: 主应用组件
- `src/main.tsx`: React入口点
- `electron/main.cjs`: Electron主进程
- `server/community-server.cjs`: 社区服务器
- `package.json`: 项目配置和脚本
- `vite.config.ts`: Vite构建配置
- `tsconfig.json`: TypeScript配置
- `eslint.config.js`: ESLint配置

## 开发注意事项

### Electron集成
- 主进程使用CommonJS (`.cjs`扩展名)
- 渲染进程使用ES Modules
- IPC通信通过预加载脚本

### 数据管理
- 车辆数据存储在 `src/data/fh6Cars.ts`
- 本地存储使用 `src/storage.ts`
- 国际化使用 `src/i18n.ts`

### 构建配置
- 开发服务器: http://127.0.0.1:5173
- 预览服务器: http://127.0.0.1:4173
- 基础路径: `./` (相对路径)
- 输出目录: `dist/`

### 发布配置
- 应用ID: `com.local.forzahorizon6.tuningtool`
- 产品名: `FH6 TuneLab`
- 可执行文件: `FH6 TuneLab`
- 输出目录: `release/`
- Windows安装程序: NSIS

## 已知问题

1. **缺少测试框架**: 项目当前没有配置单元测试或集成测试
2. **代码检查不全面**: 只有ESLint，没有Prettier或Husky预提交钩子
3. **类型定义集中**: 所有类型都在`types.ts`，建议按模块拆分

## 最佳实践

1. **类型安全**: 始终使用TypeScript严格模式
2. **组件复用**: 提取可复用组件到独立文件
3. **状态管理**: 简单状态使用useState，复杂逻辑考虑Context或zustand
4. **性能优化**: 使用React.memo、useMemo、useCallback优化性能
5. **错误边界**: 考虑添加React错误边界处理组件错误

