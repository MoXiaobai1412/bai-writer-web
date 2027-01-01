# 小白写作 · 服务器部署指南

## 交给 AI Agent 的一句话

> 请在我授权的服务器上阅读 https://github.com/MoXiaobai1412/bai-writer-web/blob/main/deploy/DEPLOY.md ，先确认我的域名、DNS、端口占用、现有反代和数据目录，选择安全的新装或升级方案，备份后部署小白写作并配置 HTTPS，保留现有网站、账号和密钥，验证首页、API 鉴权和 Skill 下载后报告地址、版本、日志、备份位置和回滚命令，缺少必要信息时先问我，不要索取或输出明文密钥。

## 1. 准备

需要自己的 Linux 服务器、域名、Git、Docker Engine 和 Compose v2。以下命令在服务器的 Bash 中运行。示例域名 writer.example.com 必须换成自己的域名，不含协议和路径。不要把账号、SSH 密码、模型密钥写到仓库。

```bash
git --version
docker version
docker compose version
df -h
sudo ss -ltnp | grep -E ':(80|443|8787) ' || true
```

如缺 Docker，按 [Docker 官方安装说明](https://docs.docker.com/engine/install/) 选择发行版并安装 Compose 插件。把域名 A 记录指向服务器公网 IPv4。只在 IPv6 路由可用时添加 AAAA。检查云安全组与防火墙，允许公网访问 TCP 80 和 443。不要将数据库目录挂在站点静态目录下。已安装面板或 Nginx 并占用端口的服务器请用方案 B。

```bash
git clone https://github.com/MoXiaobai1412/bai-writer-web.git
cd bai-writer-web
read -rp '你的域名（不带 https://） ' DOMAIN
getent hosts "$DOMAIN"
umask 077
printf 'DOMAIN=%s\n' "$DOMAIN" > .env
```

已有安装请先看第 5 节，不要覆盖原来的 .env。下文命令均在项目根目录中执行。

## 2. 方案 A · 独占 80 和 443

```bash
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=80 writer proxy
```

Caddy 自动申请并续期证书。writer 仅在容器网络监听，持久化数据在 writer_data 卷，证书在 caddy_data 卷。不要执行 docker compose down -v。若申请失败，请先检查 DNS 与外部端口可达性。

## 3. 方案 B · 已有 HTTPS 反向代理

安装 Node.js 22.22.x，使用 node -v 和 command -v node 检查版本及绝对路径。服务端使用内置 SQLite 与已随仓库提供的依赖，无需安装桌面依赖。示例使用 systemd。使用全新目录，已有部署请保留服务账号、数据路径和密钥。

```bash
node -v
command -v node
id bai-writer || sudo useradd --system --home-dir /var/lib/bai-writer --shell /usr/sbin/nologin bai-writer
sudo install -d /opt/bai-writer
sudo cp -r server web skills /opt/bai-writer/
sudo cp deploy/bai-writer.service /etc/systemd/system/
sudoedit /etc/systemd/system/bai-writer.service
```

将 ExecStart 的 Node 路径改为上面的绝对路径，必须允许服务账号执行。将 PUBLIC_URL 改为 https:// 加自己的域名，不加尾斜线。服务工作目录为 /var/lib/bai-writer，数据在其 data 子目录。默认只监听 127.0.0.1:8787。

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bai-writer
sudo systemctl status bai-writer --no-pager
curl -fsS http://127.0.0.1:8787/ -o /dev/null
```

在已有站点设置中申请证书，开启 HTTPS，把整个根路径反代至 http://127.0.0.1:8787，保留 Authorization 头。以下片段放入该域名的 HTTPS server 块，已有 location / 时合并，不要重复配置。

```nginx
client_max_body_size 8m;
location / {
  proxy_pass http://127.0.0.1:8787;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_read_timeout 200s;
  proxy_buffering off;
}
```

执行 sudo nginx -t 成功后再 sudo systemctl reload nginx。deploy/writer.conf 包含登录限流示例，使用前替换示例域名和证书路径。站点默认开放注册，如只供内部使用，可在完成注册后从网关限制 /api/register。

## 4. 验收

```bash
DOMAIN=$(sed -n 's/^DOMAIN=//p' .env)
curl -fsS "https://$DOMAIN/" -o /dev/null
curl -sS -o /dev/null -w '%{http_code}\n' "https://$DOMAIN/api/items"
curl -fsS "https://$DOMAIN/api/skills/bai-writer/SKILL.md" | head -n 4
```

匿名访问 items 应返回 401。打开网页注册，写入一章测试内容后刷新，再从设置复制站点，使用另一台设备登录检查同步。测试分享只选一章，用无痕窗口访问后撤销。若出现 502，检查容器日志或 journalctl -u bai-writer -n 100；出现 413，请检查代理请求体限制；AI 流式输出停顿时检查缓冲与超时。

## 5. 备份、更新和恢复

备份包含密码摘要和加密主密钥，请离线保护，切勿放进仓库或网站目录。保留原始卷与目录名。不要让多个进程同时使用同一数据库。

```bash
# 方案 A，记录当前提交，停止写入后复制完整目录
git rev-parse HEAD
BACKUP="$HOME/bai-writer-$(date +%Y%m%d-%H%M%S)"
mkdir -m 700 "$BACKUP"
docker compose stop writer
docker compose cp writer:/var/lib/bai-writer/data "$BACKUP/"
docker compose start writer
test -s "$BACKUP/data/ink.db"
git pull --ff-only
docker compose up -d --build
docker compose ps
```

方案 B 先停服务，再将 /var/lib/bai-writer/data 和 /opt/bai-writer 复制到受保护的新目录，保留所有权。更新代码后重复方案 B 的复制并重启服务。

回滚时先停服务，另存故障现场，使用 git switch --detach 加上更新前记录的提交号恢复代码。若数据库也需回退，先在独立目录或新卷验证备份再切换。方案 A 可用单独项目名 docker compose -p writer-restore create writer 创建空卷，使用 docker compose -p writer-restore cp "$BACKUP/data/." writer:/var/lib/bai-writer/data/ 还原，确保文件归容器 node 用户所有，停用原代理后用同一项目名启动。方案 B 恢复完整 data 目录并检查服务账户权限。最后重复第 4 节。恢复旧备份会丢失备份后的写入。
