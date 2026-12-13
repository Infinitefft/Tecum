# LiquidGlass

## 通用毛玻璃

`Glass.css` 由全局样式入口加载。把 `liquid-glass-surface` 加到现有元素上，宽高、圆角、内边距和布局由各自的样式管理。普通卡片不需要额外的 React 组件或动画状态。

```tsx
<section className={`liquid-glass-surface ${styles.card}`}>{children}</section>
<button type="button" className="liquid-glass-surface">确认</button>
<input className="liquid-glass-surface" placeholder="描述画面" />
```

材质只作用于添加类名的元素。卡片里需要独立玻璃效果的按钮也要加 `liquid-glass-surface`。避免用不透明背景盖住材质。嵌套玻璃会各自采用默认材质。

## 玻璃容器

```tsx
import { Glass } from '@/components/LiquidGlass/LiquidGlass';

<Glass variant="clear" className={styles.card}>{children}</Glass>
<Glass variant="frosted" className={styles.panel}>{children}</Glass>
```

`Glass` 渲染为 div。默认的 `frosted` 和公共类 `liquid-glass-surface` 一样，只使用 CSS。`clear` 中心透明，边缘复用滑块的折射贴图，不播放按压动画。不支持折射时保留透明背景和边缘高光。创作参数卡通过 Popover.Content 的 `asChild` 使用容器，避免额外布局层。

## 动态玻璃

`LiquidGlass` 使用同一个 `liquid-glass-surface` 类，通过局部变量定制按压时的透明度、边框、阴影和折射。仅在需要动态反馈时使用。

装饰性液态玻璃表面。外部原生控件负责点击、拖动、键盘与无障碍语义，组件通过 `active` 接收按压状态。不给表面添加按钮角色，也不处理滑块的数值或提交行为。

```tsx
<LiquidGlass active={pressed} className={styles.thumb} />
```

调用方设置表面的尺寸、位置和统一圆角；用于按钮时，把它作为背景层，与按钮文字并列放置。滑块仍由 `input[type=range]` 接收输入，连续位置和按步长计算的业务值仍由 Slider 保存。

## 材质与运动

- `refraction.ts` 按圆角矩形的弧面法线生成 R/G 位移图。中心接近中性值，折射集中在边缘，圆角处同时偏移两个方向。SVG `feDisplacementMap` 对背景像素做空间位移，是视觉折射近似，不是物理光线追踪。
- 贴图仅在布局尺寸变化时生成，单边分辨率上限 512。按压放大和弹性形变不触发贴图重建；每个实例通过 `useId` 使用独立滤镜。
- `useLiquidGlassMotion.ts` 使用质量为 1 的阻尼弹簧，刚度 380、阻尼 22，最大积分子步长 1/120 秒。按压弹簧控制膨胀，移动速度驱动横向拉伸和纵向挤压，保持滑块水平。相同运动数据更新边缘高光与位移强度。
- 动画通过元素局部 CSS 变量和滤镜属性更新，不让动画逐帧触发 React 渲染。松手保留弹簧速度，回弹收敛后停止 RAF；隐藏页面时暂停，卸载时清理。减少动态效果偏好下直接切换静态状态。
- 按下后中心完全透明，仅边缘产生折射和高光。松开后白色逐渐覆盖轨道，完全静止时停用滤镜。

## 验证与限制

单元测试覆盖位移图中心稳定、两侧偏移方向、圆角与分辨率限制，以及弹簧过冲、收敛和不同刷新率的一致性。

Chromium 实测：网格和文字经过边缘发生弯曲；三个滑块与一个独立玻璃表面的滤镜 ID 不重复；松手后连续位置保持、缩放收敛到 1；键盘调节、外部数值重置和 StrictMode 下卸载重建正常。375px 窄屏下没有水平溢出，左、中、右三处的玻璃表面与原生拖动块中心一致。

当前已验证的增强折射环境是 Chromium。浏览器不接受 SVG 背景滤镜语法，或不能创建贴图时，使用 CSS 描边与高光。接受语法但具体 SVG 背景滤镜实现有差异的浏览器，仍需在对应浏览器里实测，不能仅靠 `CSS.supports` 保证效果一致。不新增 WebGL 渲染器或动画依赖。
