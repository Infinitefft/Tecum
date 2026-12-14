# Masonry

按容器宽度每 240px 增加一列，至少一列，默认最多五列（maxColumns），默认间距 16px（gap）。
内容需适应列宽。ResizeObserver 监听容器及子项，按实际高度依次放入最短列，同高时靠左。
