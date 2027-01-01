import AVFoundation
import ExpoModulesCore
import Speech

private enum Problem: String, Error {
  case denied
  case failed
  case unreachable
}

private func language() -> Locale {
  Locale.preferredLanguages.first.map(Locale.init(identifier:)) ?? .current
}

@available(iOS 26, *)
private actor Session {
  private let engine = AVAudioEngine()
  private var isOpen = false
  private var transcriber: Transcriber?

  func run(onOpen: () -> Void, onText: (String) -> Void) async throws {
    guard await AVAudioApplication.requestRecordPermission() else { throw Problem.denied }

    guard let transcriber = await Transcriber(language: language()) else { throw Problem.failed }

    do {
      try await transcriber.install()
    } catch {
      throw Problem.unreachable
    }

    try await transcriber.start()
    try Task.checkCancellation()

    self.transcriber = transcriber

    let watching = [
      watch(AVAudioSession.interruptionNotification) { await $0.finish() },
      watch(.AVAudioEngineConfigurationChange) { await $0.reopen() },
    ]

    defer {
      watching.forEach { $0.cancel() }
      close()
    }

    try await open()
    onOpen()
    try await transcriber.follow(onText: onText)
  }

  func finish() async {
    close()
    try? await transcriber?.finish()
  }

  func cancel() async {
    close()
    await transcriber?.cancel()
  }

  private func watch(
    _ name: Notification.Name,
    then act: @escaping @Sendable (Session) async -> Void
  ) -> Task<Void, Never> {
    Task {
      for await _ in NotificationCenter.default.notifications(named: name).map({ _ in }) {
        await act(self)
      }
    }
  }

  private func open() async throws {
    let session = AVAudioSession.sharedInstance()

    try session.setCategory(.playAndRecord, mode: .default, options: [.allowBluetoothHFP, .duckOthers])
    try session.setActive(true)

    let format = engine.inputNode.outputFormat(forBus: 0)

    guard format.sampleRate > 0, let feed = await transcriber?.feed(from: format) else { throw Problem.failed }

    try Task.checkCancellation()

    let tap: @Sendable (AVAudioPCMBuffer, AVAudioTime) -> Void = { buffer, _ in feed(buffer) }

    isOpen = true
    engine.inputNode.installTap(onBus: 0, bufferSize: 4096, format: format, block: tap)
    engine.prepare()
    try engine.start()

    await keepAwake(true)
  }

  private func reopen() async {
    guard isOpen, !engine.isRunning else { return }

    engine.inputNode.removeTap(onBus: 0)

    do {
      try await open()
    } catch {
      await finish()
    }
  }

  private func close() {
    guard isOpen else { return }

    isOpen = false
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)

    Task { await keepAwake(false) }
  }

  @MainActor
  private func keepAwake(_ awake: Bool) {
    UIApplication.shared.isIdleTimerDisabled = awake
  }
}

public final class DictationModule: Module {
  private var cancel: () -> Void = {}
  private var finish: () -> Void = {}

  public func definition() -> ModuleDefinition {
    Name("Dictation")

    Events("end", "open", "text")

    AsyncFunction("supported") { () -> Bool in
      guard #available(iOS 26, *) else { return false }

      return await Transcriber(language: language()) != nil
    }

    Function("listen") { (id: String) in
      guard #available(iOS 26, *) else { return }

      self.cancel()

      let session = Session()

      let task = Task {
        do {
          try await session.run(
            onOpen: { self.sendEvent("open", ["id": id]) },
            onText: { self.sendEvent("text", ["id": id, "text": $0]) }
          )

          self.sendEvent("end", ["id": id])
        } catch {
          self.sendEvent("end", ["id": id, "problem": (error as? Problem ?? .failed).rawValue])
        }
      }

      self.finish = { Task { await session.finish() } }

      self.cancel = {
        task.cancel()
        Task { await session.cancel() }
      }
    }

    Function("finish") { self.finish() }

    Function("cancel") { self.cancel() }

    OnAppEntersBackground { self.finish() }

    OnDestroy { self.cancel() }
  }
}
