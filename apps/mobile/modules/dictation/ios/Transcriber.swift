import AVFoundation
import Speech

@available(iOS 26, macOS 26, *)
private struct Heard: Sendable {
  let isFinal: Bool
  let text: String
}

private func convert(_ buffer: AVAudioPCMBuffer, with converter: AVAudioConverter) -> AVAudioPCMBuffer? {
  let ratio = converter.outputFormat.sampleRate / buffer.format.sampleRate
  let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up))

  guard let output = AVAudioPCMBuffer(pcmFormat: converter.outputFormat, frameCapacity: capacity) else { return nil }

  var error: NSError?
  var given = false

  converter.convert(to: output, error: &error) { _, status in
    defer { given = true }

    status.pointee = given ? .noDataNow : .haveData

    return given ? nil : buffer
  }

  return error == nil && output.frameLength > 0 ? output : nil
}

@available(iOS 26, macOS 26, *)
final class Transcriber: Sendable {
  private let analyzer: SpeechAnalyzer
  private let audio: AsyncStream<AnalyzerInput>
  private let input: AsyncStream<AnalyzerInput>.Continuation
  private let module: any SpeechModule
  private let results: any AsyncSequence<Heard, any Error> & Sendable

  init?(language: Locale) async {
    if SpeechTranscriber.isAvailable,
      let locale = await SpeechTranscriber.supportedLocale(equivalentTo: language)
    {
      let transcriber = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)

      module = transcriber
      results = transcriber.results.map { Heard(isFinal: $0.isFinal, text: String($0.text.characters)) }
    } else if let locale = await DictationTranscriber.supportedLocale(equivalentTo: language) {
      let transcriber = DictationTranscriber(
        locale: locale,
        contentHints: [],
        transcriptionOptions: [.punctuation],
        reportingOptions: [.volatileResults],
        attributeOptions: []
      )

      module = transcriber
      results = transcriber.results.map { Heard(isFinal: $0.isFinal, text: String($0.text.characters)) }
    } else {
      return nil
    }

    analyzer = SpeechAnalyzer(modules: [module])
    (audio, input) = AsyncStream.makeStream()
  }

  func install() async throws {
    try await AssetInventory.assetInstallationRequest(supporting: [module])?.downloadAndInstall()
  }

  func start() async throws {
    try await analyzer.start(inputSequence: audio)
  }

  func feed(from format: AVAudioFormat) async -> (@Sendable (AVAudioPCMBuffer) -> Void)? {
    guard let target = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]),
      let converter = AVAudioConverter(from: format, to: target)
    else { return nil }

    converter.primeMethod = .none

    return { [input] buffer in
      if let buffer = convert(buffer, with: converter) {
        input.yield(AnalyzerInput(buffer: buffer))
      }
    }
  }

  func follow(onText: (String) -> Void) async throws {
    var settled = ""

    for try await heard in results {
      let text = settled + heard.text

      if heard.isFinal {
        settled = text
      }

      onText(text.trimmingCharacters(in: .whitespacesAndNewlines))
    }
  }

  func finish() async throws {
    input.finish()
    try await analyzer.finalizeAndFinishThroughEndOfInput()
  }

  func cancel() async {
    input.finish()
    await analyzer.cancelAndFinishNow()
  }
}
