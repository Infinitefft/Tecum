# 创作输入框粒子装饰

独立视觉组件，复用已有 Three.js 0.185.1，不增加依赖。`CreationComposer` 只提供 `hasText` 和表单引用；发送、认证、模型和图片参数逻辑保持原样。

## 文件与数据流

- `ComposerDecoration.tsx`：延迟加载场景、同步有无文字、处理卸载与可选装饰加载失败。
- `ComposerDecoration.module.css`：圆角裁切、文字与工具栏区域的渐隐遮罩、鼠标穿透。
- `scene.ts`：视觉参数 `VISUAL`、三维曲面采样、指针监听、渲染调度和资源管理。
- `shaders.ts`：GPU 曲面取样、连续流动、山峦变形、局部拂动与粒子着色。

初始构图采用三条带深度变化的 Catmull-Rom 样条，沿切线建立局部坐标系，按控制点改变宽度及翻卷角，叠加弯曲横截面。固定种子仅用于曲面内采样，不决定空间云团的位置。曲面数据保存在一张 Float DataTexture 中，所有粒子共享一个 Points 和材质。

粒子的曲面参数随时间前进，因此沿形态流动；循环接缝位于两端渐隐区。`hasText` 通过阻尼进度把同一批粒子变形到三层起伏地平线，途中轻微松散，清空时反向聚合。原生 textarea 的 input 事件只提供短暂视觉衰减，不修改文本。鼠标使用容器内坐标、平滑速度和局部深度抬升，不做径向排斥。触摸输入不接管手势。

## 性能与生命周期

- 桌面 84,000 粒子，容器宽度小于 600px 时 36,000；调整 draw range，不重建系统。
- 目标 45 FPS，DPR 上限 1.6；无灯光、后处理或逐帧 CPU 粒子上传。
- 透明粒子不写深度，使用普通透明混合；曲面有真实 Z 坐标及透视，但没有逐粒子透明排序或景深后处理。
- ResizeObserver 更新渲染尺寸与相机；IntersectionObserver、页面可见性和 WebGL 上下文事件管理暂停恢复。
- 减少动态效果时保留静态构图，内容状态直接切换，不持续运行 RAF 或响应指针动画。
- 卸载取消 RAF、观察器和监听器，释放 geometry、material、texture、renderer 与 WebGL context。
- WebGL 或动态模块不可用时保留原白色输入框。Canvas 不参与无障碍树或命中测试。
- 开发环境每两秒在装饰元素的 `data-performance` 中记录短窗口采样；生产构建移除此采样分支。CPU 提交耗时不代表 GPU 耗时。

## 本次验证

按静态独立预览 → 截图调整 → 流动 → 鼠标及变形 → 真实输入框接入的顺序实施，临时预览文件已删除。实际截图保存于 Git 忽略的 `storage/visual-checks/composer-decoration/`。

Chrome 中检查了空闲构图、输入沉降、清空恢复、鼠标拂动、参数弹层、390px 视口、退出创作后 Canvas 移除以及再次进入时单一 Canvas 重建。未发送真实生图请求。

本机开发模式短窗口采样：桌面 DPR 1.5、84,000 粒子、1 draw call，约 45 FPS，帧间隔 P95 约 33.5ms，CPU 渲染提交均值约 0.12–0.15ms；390px 视口、36,000 粒子、1 draw call，约 45 FPS、提交约 0.14ms。45 FPS 在 60Hz 屏幕上会交替使用不同帧间隔。窄屏为桌面浏览器模拟，不代表手机 GPU 实测。

Context7 和 Chrome DevTools MCP 未在当前会话提供，因此使用官方文档及可用的 Chrome 浏览器控制工具截图和操作。未取得 GPU 时间、显存分析或长时间性能轨迹；未在真实设备上强制验证 WebGL 不可用、系统减少动态效果和后台暂停。上述生命周期路径由实现与代码检查覆盖，不能表述为全部经过实机验收。静态视觉已迭代，但不宣称与参考图逐像素一致。

参考：[CatmullRomCurve3](https://threejs.org/docs/pages/CatmullRomCurve3.html)、[ShaderMaterial](https://threejs.org/docs/pages/ShaderMaterial.html)、[WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html)。

## 丝绸质感微调

保留主峰、谷底和整体样条轮廓，收窄左右端的截面，右端轻微上扬。固定数量的粒子中，一小部分重分布到两条带抖动的窄曲面脊带；左侧略增加纵向采样密度，前景脊带在右尾延续，后层提前淡出。不增加线条、网格、模糊或后处理。

中峰增加局部横截面翻卷、曲面间的 Z 间距和第二层的局部转角；前景更明确，后景更淡。蓝紫粉青的色序不变，紫粉及边缘青蓝改为更柔和的颜色。输入沉降时脊带权重随 morph 退去，恢复原有宽向分布，避免山峦残留集中的细线。

Chrome 截图逐项检查了左右收束、中峰前后层次、粒子丝绸流向；同时检查鼠标、输入沉降、清空恢复和 390px 窄屏。对照图为 `refinement-before.jpg` / `refinement-after.jpg`。本轮修改后短窗口采样仍为约 45 FPS、84,000 粒子、1 draw call，CPU 提交均值约 0.15ms；沿用前述测量限制。
