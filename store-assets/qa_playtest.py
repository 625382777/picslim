"""Zero-traffic headless Edge CDP QA for PicSlim (local 127.0.0.1 only, --no-proxy-server)."""
import http.client
import http.server
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cdp_lib import (  # noqa: E402
    EDGE_EXE,
    MinimalCDPClient,
    ThreadingTCPServer,
    get_free_port,
    wait_for,
)

SAVE_KEYS = "['CapacitorStorage.picslim_state_v1','picslim_state_v1']"
READ_SAVE = f"(() => {{ for (const k of {SAVE_KEYS}) {{ const v = localStorage.getItem(k); if (v) return v; }} return null; }})()"


def click(cdp: MinimalCDPClient, selector: str) -> None:
    ok = cdp.eval_js(
        f"(() => {{ const el = document.querySelector({json.dumps(selector)}); if (!el) return false; el.click(); return true; }})()"
    )
    assert ok, f"Element not found: {selector}"
    time.sleep(0.1)


def save(cdp: MinimalCDPClient) -> dict:
    raw = cdp.eval_js(READ_SAVE)
    return json.loads(raw) if raw else {}


def audit_prod_bundle(app_root: pathlib.Path) -> None:
    pat = re.compile(
        r"(qa_mock|applyShowcase|applyStoreScreenshot|window\.location\.search|\?qa=|\?shot=|isQaMock|VITE_QA_BUILD)",
        re.I,
    )
    for sub in ("dist/assets", "ios/App/App/public/assets"):
        assets_dir = app_root / sub
        js_files = list(assets_dir.glob("*.js"))
        assert js_files, f"No built JS found under {assets_dir}"
        for jf in js_files:
            txt = jf.read_text(encoding="utf-8", errors="ignore")
            m = pat.search(txt)
            assert not m, f"Hidden/QA marker {m.group(0)!r} found in production bundle {sub}/{jf.name}"
    print("[PASS] 0 Production bundles dist/ & ios/public/ clean of hidden/QA flags")


def attach_edge(cdp_port: int) -> MinimalCDPClient:
    ws_url = None
    for _ in range(60):
        try:
            conn = http.client.HTTPConnection("127.0.0.1", cdp_port, timeout=2)
            conn.request("GET", "/json/list")
            targets = json.loads(conn.getresponse().read().decode("utf-8"))
            conn.close()
            ws = next((t["webSocketDebuggerUrl"] for t in targets if t.get("type") == "page"), None)
            if ws:
                ws_url = ws
                break
        except Exception:
            pass
        time.sleep(0.15)
    assert ws_url, "Could not attach to Edge"
    cdp = MinimalCDPClient(ws_url)
    cdp.call("Page.enable")
    cdp.call("Runtime.enable")
    cdp.call("Network.enable")
    return cdp


def run() -> int:
    app_root = pathlib.Path(__file__).resolve().parent.parent
    audit_prod_bundle(app_root)

    prod_dist = str(app_root / "dist")
    qa_dist = tempfile.mkdtemp(prefix="ps_dist_qa_")
    subprocess.run(
        ["npx.cmd", "vite", "build", "--outDir", qa_dist],
        cwd=str(app_root),
        env={**os.environ, "VITE_QA_BUILD": "1"},
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )

    class DirHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, directory=prod_dist, **kw):
            super().__init__(*a, directory=directory, **kw)

        def log_message(self, format: str, *args) -> None:
            pass

    prod_srv = ThreadingTCPServer(("127.0.0.1", 0), lambda *a, **kw: DirHandler(*a, directory=prod_dist, **kw))
    qa_srv = ThreadingTCPServer(("127.0.0.1", 0), lambda *a, **kw: DirHandler(*a, directory=qa_dist, **kw))
    threading.Thread(target=prod_srv.serve_forever, daemon=True).start()
    threading.Thread(target=qa_srv.serve_forever, daemon=True).start()
    prod_port = prod_srv.server_address[1]
    qa_port = qa_srv.server_address[1]

    cdp_port = get_free_port()
    profile = tempfile.mkdtemp(prefix="ps_qa_")
    edge = subprocess.Popen(
        [
            EDGE_EXE,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--no-proxy-server",
            "--lang=en-US",
            f"--remote-debugging-port={cdp_port}",
            "--remote-allow-origins=*",
            f"--user-data-dir={profile}",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    cdp = None
    try:
        cdp = attach_edge(cdp_port)
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 393, "height": 852, "deviceScaleFactor": 2, "mobile": True})

        # 1. Production dist boot
        cdp.call("Page.navigate", {"url": f"http://127.0.0.1:{prod_port}/index.html"})
        wait_for(cdp, "document.querySelectorAll('.photo-pill').length === 3", desc="prod boot 3 samples")
        prod_txt = cdp.eval_js("document.body.innerText")
        assert "Golden_Gate_Sunset.jpg" in prod_txt and "Target KB Reached" in prod_txt
        assert not cdp.exceptions and not cdp.console_errors, f"Prod errors: {cdp.exceptions} {cdp.console_errors}"
        print("[PASS] 1 Production dist/ boots cleanly with 3 sample photos & live Target-KB compression")

        # 2. Clean QA boot + Trilingual cycle
        cdp.call("Page.navigate", {"url": f"http://127.0.0.1:{qa_port}/index.html?qa=1"})
        wait_for(cdp, "Boolean(document.querySelector('#btn-lang'))", desc="qa boot")
        cdp.eval_js("localStorage.clear()")
        cdp.call("Page.reload")
        wait_for(cdp, "document.querySelectorAll('.photo-pill').length === 3", desc="qa clean boot")

        click(cdp, "#btn-lang")
        wait_for(cdp, "document.body.innerText.includes('二分搜索指定 KB 智能压缩')", desc="zh-Hans")
        zh_s = cdp.eval_js("document.body.innerText")
        assert "undefined" not in zh_s and "NaN" not in zh_s
        click(cdp, "#btn-lang")
        wait_for(cdp, "document.body.innerText.includes('二分搜尋指定 KB 智慧壓縮')", desc="zh-Hant")
        zh_t = cdp.eval_js("document.body.innerText")
        assert "undefined" not in zh_t and "NaN" not in zh_t
        click(cdp, "#btn-lang")
        wait_for(cdp, "document.body.innerText.includes('Binary-Search Target-KB Compressor')", desc="back to en")
        print("[PASS] 2 Trilingual toggle (en -> zh-Hans -> zh-Hant -> en) clean")

        # 3. Free Target-KB compress & Export to Vault + Comparison toggle
        click(cdp, "#btn-cmp-toggle")
        wait_for(cdp, "Boolean(document.querySelector('#btn-toggle-before-after'))", desc="toggle compare")
        click(cdp, "#btn-toggle-before-after")
        click(cdp, "#btn-export-result")
        wait_for(cdp, "Number((JSON.parse(localStorage.getItem('CapacitorStorage.picslim_state_v1') || '{}').freeExportsUsed) || 0) >= 1", desc="free compress export")
        assert save(cdp)["vault"][0]["outputName"].endswith(".jpg")
        print("[PASS] 3 Free Target-KB compression & visual comparison exports to Vault")

        # 4. Convert & Resize tab (1080px Social + PNG)
        click(cdp, "#tab-convert")
        wait_for(cdp, "Boolean(document.querySelector('#btn-convert-apply'))", desc="convert tab")
        click(cdp, "[data-conv-fmt='png']")
        click(cdp, "[data-preset='social1080']")
        click(cdp, "#btn-convert-apply")
        wait_for(cdp, "Number((JSON.parse(localStorage.getItem('CapacitorStorage.picslim_state_v1') || '{}').freeExportsUsed) || 0) >= 2", desc="convert export")
        assert save(cdp)["vault"][0]["outputName"].endswith(".png")

        # 5. EXIF Privacy tab: Inspect GPS + 1-tap Strip 100% GPS & EXIF
        click(cdp, "#tab-exif")
        wait_for(cdp, "document.body.innerText.includes('37.8199')", desc="gps detected")
        click(cdp, "#btn-strip-exif")
        wait_for(cdp, "document.body.innerText.includes('100% Privacy Clean')", desc="exif stripped")
        print("[PASS] 4 Convert/Resize & 1-tap GPS/EXIF Privacy Stripper verified")

        # 6. Pro gate (<100 KB / Batch) -> Paywall ($1.99 + Restore) -> Unlock -> Batch .ZIP -> Vault
        click(cdp, "#tab-compress")
        click(cdp, "[data-kb='100']")
        wait_for(cdp, "Boolean(document.querySelector('#btn-buy-pro'))", desc="pro gate modal")
        pro_txt = cdp.eval_js("document.querySelector('.sheet-panel').innerText")
        assert "$1.99" in pro_txt and cdp.eval_js("Boolean(document.querySelector('#btn-restore-pro'))")
        click(cdp, "#btn-buy-pro")
        wait_for(cdp, "Boolean((JSON.parse(localStorage.getItem('CapacitorStorage.picslim_state_v1') || '{}')).isPro)", desc="pro unlocked")
        click(cdp, "#btn-compress-batch")
        time.sleep(0.35)
        click(cdp, "#btn-export-zip")
        wait_for(cdp, "(JSON.parse(localStorage.getItem('CapacitorStorage.picslim_state_v1') || '{}').vault || []).some(v => v.outputName.endsWith('.zip'))", desc="zip exported")

        click(cdp, "#tab-vault")
        wait_for(cdp, "document.querySelectorAll('.vault-card').length >= 4", desc="vault populated")
        assert not cdp.exceptions and not cdp.console_errors, f"QA errors: {cdp.exceptions} {cdp.console_errors}"
        print("[PASS] 5 StoreKit QA unlock ($1.99), Batch Compress, .ZIP Export & Vault verified (0 console errors)")
        return 0
    finally:
        if cdp:
            try:
                cdp.close()
            except Exception:
                pass
        edge.terminate()
        try:
            edge.wait(timeout=5)
        except Exception:
            edge.kill()
        prod_srv.shutdown()
        prod_srv.server_close()
        qa_srv.shutdown()
        qa_srv.server_close()
        shutil.rmtree(profile, ignore_errors=True)
        shutil.rmtree(qa_dist, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(run())
