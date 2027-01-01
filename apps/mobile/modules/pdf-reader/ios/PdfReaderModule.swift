import ExpoModulesCore
import PDFKit

private let pageSide: CGFloat = 2000
private let thumbnailWidth: CGFloat = 480

private final class LockedException: Exception, @unchecked Sendable {
  override var reason: String { "The PDF has a password" }
}

private final class UnreadableException: Exception, @unchecked Sendable {
  override var reason: String { "The PDF can't be read" }
}

private func readText(_ document: PDFDocument, limit: Int) -> String {
  var text = ""

  for index in 0..<document.pageCount where text.utf16.count <= limit {
    autoreleasepool {
      text += (document.page(at: index)?.string ?? "") + "\n\n"
    }
  }

  return text.trimmingCharacters(in: .whitespacesAndNewlines)
}

private func draw(_ page: PDFPage, scale: (CGSize) -> CGFloat) -> UIImage {
  let box = page.bounds(for: .cropBox).size
  let turned = page.rotation % 180 != 0
  let size = turned ? CGSize(width: box.height, height: box.width) : box
  let factor = scale(size)
  let target = CGSize(width: (size.width * factor).rounded(), height: (size.height * factor).rounded())
  let format = UIGraphicsImageRendererFormat()

  format.opaque = true
  format.scale = 1

  return UIGraphicsImageRenderer(size: target, format: format).image { context in
    UIColor.white.setFill()
    context.fill(CGRect(origin: .zero, size: target))
    context.cgContext.translateBy(x: 0, y: target.height)
    context.cgContext.scaleBy(x: factor, y: -factor)
    page.draw(with: .cropBox, to: context.cgContext)
  }
}

private func save(_ data: Data?, type: String) throws -> String {
  guard let data else { throw UnreadableException() }

  let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).\(type)")

  try data.write(to: url)

  return url.absoluteString
}

public final class PdfReaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PdfReader")

    AsyncFunction("read") { (url: URL, limit: Int, room: Int) -> [String: Any] in
      guard let document = PDFDocument(url: url) else { throw UnreadableException() }

      guard !document.isLocked else { throw LockedException() }

      defer { withExtendedLifetime(document) {} }

      let pages = document.pageCount
      let text = readText(document, limit: limit)

      if !text.isEmpty {
        let thumbnail = try document.page(at: 0).map { page in
          try save(draw(page) { thumbnailWidth / $0.width }.pngData(), type: "png")
        }

        return ["images": [String](), "pages": pages, "text": text, "thumbnail": thumbnail as Any]
      }

      let images = try (0..<(pages > room ? 0 : pages)).compactMap { index in
        try autoreleasepool {
          try document.page(at: index).map { page in
            try save(
              draw(page) { pageSide / max($0.width, $0.height) }.jpegData(compressionQuality: 0.9),
              type: "jpg"
            )
          }
        }
      }

      return ["images": images, "pages": pages, "text": text]
    }
  }
}
