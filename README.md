# 波纹实验室
可直接用浏览器打开 dist/index.html，全页可离线使用。网页端支持单画框、五种画幅和四种视觉风格、手绘、播放与回放、波峰测量、实验配置及 PNG / MP4 下载。MP4 采用所选画幅，24 fps。优先 H.264，环境缺少可用编码器时使用 Motion JPEG 视频轨。播放速度也决定导出片长。
 
修改 model.js、movie.js、app.js 或 shell.html 后，运行 python3 build.py 更新 dist/index.html 和根目录 index.html。线上使用 GitHub Pages 的 gh-pages 分支根目录。发布新版本时，将生成的 index.html 提交至 gh-pages 分支。

数值核心采用 Senados (2026), Physics Education 61 055049 的教学 notebook 网格和时间推进。六个预设在六个论文快照时刻与 Python 对照，最大位移绝对误差小于 3.4e-15。波峰测量采用径向双线性插值、采样间隔为半个网格间距，读数受离散取样影响。所有手绘波峰半径相对于绘图区中心测量。
