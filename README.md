# 智算 · 信用与月度对账运营中心（静态站）

纯静态前端，无需安装依赖、无需构建。所有依赖（React、ReactDOM、Babel、SheetJS）已打包在 vendor/ 目录，可离线运行。

## 本地预览

必须通过 HTTP 服务访问（浏览器不允许 file:// 下加载 JSX）：

    cd 本目录
    python3 -m http.server 8080
    # 打开 http://localhost:8080

## 部署到 Netlify（最简方式）

1. 打开 https://app.netlify.com/drop
2. 把整个目录（或 zip 包）拖入页面即可获得公开链接，任何人都可访问。

其他任意静态托管（GitHub Pages、Vercel、对象存储 + CDN、内网 nginx）均可直接使用。
