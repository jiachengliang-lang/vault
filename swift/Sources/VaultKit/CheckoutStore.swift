import Foundation

#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

/// Where checkout records live between launches.
///
/// The one hard requirement is in `save`: it must not return until the record
/// would survive the power being cut. `CheckoutCoordinator` sends the request
/// the moment `save` returns, so a `save` that only reached a cache reopens the
/// window the record exists to close.
public protocol CheckoutStore: Sendable {
    /// Insert or replace the record with this key. Returns only once it is
    /// durable on disk.
    func save(_ record: CheckoutRecord) async throws

    /// Every stored record, in no particular order.
    func load() async throws -> [CheckoutRecord]

    /// Delete the record with this key, durably. Removing a missing key is not
    /// an error, so cleanup is safe to repeat.
    func remove(key: IdempotencyKey) async throws
}

public enum CheckoutStoreError: Error, Sendable, Equatable {
    /// A system call failed. `errno` and the call name say which.
    case io(call: String, errno: Int32, path: String)

    /// The records file exists but does not decode. Not treated as "empty":
    /// an unreadable file may hold an in-flight key, and pretending it holds
    /// nothing is how that key gets lost and the payment charged twice.
    case corrupt(path: String, detail: String)
}

/// A `CheckoutStore` backed by one JSON file, rewritten atomically on every
/// change.
///
/// One file rather than one per record: there are only ever a handful of
/// records (one per unfinished checkout), and idempotency keys are up to 128
/// arbitrary characters, which do not map cleanly onto file names.
///
/// Every write is atomic *and* flushed to the disk itself:
///
/// 1. The new contents go to a temporary file beside the real one, which is
///    flushed and closed.
/// 2. `rename` swaps it in. POSIX guarantees a reader sees the old file or the
///    new one, never half of either, so a crash mid-write cannot corrupt it.
/// 3. The directory is flushed too: the rename is a change to the directory,
///    and until that reaches the disk a power cut can bring back the old file.
///
/// On Apple platforms the flush is `fcntl(F_FULLFSYNC)`, not `fsync`. Darwin's
/// `fsync` only hands the data to the drive; the drive may keep it in its own
/// volatile write cache and reorder it, so "fsynced" data can still vanish
/// when power is lost. `F_FULLFSYNC` asks the drive to empty that cache onto
/// stable storage. It is slower (milliseconds), which is fine for one write
/// per payment and is exactly the guarantee a payment record needs. Where
/// `F_FULLFSYNC` is unsupported (some filesystems refuse it) or does not exist
/// (Linux, where `fsync` already flushes the drive cache), `fsync` is used.
///
/// On iOS the file is created with `completeUntilFirstUserAuthentication`
/// protection: encrypted at rest and unreadable until the device is first
/// unlocked after a boot, but readable while the screen is locked afterwards.
/// `complete` protection would be stronger and wrong here: a checkout still
/// running when the screen locks could not write its outcome, and resolving
/// pending checkouts in the background after launch could not read them.
///
/// A lock file serialises writers across processes (an app and its extension
/// sharing a container); within one process the actor already does.
public actor FileCheckoutStore: CheckoutStore {
    public let directory: URL
    private var fileURL: URL { directory.appendingPathComponent("checkout-records.json") }
    private var lockURL: URL { directory.appendingPathComponent("checkout-records.lock") }

    public init(directory: URL) throws {
        self.directory = directory
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        // A crash between writing a temp file and renaming it leaves the temp
        // behind. The real file is intact (that is what the rename is for), so
        // leftovers are only litter.
        let leftovers = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
        for name in leftovers where name.hasPrefix("checkout-records.json.tmp-") {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        }
    }

    public func save(_ record: CheckoutRecord) throws {
        try withLock {
            var records = try readRecords().filter { $0.key != record.key }
            records.append(record)
            try writeRecords(records)
        }
    }

    public func load() throws -> [CheckoutRecord] {
        try withLock { try readRecords() }
    }

    public func remove(key: IdempotencyKey) throws {
        try withLock {
            let records = try readRecords()
            let kept = records.filter { $0.key != key }
            if kept.count != records.count { try writeRecords(kept) }
        }
    }

    // MARK: - File I/O

    private func readRecords() throws -> [CheckoutRecord] {
        let data: Data
        do {
            data = try Data(contentsOf: fileURL)
        } catch CocoaError.fileReadNoSuchFile {
            return []
        } catch let error as NSError where error.domain == NSPOSIXErrorDomain && error.code == Int(ENOENT) {
            return []
        }
        do {
            return try Self.decoder.decode([CheckoutRecord].self, from: data)
        } catch {
            throw CheckoutStoreError.corrupt(path: fileURL.path, detail: "\(error)")
        }
    }

    private func writeRecords(_ records: [CheckoutRecord]) throws {
        let data = try Self.encoder.encode(records)
        let temp = directory.appendingPathComponent("checkout-records.json.tmp-\(UUID().uuidString)")

        let fd = open(temp.path, O_CREAT | O_EXCL | O_WRONLY, 0o600)
        guard fd >= 0 else { throw Self.posixError("open", temp.path) }
        var closed = false
        defer { if !closed { close(fd); unlink(temp.path) } }

        try data.withUnsafeBytes { (buf: UnsafeRawBufferPointer) in
            var offset = 0
            while offset < buf.count {
                let n = write(fd, buf.baseAddress! + offset, buf.count - offset)
                if n < 0 {
                    if errno == EINTR { continue }
                    throw Self.posixError("write", temp.path)
                }
                offset += n
            }
        }
        try Self.flush(fd, temp.path)
        guard close(fd) == 0 else { closed = true; unlink(temp.path); throw Self.posixError("close", temp.path) }
        closed = true

        Self.protect(temp)

        guard rename(temp.path, fileURL.path) == 0 else {
            let error = Self.posixError("rename", fileURL.path)
            unlink(temp.path)
            throw error
        }
        try Self.flushDirectory(directory)
    }

    /// Hold an exclusive `flock` on the lock file for the duration of `body`.
    private func withLock<T>(_ body: () throws -> T) throws -> T {
        let fd = open(lockURL.path, O_CREAT | O_RDWR, 0o600)
        guard fd >= 0 else { throw Self.posixError("open", lockURL.path) }
        defer { close(fd) }
        while flock(fd, LOCK_EX) != 0 {
            if errno != EINTR { throw Self.posixError("flock", lockURL.path) }
        }
        defer { flock(fd, LOCK_UN) }
        return try body()
    }

    // MARK: - Durability primitives

    /// Flush a file's data to stable storage, past the drive's write cache.
    private static func flush(_ fd: Int32, _ path: String) throws {
        #if canImport(Darwin)
        // F_FULLFSYNC, not fsync: on Darwin fsync stops at the drive, which can
        // hold the data in a volatile cache. See the type's documentation.
        if fcntl(fd, F_FULLFSYNC) == 0 { return }
        #endif
        guard fsync(fd) == 0 else { throw posixError("fsync", path) }
    }

    /// Flush a directory, so a rename or unlink inside it is itself durable.
    private static func flushDirectory(_ url: URL) throws {
        let fd = open(url.path, O_RDONLY)
        guard fd >= 0 else { throw posixError("open", url.path) }
        defer { close(fd) }
        try flush(fd, url.path)
    }

    private static func protect(_ url: URL) {
        #if os(iOS) || os(tvOS) || os(watchOS) || os(visionOS)
        // Best effort: a container without data protection (the simulator, a
        // Mac running the iOS app) rejects the attribute, and the record is
        // still worth keeping.
        try? FileManager.default.setAttributes(
            [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
            ofItemAtPath: url.path)
        #endif
    }

    private static func posixError(_ call: String, _ path: String) -> CheckoutStoreError {
        .io(call: call, errno: errno, path: path)
    }

    // Dates keep Foundation's default encoding (seconds as a Double) rather
    // than ISO 8601, which would drop the fraction and read a record back as
    // a slightly different record.
    private static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.outputFormatting = [.sortedKeys]
        return e
    }()

    private static let decoder = JSONDecoder()
}
