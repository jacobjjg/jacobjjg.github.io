import Flutter
import UIKit
import ImageIO
import Vision

/// Apple Vision text recognition over the method channel `tabi/vision_ocr`.
///
/// Boxes are returned normalised (0..1) with a TOP-LEFT origin, relative to the
/// upright image (the orientation passed in has already been applied by Vision).
public class TabiVisionOcrPlugin: NSObject, FlutterPlugin {
  private let queue = DispatchQueue(label: "tabi.vision_ocr", qos: .userInitiated)
  private let lock = NSLock()
  private var busy = false

  public static func register(with registrar: FlutterPluginRegistrar) {
    let channel = FlutterMethodChannel(
      name: "tabi/vision_ocr", binaryMessenger: registrar.messenger())
    let instance = TabiVisionOcrPlugin()
    registrar.addMethodCallDelegate(instance, channel: channel)
  }

  public func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    switch call.method {
    case "supportedLanguages":
      let args = call.arguments as? [String: Any] ?? [:]
      let request = VNRecognizeTextRequest()
      request.revision = VNRecognizeTextRequestRevision3
      request.recognitionLevel = (args["level"] as? String) == "fast" ? .fast : .accurate
      do {
        result(try request.supportedRecognitionLanguages())
      } catch {
        result(FlutterError(code: "vision_error", message: error.localizedDescription, details: nil))
      }
    case "recognize":
      guard let args = call.arguments as? [String: Any] else {
        result(FlutterError(code: "bad_args", message: "Expected a map", details: nil))
        return
      }
      recognize(args, result: result)
    default:
      result(FlutterMethodNotImplemented)
    }
  }

  private func tryBegin() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if busy { return false }
    busy = true
    return true
  }

  private func end() {
    lock.lock()
    busy = false
    lock.unlock()
  }

  private func recognize(_ args: [String: Any], result: @escaping FlutterResult) {
    let dropIfBusy = args["dropIfBusy"] as? Bool ?? false
    if !tryBegin() {
      if dropIfBusy {
        result(nil)
      } else {
        // Serial queue: wait our turn instead of dropping.
        queue.async { [weak self] in
          DispatchQueue.main.async { self?.recognize(args, result: result) }
        }
      }
      return
    }

    let degrees = args["orientation"] as? Int ?? 0
    let languages = args["languages"] as? [String] ?? ["ja-JP", "en-US"]
    let level = args["level"] as? String ?? "accurate"
    let minTextHeight = (args["minTextHeight"] as? NSNumber)?.floatValue ?? 0.0
    let orientation = TabiVisionOcrPlugin.orientation(fromDegrees: degrees)

    queue.async { [weak self] in
      let started = CFAbsoluteTimeGetCurrent()
      var handler: VNImageRequestHandler?
      var rawWidth = 0
      var rawHeight = 0

      if let encoded = args["bytes"] as? FlutterStandardTypedData {
        if let image = UIImage(data: encoded.data), let cg = image.cgImage {
          rawWidth = cg.width
          rawHeight = cg.height
        }
        // A photo carries its own orientation (EXIF). Use it unless the caller
        // asked for a specific rotation, so boxes match the upright picture.
        var effective = orientation
        if degrees == 0,
          let source = CGImageSourceCreateWithData(encoded.data as CFData, nil),
          let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let raw = (props[kCGImagePropertyOrientation] as? NSNumber)?.uint32Value,
          let exif = CGImagePropertyOrientation(rawValue: raw)
        {
          effective = exif
        }
        handler = VNImageRequestHandler(data: encoded.data, orientation: effective, options: [:])
      } else if let pixels = args["pixels"] as? [String: Any],
        let data = pixels["bytes"] as? FlutterStandardTypedData,
        let width = pixels["width"] as? Int,
        let height = pixels["height"] as? Int,
        let bytesPerRow = pixels["bytesPerRow"] as? Int,
        let cg = TabiVisionOcrPlugin.cgImage(
          bgra: data.data, width: width, height: height, bytesPerRow: bytesPerRow)
      {
        rawWidth = width
        rawHeight = height
        handler = VNImageRequestHandler(cgImage: cg, orientation: orientation, options: [:])
      }

      guard let requestHandler = handler else {
        self?.end()
        DispatchQueue.main.async {
          result(FlutterError(code: "bad_image", message: "No decodable image supplied", details: nil))
        }
        return
      }

      let request = VNRecognizeTextRequest()
      request.revision = VNRecognizeTextRequestRevision3
      request.recognitionLevel = level == "fast" ? .fast : .accurate
      request.usesLanguageCorrection = true
      request.automaticallyDetectsLanguage = false
      request.recognitionLanguages = languages
      if minTextHeight > 0 { request.minimumTextHeight = minTextHeight }

      do {
        try requestHandler.perform([request])
      } catch {
        self?.end()
        DispatchQueue.main.async {
          result(FlutterError(code: "vision_error", message: error.localizedDescription, details: nil))
        }
        return
      }

      var blocks: [[String: Any]] = []
      for observation in request.results ?? [] {
        guard let candidate = observation.topCandidates(1).first else { continue }
        let box = observation.boundingBox  // normalised, bottom-left origin
        func point(_ p: CGPoint) -> [String: Double] {
          return ["x": Double(p.x), "y": Double(1.0 - p.y)]
        }
        blocks.append([
          "text": candidate.string,
          "confidence": Double(candidate.confidence),
          "box": [
            "x": Double(box.origin.x),
            "y": Double(1.0 - box.origin.y - box.size.height),
            "w": Double(box.size.width),
            "h": Double(box.size.height),
          ],
          "corners": [
            point(observation.topLeft), point(observation.topRight),
            point(observation.bottomRight), point(observation.bottomLeft),
          ],
        ])
      }

      let swap = degrees == 90 || degrees == 270
      let payload: [String: Any] = [
        "imageWidth": swap ? rawHeight : rawWidth,
        "imageHeight": swap ? rawWidth : rawHeight,
        "elapsedMs": Int((CFAbsoluteTimeGetCurrent() - started) * 1000.0),
        "blocks": blocks,
      ]
      self?.end()
      DispatchQueue.main.async { result(payload) }
    }
  }

  /// Degrees the image must be rotated clockwise to be upright.
  private static func orientation(fromDegrees degrees: Int) -> CGImagePropertyOrientation {
    switch ((degrees % 360) + 360) % 360 {
    case 90: return .right
    case 180: return .down
    case 270: return .left
    default: return .up
    }
  }

  private static func cgImage(bgra: Data, width: Int, height: Int, bytesPerRow: Int) -> CGImage? {
    guard width > 0, height > 0, bytesPerRow >= width * 4,
      bgra.count >= bytesPerRow * height,
      let provider = CGDataProvider(data: bgra as CFData)
    else { return nil }
    let bitmapInfo = CGBitmapInfo(
      rawValue: CGBitmapInfo.byteOrder32Little.rawValue
        | CGImageAlphaInfo.noneSkipFirst.rawValue)
    return CGImage(
      width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32,
      bytesPerRow: bytesPerRow, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: bitmapInfo,
      provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
  }
}
