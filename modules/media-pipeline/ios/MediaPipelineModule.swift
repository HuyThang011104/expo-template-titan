import ExpoModulesCore
import AVFoundation
import UIKit

public class MediaPipelineModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MediaPipeline")

    // File dimensions / duration / size / color metadata for upload validation.
    // Accepts file:// picker URIs and remote https:// URLs (streams headers).
    // NOTE: verify on a real EAS dev build — native code is not compiled by CI here.
    AsyncFunction("getVideoMetadata") { (uri: String) async throws -> [String: Any] in
      guard let url = URL(string: uri) else {
        throw MediaPipelineError.invalidUri(uri)
      }
      let asset = AVURLAsset(url: url)
      let duration = try await asset.load(.duration)
      let videoTracks = try await asset.loadTracks(withMediaType: .video)
      guard let track = videoTracks.first else {
        throw MediaPipelineError.noVideoTrack
      }
      let size = try await track.load(.naturalSize)
      let transform = try await track.load(.preferredTransform)
      let formatDescriptions = try await track.load(.formatDescriptions)
      let audioTracks = try await asset.loadTracks(withMediaType: .audio)
      let fileSize = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? nil

      let firstFormat = formatDescriptions.first
      var codec: String? = nil
      if let firstFormat {
        codec = normalizeCodec(fourCCString(CMFormatDescriptionGetMediaSubType(firstFormat)))
      }

      var bitDepth: Int? = nil
      if let firstFormat,
         let bits = CMFormatDescriptionGetExtension(
           firstFormat,
           extensionKey: kCMFormatDescriptionExtension_BitsPerComponent as CFString
         ) as? Int,
         bits == 8 || bits == 10 {
        bitDepth = bits
      }

      var isHdr: Bool? = nil
      if let firstFormat,
         let transfer = CMFormatDescriptionGetExtension(
           firstFormat,
           extensionKey: kCMFormatDescriptionExtension_TransferFunction as CFString
         ) as? String {
        let hdrTransfers = [
          kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ as String,
          kCMFormatDescriptionTransferFunction_ITU_R_2100_HLG as String,
        ]
        isHdr = hdrTransfers.contains(transfer)
      }

      return [
        "width": Int(size.width),
        "height": Int(size.height),
        "durationMs": Int(CMTimeGetSeconds(duration) * 1000),
        "fileSize": fileSize ?? NSNull(),
        "rotationDegrees": rotationDegrees(transform),
        "codec": codec ?? NSNull(),
        "bitDepth": bitDepth ?? NSNull(),
        "isHdr": isHdr ?? NSNull(),
        "hasAudio": !audioTracks.isEmpty,
      ]
    }

    // Extract a JPEG frame from a local video at `timeMs`.
    // Used for the final cover, generated from the exported MP4.
    AsyncFunction("generateThumbnail") { (options: [String: Any]) async throws -> [String: Any] in
      guard let inputPath = options["inputPath"] as? String else {
        throw MediaPipelineError.invalidOption("inputPath")
      }
      guard let outputPath = options["outputPath"] as? String else {
        throw MediaPipelineError.invalidOption("outputPath")
      }
      let inputURL = URL(string: inputPath) ?? URL(fileURLWithPath: inputPath)
      let outputURL = URL(string: outputPath) ?? URL(fileURLWithPath: outputPath)
      let timeMs = (options["timeMs"] as? NSNumber)?.doubleValue ?? 0
      let maxWidth = (options["maxWidth"] as? NSNumber)?.doubleValue ?? 0
      let maxHeight = (options["maxHeight"] as? NSNumber)?.doubleValue ?? 0
      let quality = max(0, min(1, (options["quality"] as? NSNumber)?.doubleValue ?? 0.85))

      let asset = AVURLAsset(url: inputURL)
      let generator = AVAssetImageGenerator(asset: asset)
      generator.appliesPreferredTrackTransform = true
      generator.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 30)
      generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 30)
      if maxWidth > 0 && maxHeight > 0 {
        generator.maximumSize = CGSize(width: maxWidth, height: maxHeight)
      }

      let time = CMTime(value: CMTimeValue(timeMs.rounded()), timescale: 1000)
      let result = try await generator.image(at: time)
      let image = UIImage(cgImage: result.image)
      guard let data = image.jpegData(compressionQuality: quality) else {
        throw MediaPipelineError.thumbnailEncodeFailed
      }

      try FileManager.default.createDirectory(
        at: outputURL.deletingLastPathComponent(),
        withIntermediateDirectories: true
      )
      try data.write(to: outputURL, options: .atomic)

      return [
        "width": Int(result.image.width),
        "height": Int(result.image.height),
        "fileSize": data.count,
      ]
    }
  }

  private func fourCCString(_ code: FourCharCode) -> String {
    let bytes: [UInt8] = [
      UInt8((code >> 24) & 0xff),
      UInt8((code >> 16) & 0xff),
      UInt8((code >> 8) & 0xff),
      UInt8(code & 0xff),
    ]
    return String(bytes: bytes, encoding: .ascii) ?? ""
  }

  private func normalizeCodec(_ fourCC: String) -> String? {
    let normalized = fourCC.lowercased()
    switch normalized {
    case "avc1", "avc3":
      return "h264"
    case "hvc1", "hev1":
      return "hevc"
    case "":
      return nil
    default:
      return normalized
    }
  }

  private func rotationDegrees(_ transform: CGAffineTransform) -> Int {
    let radians = atan2(transform.b, transform.a)
    let degrees = Int((radians * 180 / .pi).rounded())
    let normalized = ((degrees % 360) + 360) % 360
    return [0, 90, 180, 270].contains(normalized) ? normalized : 0
  }
}

enum MediaPipelineError: Error, LocalizedError {
  case invalidUri(String)
  case noVideoTrack
  case invalidOption(String)
  case thumbnailEncodeFailed

  var errorDescription: String? {
    switch self {
    case .invalidUri(let uri): return "MediaPipeline: invalid URI \(uri)"
    case .noVideoTrack: return "MediaPipeline: asset has no video track"
    case .invalidOption(let name): return "MediaPipeline: missing \(name)"
    case .thumbnailEncodeFailed: return "MediaPipeline: cannot encode thumbnail"
    }
  }
}
