# 波纹实验室

用浏览器打开根目录 `index.html` 或 `dist/index.html`，无需联网。也可以打开 [GitHub Pages 在线版](https://scythezz.github.io/ripple-lab/)。

- 默认从正俯视观察圆形初始扰动。可换成人形、心形、海胆形等预设，也可单独点「手绘」。
- 播放或暂停时都能在画面上横拖旋转、竖拖改变俯角；用滚轮或双指缩放。双击画面或点「回到俯视」复位。拖拽只改变镜头，不改变水面或波纹。
- 支持近场、远场、五种画幅和四种视觉风格，可保存和加载实验配置，导出 PNG 或 MP4。MP4 为 24 fps，优先使用 H.264，无可用编码器时使用 Motion JPEG。

修改 `model.js`、`movie.js`、`camera.js`、`app.js` 或 `shell.html` 后，运行 `python3 build.py` 更新根目录和 `dist/` 下的 `index.html`。GitHub Pages 从 `gh-pages` 分支根目录发布。

数值核心采用 Senados (2026), *Physics Education* 61 055049 的教学 notebook 网格和时间推进。心形、海胆形、人形和手绘轮廓是扩展实验，按轮廓在网格单元内的覆盖比例设置初始位移。人形只是同时施加的人形初始扰动，不模拟真实入水过程和飞溅。
