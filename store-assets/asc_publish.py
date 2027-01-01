"""App Store Connect bundle registrar, configurator, $1.99 IAP manager, and staggered submitter
for Photo Compressor - PicSlim (com.luckstone.picslim).

Usage:
  python store-assets/asc_publish.py --register-bundle-id
  python store-assets/asc_publish.py --status
  python store-assets/asc_publish.py --configure
  python store-assets/asc_publish.py --upload-build-only
  python store-assets/asc_publish.py --attach-build-only
  python store-assets/asc_publish.py --submit-only
"""

import argparse
import hashlib
import http.client
import json
import pathlib
import subprocess
import time
import urllib.error
import urllib.request

import jwt

ISSUER_ID = "dbdf1261-06d5-45bf-83bd-c7d8e3f28147"
KEY_ID = "3UDPNPL2B8"
KEY_PATH = pathlib.Path(r"D:\IOS\AuthKey_3UDPNPL2B8.p8")
BASE_URL = "https://api.appstoreconnect.apple.com"

BUNDLE_ID = "com.luckstone.picslim"
BUNDLE_ID_NAME = "PicSlim Photo Compressor"
PRO_PRODUCT_ID = "com.luckstone.picslim.pro"
OPAL_RUSH_VER_ID = "c21135cc-dab4-4064-802b-11e2b35ac687"
ASSET_ROOT = pathlib.Path(__file__).resolve().parent / "app-store"
IPHONE_DIR = ASSET_ROOT / "1_拖进_带灵动岛的iPhone(中等显示屏)"
IPAD_DIR = ASSET_ROOT / "2_拖进_iPad_13英寸显示屏"
IAP_SHOT = ASSET_ROOT / "iap-pro-review.png"

ALLOWED_LOCALES = {"en-US", "zh-Hans", "zh-Hant"}
SUPPORT_URL = "https://625382777.github.io/picslim/"
MARKETING_URL = "https://625382777.github.io/picslim/"
PRIVACY_URL = "https://625382777.github.io/picslim/privacy-policy.html"
COPYRIGHT = "2026 LuckStone Interactive"

EU_TERRITORIES = {
    "AUT", "BEL", "BGR", "CYP", "CZE", "DEU", "DNK", "ESP", "EST",
    "FIN", "FRA", "GRC", "HRV", "HUN", "IRL", "ITA", "LTU", "LUX",
    "LVA", "MLT", "NLD", "POL", "PRT", "ROU", "SVK", "SVN", "SWE",
}

APP_INFO_LOCS = {
    "en-US": {
        "name": "Photo Compressor - PicSlim",
        "subtitle": "Shrink KB, HEIC & EXIF Clean",
        "privacyPolicyUrl": PRIVACY_URL,
    },
    "zh-Hans": {
        "name": "图片压缩与去EXIF - PicSlim",
        "subtitle": "指定KB压缩、HEIC转换与抹除GPS",
        "privacyPolicyUrl": PRIVACY_URL,
    },
    "zh-Hant": {
        "name": "圖片壓縮與去EXIF - PicSlim",
        "subtitle": "指定KB壓縮、HEIC轉JPG與去GPS",
        "privacyPolicyUrl": PRIVACY_URL,
    },
}

VER_LOCS = {
    "en-US": {
        "keywords": "photo,compressor,resize,kb,heic,jpg,png,webp,exif,gps,privacy,batch,shrink,zip",
        "promotionalText": (
            "100% offline photo compressor. Shrink photos to an exact KB target (100/200/500 KB), "
            "convert HEIC/WebP/PNG/JPG, resize pixels, and strip 100% GPS & EXIF privacy tags."
        ),
        "description": """Compress photos to an exact KB limit, convert HEIC/WebP/PNG/JPG, resize pixels, and strip hidden GPS & EXIF metadata — 100% offline on your iPhone and iPad with zero uploads and zero subscriptions.

CORE OFFLINE TOOLS (FREE TO TRY)
• Binary-Search Target-KB Compressor: Need a photo under 200 KB, 500 KB, or 1 MB for visas, job portals, or forms? PicSlim binary-searches quality and smart resolution to hit your exact KB ceiling with maximum clarity and live side-by-side comparison.
• Format Converter & Pixel Resizer: Decode HEIC, HEIF, WebP, PNG, and JPG locally via native ImageIO, resize with aspect-ratio lock or quick presets (1920px HD, 1080px Social, 800x600 Web, 600px Passport), and export clean files.
• 1-Tap EXIF & GPS Privacy Stripper: Inspect embedded camera model, lens, timestamp, and GPS coordinates, then remove 100% of tracking metadata before sharing.
• Try 3 Free Clean Exports: Export up to 3 unwatermarked compressed, converted, or EXIF-cleaned photos free.

OPTIONAL PICSLIM STUDIO PRO ($1.99 ONE-TIME PURCHASE)
• Unlimited Exports & Offline Vault: Save and export unlimited compressed photos with zero watermarks or recurring fees.
• Batch Compress & Convert (Up to 30 Photos): Shrink or resize an entire album batch in one tap.
• Custom Exact-KB Slider (20–5000 KB) & < 100 KB Mode: Dial in any custom size limit for strict upload portals.
• Batch .ZIP Packaging: Bundle all compressed or converted photos into a single .zip archive ready to share.""",
    },
    "zh-Hans": {
        "keywords": "图片压缩,指定KB,证件照压缩,HEIC转JPG,裁剪尺寸,去EXIF,去除GPS定位,批量压缩,WebP,离线压缩",
        "promotionalText": "纯离线不上传原图！支持二分搜索精确压缩至指定KB（100/200/500KB）、HEIC/WebP/PNG互转缩放、一键抹除GPS与EXIF相机隐私。",
        "description": """全程 100% 在手机本地离线压缩图片体积、转换格式并彻底抹除隐私标签！无需登录、不上传任何私人照片至云端、无按月订阅扣费。

四大核心离线工具（免费可体验 3 次完整无水印导出）
• 指定 KB 智能压缩：报名考试、签证或表单限制必须小于 200 KB / 500 KB / 1 MB？采用二分搜索画质与分辨率缩放，精准压至目标 KB 以内并保留最高清晰度，支持压缩前后高清对比。
• 离线格式互转与像素调整：本地原生解码 HEIC / HEIF / WebP / PNG / JPG，支持锁定宽高比自定义像素，内置 1920px 高清、1080px 社交、800x600 网页及 600px 证件照快捷预设。
• 一键抹除 GPS 与 EXIF 隐私：实时透视原图内嵌的相机型号、拍摄时间与 GPS 经纬度坐标，一键重新编码彻底清空全部定位与设备标签。
• 本地成果文件库：离线保存导出图片记录，随时存入系统相册或分享。

可选升级 PicSlim 专业版（$1.99 一次性买断，无任何订阅费）
• 解锁无限次无水印导出与本地文件库无限保存。
• 一次批量压缩或转换最多 30 张照片，并支持一键打包导出 .ZIP 压缩包。
• 解锁自定义精确 KB 滑块 (20–5000 KB) 与 100 KB 以下极限瘦身模式。""",
    },
    "zh-Hant": {
        "keywords": "圖片壓縮,指定KB,證件照壓縮,HEIC轉JPG,尺寸調整,去EXIF,清除GPS定位,批次壓縮,WebP,離線工具",
        "promotionalText": "100% 離線不上傳任何相片！支援二分搜尋精確壓縮至指定KB、HEIC/WebP/PNG 互轉縮放、一鍵清除 GPS 定位與 EXIF 相機隱私。",
        "description": """全程 100% 於手機本機離線壓縮圖片大小、轉換格式並徹底清除隱私標籤！免登入、絕不上傳私人相片至雲端、無任何訂閱月費。

四大核心離線功能（免費提供 3 次完整無浮水印匯出）
• 指定 KB 智慧壓縮：線上報名或表單規定需小於 200 KB / 500 KB / 1 MB？採用二分搜尋演算法精確調整畫質與解析度，維持高畫質並提供即時對比預覽。
• 離線格式轉換與像素調整：原生解碼 HEIC / HEIF / WebP / PNG / JPG，支援鎖定長寬比自訂像素及 1920px、1080px、800x600 與 600px 證件照預設。
• 一鍵清除 GPS 與 EXIF 隱私：檢視相片內嵌的相機型號、拍攝時間與 GPS 座標警示，一鍵匯出零中繼資料的純淨圖檔。
• 本機離線檔案庫：安全保存歷次壓縮成果，隨時儲存至相簿或分享。

選購升級 PicSlim 專業版（$1.99 一次性永久買斷，絕無訂閱扣款）
• 無限次無浮水印匯出與無限檔案庫儲存。
• 一次批次壓縮或轉換最多 30 張相片，支援打包產生 .ZIP 壓縮檔。
• 解鎖自訂精確 KB 滑桿 (20–5000 KB) 與 100 KB 以下極限壓縮模式。""",
    },
}

IAP_LOCS = {
    "en-US": {
        "name": "PicSlim Studio Pro",
        "description": "Unlimited exports, batch 30 photos, custom KB & .ZIP",
    },
    "zh-Hans": {
        "name": "PicSlim 专业版",
        "description": "解锁无限次导出、30张批量压缩、自定义KB与ZIP打包",
    },
    "zh-Hant": {
        "name": "PicSlim 專業版",
        "description": "解鎖無限匯出、30張批次壓縮、自訂KB與ZIP打包",
    },
}

REVIEW_NOTES = """Hello App Review Team,

Thank you for reviewing Photo Compressor - PicSlim (v1.0.0) by LuckStone Interactive.

1. Purpose & Privacy:
PicSlim is a 100% offline photo compressor, format converter, pixel resizer, and EXIF/GPS privacy stripper (ages 4+). All image decoding (ImageIO/CoreGraphics), binary-search target-KB compression, EXIF/GPS inspection/removal, and .ZIP packaging run strictly on-device with zero servers or sign-in.

2. Free Utility Testing:
- On launch, PicSlim preloads 3 sample high-resolution photos with synthetic camera & GPS EXIF tags so reviewers can test immediately without importing personal photos (plus a multi-photo picker supporting HEIC, HEIF, WebP, PNG, and JPG).
- Free users can test binary-search Target-KB compression (200 KB / 500 KB / 1 MB) with live side-by-side/toggle comparison, Format Convert & Resize, and 1-tap EXIF & GPS metadata stripping (3 free unwatermarked exports included).

3. In-App Purchase Testing Guide (com.luckstone.picslim.pro - $1.99 One-Time Non-Consumable):
- Tap the gold "✨ Pro" pill at top-right (or tap "< 100 KB", drag the Custom KB slider, tap "Batch Compress All", or trigger a 4th export) to open the StoreKit 2 paywall.
- Complete sandbox purchase ("Unlock Forever · $1.99") or tap "Restore Purchase" to unlock unlimited exports, batch processing up to 30 photos, custom 20–5000 KB targets, and .ZIP archive downloads.

Thank you!"""

for _loc, _attrs in APP_INFO_LOCS.items():
    assert len(_attrs["name"]) <= 30 and len(_attrs["subtitle"]) <= 30, f"AppInfo len {_loc}"
for _loc, _attrs in VER_LOCS.items():
    assert len(_attrs["keywords"]) <= 100 and len(_attrs["promotionalText"]) <= 170, f"Ver len {_loc}"
    assert "<" not in _attrs["description"] and ">" not in _attrs["description"], f"Angle bracket in {_loc}"
for _loc, _attrs in IAP_LOCS.items():
    assert len(_attrs["name"]) <= 30 and len(_attrs["description"]) <= 55, f"IAP len {_loc}"


def make_token() -> str:
    now = int(time.time())
    private_key = KEY_PATH.read_text(encoding="utf-8")
    token = jwt.encode(
        {"iss": ISSUER_ID, "iat": now - 60, "exp": now + 900, "aud": "appstoreconnect-v1"},
        private_key,
        algorithm="ES256",
        headers={"kid": KEY_ID, "typ": "JWT"},
    )
    return token.decode("utf-8") if isinstance(token, bytes) else token


def asc_req(method: str, path: str, token: str, body: dict | None = None, allow_codes: tuple[int, ...] = ()) -> tuple[int, dict]:
    url = path if path.startswith("http") else f"{BASE_URL}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    for attempt in range(3):
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            if exc.code in allow_codes:
                try:
                    return exc.code, json.loads(err_body)
                except Exception:
                    return exc.code, {"raw": err_body}
            if exc.code >= 500 and attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(f"HTTP {exc.code} on {method} {url}: {err_body}") from exc
        except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException):
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
    raise RuntimeError(f"Exhausted retries on {method} {url}")


def register_bundle_id(token: str) -> str:
    _, ex = asc_req("GET", f"/v1/bundleIds?filter[identifier]={BUNDLE_ID}", token)
    if ex.get("data"):
        bid = ex["data"][0]["id"]
        print(f"BUNDLE_ID_ALREADY_EXISTS: {BUNDLE_ID} (id={bid})")
        return bid
    _, res = asc_req(
        "POST",
        "/v1/bundleIds",
        token,
        {
            "data": {
                "type": "bundleIds",
                "attributes": {
                    "identifier": BUNDLE_ID,
                    "name": BUNDLE_ID_NAME,
                    "platform": "IOS",
                },
            }
        },
    )
    bid = res["data"]["id"]
    asc_req(
        "POST",
        "/v1/bundleIdCapabilities",
        token,
        {
            "data": {
                "type": "bundleIdCapabilities",
                "attributes": {"capabilityType": "IN_APP_PURCHASE"},
                "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bid}}},
            }
        },
        allow_codes=(409,),
    )
    print(f"REGISTERED_BUNDLE_ID: {BUNDLE_ID} (id={bid})")
    return bid


def find_app_and_version(token: str) -> tuple[dict, dict]:
    _, apps = asc_req("GET", f"/v1/apps?filter[bundleId]={BUNDLE_ID}", token)
    if not apps.get("data"):
        raise SystemExit(f"APP_NOT_FOUND: Create App '{BUNDLE_ID}' in App Store Connect first.")
    app = apps["data"][0]
    _, vers = asc_req("GET", f"/v1/apps/{app['id']}/appStoreVersions?filter[platform]=IOS&limit=10", token)
    return app, vers["data"][0]


def upload_screenshots(token: str, vloc_id: str, display_type: str, folder: pathlib.Path) -> None:
    pngs = sorted(folder.glob("*.png"))
    assert len(pngs) == 5, f"Expected 5 PNGs in {folder}"
    _, sets = asc_req("GET", f"/v1/appStoreVersionLocalizations/{vloc_id}/appScreenshotSets?include=appScreenshots", token)
    sset_id = None
    existing_shots = []
    for ss in sets.get("data", []):
        if ss["attributes"].get("screenshotDisplayType") == display_type:
            sset_id = ss["id"]
            ids = {x["id"] for x in ss.get("relationships", {}).get("appScreenshots", {}).get("data", [])}
            existing_shots = [i for i in sets.get("included", []) if i.get("type") == "appScreenshots" and i["id"] in ids]
            break
    if not sset_id:
        _, created = asc_req(
            "POST",
            "/v1/appScreenshotSets",
            token,
            {
                "data": {
                    "type": "appScreenshotSets",
                    "attributes": {"screenshotDisplayType": display_type},
                    "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": vloc_id}}},
                }
            },
        )
        sset_id = created["data"]["id"]
    if len([s for s in existing_shots if (s.get("attributes", {}).get("assetDeliveryState") or {}).get("state") == "COMPLETE"]) == 5:
        print(f"Screenshot set {display_type} already complete")
        return
    for s in existing_shots:
        asc_req("DELETE", f"/v1/appScreenshots/{s['id']}", token, allow_codes=(404,))
    for png in pngs:
        raw = png.read_bytes()
        md5_hex = hashlib.md5(raw).hexdigest()
        _, res = asc_req(
            "POST",
            "/v1/appScreenshots",
            token,
            {
                "data": {
                    "type": "appScreenshots",
                    "attributes": {"fileName": png.name, "fileSize": len(raw)},
                    "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": sset_id}}},
                }
            },
        )
        sid = res["data"]["id"]
        for op in res["data"]["attributes"]["uploadOperations"]:
            chunk = raw[op["offset"] : op["offset"] + op["length"]]
            headers = {h["name"]: h["value"] for h in op["requestHeaders"]}
            with urllib.request.urlopen(urllib.request.Request(op["url"], data=chunk, method=op["method"], headers=headers), timeout=60) as r:
                assert r.status in (200, 201, 204)
        asc_req("PATCH", f"/v1/appScreenshots/{sid}", token, {"data": {"type": "appScreenshots", "id": sid, "attributes": {"uploaded": True, "sourceFileChecksum": md5_hex}}})
        print(f"Uploaded {display_type}: {png.name}")


def configure_iap(token: str, app_id: str, exclude_eu: bool = False) -> str:
    _, existing = asc_req("GET", f"/v1/apps/{app_id}/inAppPurchasesV2?filter[productId]={PRO_PRODUCT_ID}", token)
    if existing.get("data"):
        iap_id = existing["data"][0]["id"]
    else:
        _, created = asc_req(
            "POST",
            "/v2/inAppPurchases",
            token,
            {
                "data": {
                    "type": "inAppPurchases",
                    "attributes": {
                        "name": "PicSlim Studio Pro",
                        "productId": PRO_PRODUCT_ID,
                        "inAppPurchaseType": "NON_CONSUMABLE",
                        "familySharable": True,
                        "reviewNote": "Tap '✨ Pro' at top-right (or '< 100 KB' / 'Batch Compress All') to open the StoreKit 2 paywall.",
                    },
                    "relationships": {"app": {"data": {"type": "apps", "id": app_id}}},
                }
            },
        )
        iap_id = created["data"]["id"]
    print(f"IAP id={iap_id}")

    _, locs = asc_req("GET", f"/v2/inAppPurchases/{iap_id}/inAppPurchaseLocalizations", token)
    by_loc = {x["attributes"]["locale"]: x["id"] for x in locs.get("data", [])}
    for locale, attrs in IAP_LOCS.items():
        if locale in by_loc:
            asc_req("PATCH", f"/v1/inAppPurchaseLocalizations/{by_loc[locale]}", token, {"data": {"type": "inAppPurchaseLocalizations", "id": by_loc[locale], "attributes": attrs}})
        else:
            asc_req("POST", "/v1/inAppPurchaseLocalizations", token, {"data": {"type": "inAppPurchaseLocalizations", "attributes": {"locale": locale, **attrs}, "relationships": {"inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": iap_id}}}}})

    sc, sched = asc_req("GET", f"/v2/inAppPurchases/{iap_id}/iapPriceSchedule?include=manualPrices", token, allow_codes=(404,))
    if not (sc == 200 and sched.get("data") and sched.get("included")):
        url = f"/v2/inAppPurchases/{iap_id}/pricePoints?filter[territory]=USA&limit=200"
        pp = None
        while url and not pp:
            _, page = asc_req("GET", url, token)
            pp = next((p for p in page.get("data", []) if str(p["attributes"].get("customerPrice")) in ("1.99", "1.990")), None)
            url = (page.get("links") or {}).get("next")
        assert pp, "USA $1.99 price point not found"
        asc_req(
            "POST",
            "/v1/inAppPurchasePriceSchedules",
            token,
            {
                "data": {
                    "type": "inAppPurchasePriceSchedules",
                    "relationships": {
                        "inAppPurchase": {"data": {"type": "inAppPurchases", "id": iap_id}},
                        "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
                        "manualPrices": {"data": [{"type": "inAppPurchasePrices", "id": "${p1}"}]},
                    },
                },
                "included": [
                    {
                        "type": "inAppPurchasePrices",
                        "id": "${p1}",
                        "attributes": {"startDate": None},
                        "relationships": {
                            "inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": iap_id}},
                            "inAppPurchasePricePoint": {"data": {"type": "inAppPurchasePricePoints", "id": pp["id"]}},
                        },
                    }
                ],
            },
        )
        print("Configured IAP $1.99 price schedule")

    _, terrs = asc_req("GET", "/v1/territories?limit=200", token)
    chosen = [t["id"] for t in terrs["data"] if t["id"] != "CHN" and (not exclude_eu or t["id"] not in EU_TERRITORIES)]
    sc_av, _ = asc_req("GET", f"/v2/inAppPurchases/{iap_id}/inAppPurchaseAvailability", token, allow_codes=(404,))
    if sc_av == 404 or exclude_eu:
        asc_req(
            "POST",
            "/v1/inAppPurchaseAvailabilities",
            token,
            {
                "data": {
                    "type": "inAppPurchaseAvailabilities",
                    "attributes": {"availableInNewTerritories": False},
                    "relationships": {
                        "inAppPurchase": {"data": {"type": "inAppPurchases", "id": iap_id}},
                        "availableTerritories": {"data": [{"type": "territories", "id": tid} for tid in chosen]},
                    },
                }
            },
        )
        print(f"Configured IAP territories ({len(chosen)})")

    sc_sh, ex_sh = asc_req("GET", f"/v2/inAppPurchases/{iap_id}/appStoreReviewScreenshot", token, allow_codes=(404,))
    if not (sc_sh == 200 and ex_sh.get("data") and (ex_sh["data"]["attributes"].get("assetDeliveryState") or {}).get("state") == "COMPLETE"):
        raw = IAP_SHOT.read_bytes()
        md5_hex = hashlib.md5(raw).hexdigest()
        _, res = asc_req(
            "POST",
            "/v1/inAppPurchaseAppStoreReviewScreenshots",
            token,
            {"data": {"type": "inAppPurchaseAppStoreReviewScreenshots", "attributes": {"fileName": IAP_SHOT.name, "fileSize": len(raw)}, "relationships": {"inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": iap_id}}}}},
        )
        sid = res["data"]["id"]
        for op in res["data"]["attributes"]["uploadOperations"]:
            chunk = raw[op["offset"] : op["offset"] + op["length"]]
            headers = {h["name"]: h["value"] for h in op["requestHeaders"]}
            with urllib.request.urlopen(urllib.request.Request(op["url"], data=chunk, method=op["method"], headers=headers), timeout=60) as r:
                assert r.status in (200, 201, 204)
        asc_req("PATCH", f"/v1/inAppPurchaseAppStoreReviewScreenshots/{sid}", token, {"data": {"type": "inAppPurchaseAppStoreReviewScreenshots", "id": sid, "attributes": {"uploaded": True, "sourceFileChecksum": md5_hex}}})
        print("Uploaded IAP review screenshot")
    return iap_id


def configure_all(token: str) -> tuple[str, str, str]:
    app, ver = find_app_and_version(token)
    app_id, ver_id = app["id"], ver["id"]
    print(f"Configuring App {app_id} | Version {ver_id}")

    asc_req("PATCH", f"/v1/apps/{app_id}", token, {"data": {"type": "apps", "id": app_id, "attributes": {"contentRightsDeclaration": "DOES_NOT_USE_THIRD_PARTY_CONTENT"}}})
    _, ainfos = asc_req("GET", f"/v1/apps/{app_id}/appInfos?include=appInfoLocalizations,ageRatingDeclaration", token)
    ai = next((x for x in ainfos["data"] if x["attributes"].get("appStoreState") != "READY_FOR_SALE"), ainfos["data"][0])
    ai_id = ai["id"]
    asc_req(
        "PATCH",
        f"/v1/appInfos/{ai_id}",
        token,
        {"data": {"type": "appInfos", "id": ai_id, "relationships": {"primaryCategory": {"data": {"type": "appCategories", "id": "PHOTO_AND_VIDEO"}}, "secondaryCategory": {"data": {"type": "appCategories", "id": "UTILITIES"}}}}},
    )

    _, ailocs_resp = asc_req("GET", f"/v1/appInfos/{ai_id}/appInfoLocalizations?limit=50", token)
    ailoc_by_loc = {}
    for l in ailocs_resp.get("data", []):
        loc = l["attributes"].get("locale")
        if loc not in ALLOWED_LOCALES:
            asc_req("DELETE", f"/v1/appInfoLocalizations/{l['id']}", token, allow_codes=(404,))
        else:
            ailoc_by_loc[loc] = l["id"]
    for loc, attrs in APP_INFO_LOCS.items():
        if loc in ailoc_by_loc:
            asc_req("PATCH", f"/v1/appInfoLocalizations/{ailoc_by_loc[loc]}", token, {"data": {"type": "appInfoLocalizations", "id": ailoc_by_loc[loc], "attributes": attrs}})
        else:
            asc_req("POST", "/v1/appInfoLocalizations", token, {"data": {"type": "appInfoLocalizations", "attributes": {"locale": loc, **attrs}, "relationships": {"appInfo": {"data": {"type": "appInfos", "id": ai_id}}}}})

    _, age_resp = asc_req("GET", f"/v1/appInfos/{ai_id}/ageRatingDeclaration", token)
    age_id = age_resp["data"]["id"]
    asc_req(
        "PATCH",
        f"/v1/ageRatingDeclarations/{age_id}",
        token,
        {
            "data": {
                "type": "ageRatingDeclarations",
                "id": age_id,
                "attributes": {
                    "advertising": False, "alcoholTobaccoOrDrugUseOrReferences": "NONE", "contests": "NONE",
                    "datingAndRelationships": False, "gambling": False, "gamblingSimulated": "NONE",
                    "gunsOrOtherWeapons": "NONE", "healthOrWellnessTopics": False, "lootBox": False,
                    "medicalOrTreatmentInformation": "NONE", "messagingAndChat": False, "parentalControls": False,
                    "profanityOrCrudeHumor": "NONE", "ageAssurance": False, "sexualContentGraphicAndNudity": "NONE",
                    "sexualContentOrNudity": "NONE", "sharedLocation": False, "socialMedia": False,
                    "socialMediaAgeRestricted": False, "horrorOrFearThemes": "NONE", "matureOrSuggestiveThemes": "NONE",
                    "unrestrictedWebAccess": False, "userGeneratedContent": False, "violenceCartoonOrFantasy": "NONE",
                    "violenceRealisticProlongedGraphicOrSadistic": "NONE", "violenceRealistic": "NONE",
                    "ageRatingOverrideV2": "NONE", "koreaAgeRatingOverride": "NONE",
                },
            }
        },
    )

    asc_req("PATCH", f"/v1/appStoreVersions/{ver_id}", token, {"data": {"type": "appStoreVersions", "id": ver_id, "attributes": {"versionString": "1.0.0", "copyright": COPYRIGHT, "releaseType": "AFTER_APPROVAL"}}})
    _, vlocs_resp = asc_req("GET", f"/v1/appStoreVersions/{ver_id}/appStoreVersionLocalizations?limit=50", token)
    vloc_by_loc = {}
    for l in vlocs_resp.get("data", []):
        loc = l["attributes"].get("locale")
        if loc not in ALLOWED_LOCALES:
            asc_req("DELETE", f"/v1/appStoreVersionLocalizations/{l['id']}", token, allow_codes=(404,))
        else:
            vloc_by_loc[loc] = l["id"]
    for loc, attrs in VER_LOCS.items():
        full_attrs = {**attrs, "supportUrl": SUPPORT_URL, "marketingUrl": MARKETING_URL}
        if loc in vloc_by_loc:
            asc_req("PATCH", f"/v1/appStoreVersionLocalizations/{vloc_by_loc[loc]}", token, {"data": {"type": "appStoreVersionLocalizations", "id": vloc_by_loc[loc], "attributes": full_attrs}})
        else:
            _, created_vl = asc_req("POST", "/v1/appStoreVersionLocalizations", token, {"data": {"type": "appStoreVersionLocalizations", "attributes": {"locale": loc, **full_attrs}, "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": ver_id}}}}})
            vloc_by_loc[loc] = created_vl["data"]["id"]

    en_vloc_id = vloc_by_loc["en-US"]
    upload_screenshots(token, en_vloc_id, "APP_IPHONE_61", IPHONE_DIR)
    upload_screenshots(token, en_vloc_id, "APP_IPAD_PRO_3GEN_129", IPAD_DIR)

    _, opal_rd = asc_req("GET", f"/v1/appStoreVersions/{OPAL_RUSH_VER_ID}/appStoreReviewDetail", token)
    src = opal_rd["data"]["attributes"]
    rd_attrs = {
        "contactFirstName": src["contactFirstName"],
        "contactLastName": src["contactLastName"],
        "contactPhone": src["contactPhone"],
        "contactEmail": src["contactEmail"],
        "demoAccountRequired": False,
        "notes": REVIEW_NOTES,
    }
    sc, ex_rd = asc_req("GET", f"/v1/appStoreVersions/{ver_id}/appStoreReviewDetail", token, allow_codes=(404,))
    if sc == 200 and ex_rd.get("data"):
        asc_req("PATCH", f"/v1/appStoreReviewDetails/{ex_rd['data']['id']}", token, {"data": {"type": "appStoreReviewDetails", "id": ex_rd["data"]["id"], "attributes": rd_attrs}})
    else:
        asc_req("POST", "/v1/appStoreReviewDetails", token, {"data": {"type": "appStoreReviewDetails", "attributes": rd_attrs, "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": ver_id}}}}})

    _, pts = asc_req("GET", f"/v1/apps/{app_id}/appPricePoints?filter[territory]=USA&limit=10", token)
    free_pt = next(p for p in pts["data"] if float(p["attributes"]["customerPrice"]) == 0.0)
    asc_req(
        "POST",
        "/v1/appPriceSchedules",
        token,
        {
            "data": {"type": "appPriceSchedules", "relationships": {"app": {"data": {"type": "apps", "id": app_id}}, "baseTerritory": {"data": {"type": "territories", "id": "USA"}}, "manualPrices": {"data": [{"type": "appPrices", "id": "${free}"}]}}},
            "included": [{"type": "appPrices", "id": "${free}", "attributes": {"startDate": None}, "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": free_pt["id"]}}}}],
        },
        allow_codes=(409,),
    )

    _, terrs = asc_req("GET", "/v1/territories?limit=200", token)
    t_ids = [t["id"] for t in terrs["data"]]
    asc_req(
        "POST",
        "/v2/appAvailabilities",
        token,
        {
            "data": {"type": "appAvailabilities", "attributes": {"availableInNewTerritories": False}, "relationships": {"app": {"data": {"type": "apps", "id": app_id}}, "territoryAvailabilities": {"data": [{"type": "territoryAvailabilities", "id": f"${{ta_{t}}}"} for t in t_ids]}}},
            "included": [{"type": "territoryAvailabilities", "id": f"${{ta_{t}}}", "attributes": {"available": t != "CHN", "releaseDate": None, "preOrderEnabled": False}, "relationships": {"territory": {"data": {"type": "territories", "id": t}}}} for t in t_ids],
        },
        allow_codes=(409,),
    )
    iap_id = configure_iap(token, app_id)
    print("CONFIGURE_ALL_COMPLETE")
    return app_id, ver_id, iap_id


def dispatch_cloud_build() -> None:
    proc = subprocess.run(["git", "credential", "fill"], input="protocol=https\nhost=github.com\n\n", text=True, capture_output=True, check=True)
    gh_token = dict(l.split("=", 1) for l in proc.stdout.splitlines() if "=" in l)["password"].strip()
    data = json.dumps({"ref": "main", "inputs": {"upload_to_app_store": True}}).encode("utf-8")
    req = urllib.request.Request(
        "https://api.github.com/repos/625382777/picslim/actions/workflows/mobile-release.yml/dispatches",
        data=data,
        method="POST",
        headers={"Authorization": f"Bearer {gh_token}", "Accept": "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "LuckStone-Release/1.0"},
    )
    with urllib.request.urlopen(req, timeout=25) as r:
        print("DISPATCH_UPLOAD_HTTP:", r.status)


def attach_build_only(token: str) -> str:
    app, ver = find_app_and_version(token)
    app_id, ver_id = app["id"], ver["id"]
    _, builds = asc_req("GET", f"/v1/builds?filter[app]={app_id}&sort=-uploadedDate&limit=5", token)
    valid_build = next((b for b in builds.get("data", []) if b["attributes"].get("processingState") == "VALID"), None)
    assert valid_build, "No VALID build found on ASC yet"
    if valid_build["attributes"].get("usesNonExemptEncryption") is None:
        asc_req("PATCH", f"/v1/builds/{valid_build['id']}", token, {"data": {"type": "builds", "id": valid_build["id"], "attributes": {"usesNonExemptEncryption": False}}})
    asc_req("PATCH", f"/v1/appStoreVersions/{ver_id}/relationships/build", token, {"data": {"type": "builds", "id": valid_build["id"]}})
    print(f"ATTACHED_VALID_BUILD: version={valid_build['attributes'].get('version')} id={valid_build['id']} state={ver['attributes'].get('appStoreState')}")
    return valid_build["id"]


def submit_only(token: str) -> None:
    app, ver = find_app_and_version(token)
    app_id, ver_id = app["id"], ver["id"]
    attach_build_only(token)

    _, iaps = asc_req("GET", f"/v1/apps/{app_id}/inAppPurchasesV2?filter[productId]={PRO_PRODUCT_ID}", token)
    iap_id = iaps["data"][0]["id"]
    _, iap_vers = asc_req("GET", f"/v2/inAppPurchases/{iap_id}/versions", token)
    iap_ver_id = iap_vers["data"][0]["id"]

    _, subs = asc_req("GET", f"/v1/apps/{app_id}/reviewSubmissions?filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES", token)
    draft = subs["data"][0] if subs.get("data") else None
    sub_id = (
        draft["id"]
        if draft
        else asc_req("POST", "/v1/reviewSubmissions", token, {"data": {"type": "reviewSubmissions", "attributes": {"platform": "IOS"}, "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})[1]["data"]["id"]
    )
    _, ex_items = asc_req("GET", f"/v1/reviewSubmissions/{sub_id}/items?include=appStoreVersion,inAppPurchaseVersion", token)
    attached = set()
    for it in ex_items.get("data", []):
        for rk in ("appStoreVersion", "inAppPurchaseVersion"):
            rd = (it.get("relationships", {}).get(rk) or {}).get("data")
            if rd:
                attached.add(rd["id"])
    if ver_id not in attached:
        asc_req("POST", "/v1/reviewSubmissionItems", token, {"data": {"type": "reviewSubmissionItems", "relationships": {"reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sub_id}}, "appStoreVersion": {"data": {"type": "appStoreVersions", "id": ver_id}}}}})
    if iap_ver_id not in attached:
        asc_req("POST", "/v1/reviewSubmissionItems", token, {"data": {"type": "reviewSubmissionItems", "relationships": {"reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sub_id}}, "inAppPurchaseVersion": {"data": {"type": "inAppPurchaseVersions", "id": iap_ver_id}}}}})
    try:
        asc_req("PATCH", f"/v1/reviewSubmissions/{sub_id}", token, {"data": {"type": "reviewSubmissions", "id": sub_id, "attributes": {"submitted": True}}})
    except RuntimeError as exc:
        if "EU" in str(exc) or "TRADER" in str(exc):
            configure_iap(token, app_id, exclude_eu=True)
            asc_req("PATCH", f"/v1/reviewSubmissions/{sub_id}", token, {"data": {"type": "reviewSubmissions", "id": sub_id, "attributes": {"submitted": True}}})
        else:
            raise
    print(f"SUBMITTED_PICSLIM_V1_AND_IAP: {sub_id}")


def print_status(token: str) -> None:
    app, ver = find_app_and_version(token)
    print(f"App: {app['attributes'].get('name')} | id={app['id']} | Version {ver['attributes'].get('versionString')} state={ver['attributes'].get('appStoreState')}")
    _, builds = asc_req("GET", f"/v1/builds?filter[app]={app['id']}&sort=-uploadedDate&limit=3", token)
    for b in builds.get("data", []):
        print(f"  Build {b['attributes'].get('version')} id={b['id']} processingState={b['attributes'].get('processingState')}")
    _, iaps = asc_req("GET", f"/v1/apps/{app['id']}/inAppPurchasesV2?limit=5", token)
    for iap in iaps.get("data", []):
        print(f"  IAP {iap['attributes'].get('productId')} id={iap['id']} state={iap['attributes'].get('state')}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--register-bundle-id", action="store_true")
    parser.add_argument("--status", action="store_true")
    parser.add_argument("--configure", action="store_true")
    parser.add_argument("--upload-build-only", action="store_true")
    parser.add_argument("--attach-build-only", action="store_true")
    parser.add_argument("--submit-only", action="store_true")
    args = parser.parse_args()
    token = make_token()
    if args.register_bundle_id:
        register_bundle_id(token)
    elif args.configure:
        configure_all(token)
    elif args.upload_build_only:
        dispatch_cloud_build()
    elif args.attach_build_only:
        attach_build_only(token)
    elif args.submit_only:
        submit_only(token)
    else:
        print_status(token)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
