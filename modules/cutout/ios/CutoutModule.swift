import CoreImage
import ExpoModulesCore
import Vision

public class CutoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Cutout")

    // Runs on a background queue: Vision requests block their thread.
    AsyncFunction("extractSubject") { (uri: URL) -> String in
      #if targetEnvironment(simulator)
      throw CutoutUnsupportedException()
      #else
      guard #available(iOS 17.0, *) else {
        throw CutoutUnsupportedException()
      }
      return try extractForeground(from: uri).absoluteString
      #endif
    }
  }

  @available(iOS 17.0, *)
  private func extractForeground(from uri: URL) throws -> URL {
    guard let image = CIImage(contentsOf: uri, options: [.applyOrientationProperty: true]) else {
      throw CutoutUnreadableImageException()
    }

    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(ciImage: image)
    try handler.perform([request])

    guard let observation = request.results?.first, !observation.allInstances.isEmpty else {
      throw CutoutNoSubjectException()
    }

    let buffer = try observation.generateMaskedImage(
      ofInstances: observation.allInstances,
      from: handler,
      croppedToInstancesExtent: false
    )

    let directory = appContext?.config.cacheDirectory ?? FileManager.default.temporaryDirectory
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let output = directory.appendingPathComponent("cutout-\(UUID().uuidString).png")
    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()

    try CIContext().writePNGRepresentation(
      of: CIImage(cvPixelBuffer: buffer),
      to: output,
      format: .RGBA8,
      colorSpace: colorSpace
    )
    return output
  }
}

final class CutoutUnsupportedException: Exception, @unchecked Sendable {
  override var code: String { "ERR_CUTOUT_UNSUPPORTED" }
  override var reason: String { "Foreground extraction needs a physical device with iOS 17 or later" }
}

final class CutoutUnreadableImageException: Exception, @unchecked Sendable {
  override var code: String { "ERR_CUTOUT_UNREADABLE" }
  override var reason: String { "The image could not be read" }
}

final class CutoutNoSubjectException: Exception, @unchecked Sendable {
  override var code: String { "ERR_CUTOUT_NO_SUBJECT" }
  override var reason: String { "No foreground subject was found" }
}
