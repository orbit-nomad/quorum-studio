import Foundation
import Security

public enum QuorumKeychainError: Error, Sendable {
    case unexpectedStatus(OSStatus)
    case encodingFailed
}

public struct QuorumKeychain: Sendable {
    public let service: String

    public init(service: String = "studio.quorum.client") {
        self.service = service
    }

    public func save(secret: String, account: String) throws {
        guard let data = secret.data(using: .utf8) else {
            throw QuorumKeychainError.encodingFailed
        }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
        var attributes = query
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(attributes as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw QuorumKeychainError.unexpectedStatus(status)
        }
    }

    public func load(account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    public func delete(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }

    /// Reads the loopback daemon token on macOS from `$QUORUM_HOME/local-token`.
    public static func readLocalLoopbackToken(quorumHome: URL? = nil) -> String? {
        #if os(macOS)
        let baseDir: URL
        if let quorumHome {
            baseDir = quorumHome
        } else if let envHome = ProcessInfo.processInfo.environment["QUORUM_HOME"], !envHome.isEmpty {
            baseDir = URL(fileURLWithPath: envHome, isDirectory: true)
        } else {
            let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            baseDir = (appSupport ?? FileManager.default.homeDirectoryForCurrentUser)
                .appendingPathComponent("QuorumStudio", isDirectory: true)
        }
        let tokenURL = baseDir.appendingPathComponent("local-token")
        guard let raw = try? String(contentsOf: tokenURL, encoding: .utf8) else {
            return nil
        }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
        #else
        return nil
        #endif
    }
}
