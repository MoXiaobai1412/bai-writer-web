"""bai-writer browser login and site-bound API client. Python 3.9+."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def protect(data, decrypt=False):
    if os.name != "nt":
        return data

    class Blob(ctypes.Structure):
        _fields_ = [("length", ctypes.c_uint32), ("ptr", ctypes.c_void_p)]

    api = ctypes.windll.crypt32
    fn = api.CryptUnprotectData if decrypt else api.CryptProtectData
    buf = ctypes.create_string_buffer(data)
    src, dest = Blob(len(data), ctypes.addressof(buf)), Blob()
    if not fn(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(dest)):
        raise RuntimeError("无法使用 Windows 用户凭据，请检查运行账号")
    try:
        return ctypes.string_at(dest.ptr, dest.length)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dest.ptr))


def save(path, data):
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(protect(data))
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def call(path, method="GET", body=None, key=None):
    if not path.startswith("/api/") or "\\" in path or "#" in path:
        raise ValueError("仅允许本站 /api/ 路径")
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    payload = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(site + path, payload, headers, method=method)
    with urllib.request.build_opener(NoRedirect).open(req, timeout=180 if key else 15) as res:
        return json.loads(res.read() or b"null")


def main(args):
    global site
    site = Path(__file__).with_name("site.txt").read_text("utf-8-sig").strip().rstrip("/")
    url = urllib.parse.urlsplit(site)
    local = url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1", "::1")
    if (not local and url.scheme != "https") or not url.hostname or "@" in site or "\\" in site or site != url.scheme + "://" + url.netloc:
        raise ValueError("请在 site.txt 中设置 HTTPS 站点根地址")
    home = Path.home() / ".bai-writer"
    home.mkdir(mode=0o700, exist_ok=True)
    cred = home / (hashlib.sha256(site.encode()).hexdigest() + ".key")
    pending = cred.with_suffix(".pending")
    if args[:1] in (["login"], ["finish"]):
        if args[0] == "login":
            grant = call("/api/agent/bind/start", "POST", {})
            save(pending, json.dumps(grant).encode())
            link = site + "/?v=3.28.0#skill-bind=" + grant["code"]
            print("请核对授权编号", grant["code"][-8:], link, flush=True)
            if "--no-browser" not in args:
                webbrowser.open(link)
            if "--start-only" in args:
                return
        else:
            grant = json.loads(protect(pending.read_bytes(), True))
        for _ in range(150):
            response = call("/api/agent/bind/poll", "POST", grant)
            if not response.get("pending"):
                save(cred, response["key"].encode())
                pending.unlink(missing_ok=True)
                break
            time.sleep(2)
        else:
            raise RuntimeError("授权超时，请重新运行 login")
        args = ["status"]
    if not cred.exists():
        raise RuntimeError("尚未绑定，请运行 client.py login")
    key = protect(cred.read_bytes(), True).decode()
    if args == ["status"]:
        data = call("/api/agent/status", key=key)
        print(site, data["service"], data["scope"], "可写" if data["canWrite"] else "只读")
    elif len(args) == 3 and args[0] == "request" and args[1] in ("GET", "POST", "PUT", "DELETE"):
        body = None if args[1] == "GET" else json.load(sys.stdin.buffer)
        print(json.dumps(call(args[2], args[1], body, key), ensure_ascii=False))
    else:
        raise ValueError("client.py login | finish | status | request METHOD /api/...")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        main(sys.argv[1:])
    except urllib.error.HTTPError as exc:
        print("HTTP", exc.code, {401: "请重新运行 login", 403: "权限不足", 410: "授权已失效，请重新运行 login"}.get(exc.code, "请求失败"))
        sys.exit(1)
    except (OSError, ValueError, RuntimeError, KeyError) as exc:
        print(str(exc) if isinstance(exc, RuntimeError) else "请检查站点、网络、用户目录权限或输入格式", type(exc).__name__)
        sys.exit(1)
