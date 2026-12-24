import CoreImage
import ExpoModulesCore
import ImageIO
import Vision

private let maxPixelSize = 2048
private let staleAfter: TimeInterval = 10 * 60

/// Serial, because each photo keeps several uncompressed images in memory.
/// Private, because the default queue is shared with every other Expo module.
private let cutoutQueue = DispatchQueue(label: "armadia.cutout", qos: .userInitiated)

/// Vision accepts the request on simulators but has no model to run it.
/// A value, not a branch around the code, so that simulator builds compile all of it.
private let isSimulator: Bool = {
  #if targetEnvironment(simulator)
  return true
  #else
  return false
  #endif
}()

public class CutoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Cutout")

    AsyncFunction("extractSubject") { (uri: URL) -> String in
      guard #available(iOS 17.0, *), !isSimulator else {
        throw CutoutUnsupportedException()
      }
      let folder = (self.appContext?.config.cacheDirectory ?? FileManager.default.temporaryDirectory)
        .appendingPathComponent("cutout", isDirectory: true)
      return try autoreleasepool {
        try extractForeground(from: uri, into: folder).absoluteString
      }
    }
    .runOnQueue(cutoutQueue)
  }
}

@available(iOS 17.0, *)
private func extractForeground(from url: URL, into folder: URL) throws -> URL {
  let photo = try decodePhoto(at: url)
  let request = VNGenerateForegroundInstanceMaskRequest()
  let handler = VNImageRequestHandler(cgImage: photo, options: [:])

  do {
    try handler.perform([request])
    guard let observation = request.results?.first, !observation.allInstances.isEmpty else {
      throw CutoutNoSubjectException()
    }
    let masked = try observation.generateMaskedImage(
      ofInstances: observation.allInstances,
      from: handler,
      croppedToInstancesExtent: false
    )
    return try savePng(CIImage(cvPixelBuffer: masked), into: folder)
  } catch let error as Exception {
    throw error
  } catch {
    throw CutoutFailedException().causedBy(error)
  }
}

/// Decodes the photo upright and at most `maxPixelSize` pixels long, without loading all of it in memory.
private func decodePhoto(at url: URL) throws -> CGImage {
  let options: [CFString: Any] = [
    kCGImageSourceCreateThumbnailFromImageAlways: true,
    kCGImageSourceCreateThumbnailWithTransform: true,
    kCGImageSourceShouldCacheImmediately: true,
    kCGImageSourceThumbnailMaxPixelSize: maxPixelSize
  ]
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let photo = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
    throw CutoutUnreadableImageException()
  }
  return photo
}

private func savePng(_ image: CIImage, into folder: URL) throws -> URL {
  let files = FileManager.default
  try files.createDirectory(at: folder, withIntermediateDirectories: true)

  // The app copies each result right away, so older files are leftovers.
  let limit = Date().addingTimeInterval(-staleAfter)
  let leftovers = try files.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey])
  for file in leftovers {
    let modified = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
    if let modified, modified < limit {
      try? files.removeItem(at: file)
    }
  }

  let output = folder.appendingPathComponent("\(UUID().uuidString).png")
  do {
    try CIContext().writePNGRepresentation(
      of: image,
      to: output,
      format: .RGBA8,
      colorSpace: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    )
  } catch {
    try? files.removeItem(at: output)
    throw error
  }
  return output
}

internal final class CutoutUnsupportedException: Exception, @unchecked Sendable {
  override var code: String { "ERR_CUTOUT_UNSUPPORTED" }
  override var reason: String { "Foreground extraction needs a physical device with iOS 17 or later" }
}

internal final class CutoutUnreadableImageException: Exception, @unchecked Sendable {
  override var code: String { "ERR_CUTOUT_UNREADABLE" }
  override var reason: String { "The image could not be read" }
}

internal final class CutoutNoSubjectException: Exception, @unchecked Sendable {
  override var code: String { "ERR_CUTOUT_NO_SUBJECT" }
  override var reason: String { "No foreground subject was found" }
}

internal final class CutoutFailedException: Exception, @unchecked Sendable {
  override var code: String { "ERR_CUTOUT_FAILED" }
  override var reason: String { "The subject could not be extracted" }
}
