import Foundation
import StoreKit
import Capacitor
import UIKit
import ImageIO
import CoreGraphics
import Photos

@objc(StoreKitPlugin)
public class StoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreKitPlugin"
    public let jsName = "StoreKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProduct", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restorePurchases", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getEntitlements", returnType: CAPPluginReturnPromise)
    ]

    private var updatesTask: Task<Void, Never>?

    override public func load() {
        updatesTask = Task.detached(priority: .background) { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result {
                    await transaction.finish()
                    let ids = await Self.collectEntitlements()
                    await MainActor.run { [weak self] in
                        self?.notifyListeners("entitlementUpdated", data: [
                            "entitledProductIds": ids
                        ])
                    }
                }
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    private static func collectEntitlements() async -> [String] {
        var ids = Set<String>()
        for await result in Transaction.currentEntitlements {
            if case .verified(let transaction) = result, transaction.revocationDate == nil {
                ids.insert(transaction.productID)
            }
        }
        return Array(ids).sorted()
    }

    @objc func getProduct(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId"), !productId.isEmpty else {
            call.reject("Missing productId")
            return
        }
        Task {
            do {
                let products = try await Product.products(for: [productId])
                if let product = products.first {
                    call.resolve([
                        "available": true,
                        "id": product.id,
                        "displayName": product.displayName,
                        "description": product.description,
                        "displayPrice": product.displayPrice
                    ])
                } else {
                    call.resolve([
                        "available": false,
                        "id": productId
                    ])
                }
            } catch {
                call.reject("Failed to load product: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId"), !productId.isEmpty else {
            call.reject("Missing productId")
            return
        }
        Task { @MainActor in
            do {
                let products = try await Product.products(for: [productId])
                guard let product = products.first else {
                    call.reject("Product is not currently available from the App Store.")
                    return
                }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        await transaction.finish()
                        call.resolve([
                            "status": "purchased",
                            "productId": transaction.productID,
                            "transactionId": String(transaction.id)
                        ])
                    case .unverified(_, let error):
                        call.reject("Transaction verification failed: \(error.localizedDescription)")
                    }
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                case .pending:
                    call.resolve(["status": "pending"])
                @unknown default:
                    call.resolve(["status": "cancelled"])
                }
            } catch {
                call.reject("Purchase failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func restorePurchases(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                let ids = await Self.collectEntitlements()
                call.resolve(["entitledProductIds": ids])
            } catch {
                call.reject("Restore failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func getEntitlements(_ call: CAPPluginCall) {
        Task {
            let ids = await Self.collectEntitlements()
            call.resolve(["entitledProductIds": ids])
        }
    }
}

@objc(PicSlimPlugin)
public class PicSlimPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PicSlimPlugin"
    public let jsName = "PicSlim"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "inspectAndDecodeImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveImageToPhotos", returnType: CAPPluginReturnPromise)
    ]

    private static func decodeBase64Data(_ rawBase64: String) -> Data? {
        var clean = rawBase64
        if let comma = clean.firstIndex(of: ",") {
            clean = String(clean[clean.index(after: comma)...])
        }
        clean = clean.trimmingCharacters(in: .whitespacesAndNewlines)
        return Data(base64Encoded: clean, options: .ignoreUnknownCharacters)
    }

    @objc func inspectAndDecodeImage(_ call: CAPPluginCall) {
        guard let rawB64 = call.getString("imageBase64"), !rawB64.isEmpty,
              let data = Self.decodeBase64Data(rawB64) else {
            call.reject("Invalid image base64 data")
            return
        }
        let maxDimension = max(320, min(4096, call.getInt("maxDimension") ?? 3200))

        Task.detached(priority: .userInitiated) {
            var format = "IMAGE"
            var colorSpace = "sRGB"
            var camera = ""
            var dateTime = ""
            var lens = ""
            var gpsSummary = ""
            var hasExif = false
            var hasGps = false
            var origWidth = 0
            var origHeight = 0
            var tagCount = 0

            if let src = CGImageSourceCreateWithData(data as CFData, nil) {
                if let uti = CGImageSourceGetType(src) as String? {
                    let lower = uti.lowercased()
                    if lower.contains("heic") || lower.contains("heif") { format = "HEIC" }
                    else if lower.contains("webp") { format = "WEBP" }
                    else if lower.contains("png") { format = "PNG" }
                    else if lower.contains("jpeg") || lower.contains("jpg") { format = "JPG" }
                }
                if let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any] {
                    origWidth = props[kCGImagePropertyPixelWidth] as? Int ?? 0
                    origHeight = props[kCGImagePropertyPixelHeight] as? Int ?? 0
                    if let cm = props[kCGImagePropertyColorModel] as? String {
                        colorSpace = cm
                    }
                    if let tiff = props[kCGImagePropertyTIFFDictionary] as? [CFString: Any] {
                        tagCount += tiff.count
                        let make = (tiff[kCGImagePropertyTIFFMake] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                        let model = (tiff[kCGImagePropertyTIFFModel] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                        camera = [make, model].filter { !$0.isEmpty }.joined(separator: " ")
                        if let dt = tiff[kCGImagePropertyTIFFDateTime] as? String, !dt.isEmpty {
                            dateTime = dt
                        }
                    }
                    if let exif = props[kCGImagePropertyExifDictionary] as? [CFString: Any] {
                        tagCount += exif.count
                        if let dto = exif[kCGImagePropertyExifDateTimeOriginal] as? String, !dto.isEmpty {
                            dateTime = dto
                        }
                        if let lm = exif[kCGImagePropertyExifLensModel] as? String, !lm.isEmpty {
                            lens = lm
                        }
                    }
                    if let gps = props[kCGImagePropertyGPSDictionary] as? [CFString: Any], !gps.isEmpty {
                        tagCount += gps.count
                        hasGps = true
                        if let lat = gps[kCGImagePropertyGPSLatitude] as? Double,
                           let lon = gps[kCGImagePropertyGPSLongitude] as? Double {
                            let latRef = (gps[kCGImagePropertyGPSLatitudeRef] as? String) ?? "N"
                            let lonRef = (gps[kCGImagePropertyGPSLongitudeRef] as? String) ?? "E"
                            gpsSummary = String(format: "%.4f° %@, %.4f° %@", lat, latRef, lon, lonRef)
                        } else {
                            gpsSummary = "GPS Coordinates Embedded"
                        }
                    }
                    hasExif = tagCount > 0 || !camera.isEmpty || !dateTime.isEmpty || hasGps
                }
            }

            guard let uiImage = UIImage(data: data) else {
                call.reject("Unable to decode image on iOS")
                return
            }

            let pixelW = max(1, Int(round(uiImage.size.width * uiImage.scale)))
            let pixelH = max(1, Int(round(uiImage.size.height * uiImage.scale)))
            if origWidth == 0 { origWidth = pixelW }
            if origHeight == 0 { origHeight = pixelH }

            let longest = max(pixelW, pixelH)
            let scaleFactor = longest > maxDimension ? CGFloat(maxDimension) / CGFloat(longest) : 1.0
            let targetSize = CGSize(
                width: max(1, round(CGFloat(pixelW) * scaleFactor)),
                height: max(1, round(CGFloat(pixelH) * scaleFactor))
            )

            let rendererFormat = UIGraphicsImageRendererFormat()
            rendererFormat.scale = 1.0
            rendererFormat.opaque = false
            let rendered = UIGraphicsImageRenderer(size: targetSize, format: rendererFormat).image { _ in
                uiImage.draw(in: CGRect(origin: .zero, size: targetSize))
            }

            let encodedDataUrl: String
            if format == "PNG", let png = rendered.pngData() {
                encodedDataUrl = "data:image/png;base64," + png.base64EncodedString()
            } else if let jpg = rendered.jpegData(compressionQuality: 0.94) {
                encodedDataUrl = "data:image/jpeg;base64," + jpg.base64EncodedString()
            } else {
                call.reject("Failed to encode decoded image")
                return
            }

            call.resolve([
                "dataUrl": encodedDataUrl,
                "width": Int(targetSize.width),
                "height": Int(targetSize.height),
                "originalWidth": origWidth,
                "originalHeight": origHeight,
                "format": format,
                "colorSpace": colorSpace,
                "hasExif": hasExif,
                "hasGps": hasGps,
                "camera": camera,
                "lens": lens,
                "dateTime": dateTime,
                "gpsSummary": gpsSummary,
                "tagCount": tagCount
            ])
        }
    }

    @objc func shareFile(_ call: CAPPluginCall) {
        guard let rawB64 = call.getString("fileBase64"), !rawB64.isEmpty,
              let data = Self.decodeBase64Data(rawB64) else {
            call.reject("Missing or invalid fileBase64")
            return
        }
        let rawName = call.getString("fileName") ?? "PicSlim_Export.jpg"
        let safeName = URL(fileURLWithPath: rawName).lastPathComponent
        let cleanName = safeName.isEmpty ? "PicSlim_Export.jpg" : safeName
        let tempUrl = FileManager.default.temporaryDirectory.appendingPathComponent(cleanName)
        do {
            try data.write(to: tempUrl, options: .atomic)
        } catch {
            call.reject("Failed to prepare export file: \(error.localizedDescription)")
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let vc = self?.bridge?.viewController else {
                call.resolve(["shared": false, "error": "no_view_controller"])
                return
            }
            let activityVC = UIActivityViewController(activityItems: [tempUrl], applicationActivities: nil)
            if let pop = activityVC.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 1, height: 1)
                pop.permittedArrowDirections = []
            }
            vc.present(activityVC, animated: true) {
                call.resolve(["shared": true])
            }
        }
    }

    @objc func saveImageToPhotos(_ call: CAPPluginCall) {
        guard let rawB64 = call.getString("imageBase64"), !rawB64.isEmpty,
              let data = Self.decodeBase64Data(rawB64) else {
            call.resolve(["saved": false, "error": "Invalid image data"])
            return
        }
        let isJpeg = data.count >= 2 && data[0] == 0xFF && data[1] == 0xD8
        let isPng = data.count >= 4 && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47
        let fallbackImg = UIImage(data: data)
        if !isJpeg && !isPng && fallbackImg == nil {
            call.resolve(["saved": false, "error": "Unsupported image data"])
            return
        }

        Task {
            let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
            guard status == .authorized || status == .limited else {
                call.resolve(["saved": false, "error": "Photo Library permission denied"])
                return
            }
            do {
                try await PHPhotoLibrary.shared().performChanges {
                    if isJpeg || isPng {
                        let req = PHAssetCreationRequest.forAsset()
                        req.addResource(with: .photo, data: data, options: nil)
                    } else if let img = fallbackImg {
                        PHAssetChangeRequest.creationRequestForAsset(from: img)
                    }
                }
                call.resolve(["saved": true])
            } catch {
                call.resolve(["saved": false, "error": error.localizedDescription])
            }
        }
    }
}
