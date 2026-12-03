import Foundation
import Network

public struct DiscoveredDaemon: Identifiable, Sendable, Hashable {
    public let id: String
    public let name: String
    public let kind: Endpoint.Kind
    public let url: URL

    public init(id: String, name: String, kind: Endpoint.Kind, url: URL) {
        self.id = id
        self.name = name
        self.kind = kind
        self.url = url
    }
}

/// Discovers Quorum Studio daemons over LAN Bonjour (`_quorum._tcp`) and ranks cached
/// loopback, LAN, Tailscale, and self-hosted Relay routes.
public final class QuorumDiscovery: @unchecked Sendable {
    private var browser: NWBrowser?
    private let queue = DispatchQueue(label: "studio.quorum.discovery")

    public init() {}

    public func startLanScan(onUpdate: @escaping @Sendable ([DiscoveredDaemon]) -> Void) {
        stopLanScan()
        let descriptor = NWBrowser.Descriptor.bonjour(type: "_quorum._tcp", domain: "local.")
        let parameters = NWParameters()
        parameters.includePeerToPeer = true
        let browser = NWBrowser(for: descriptor, using: parameters)
        browser.browseResultsChangedHandler = { results, _ in
            let discovered: [DiscoveredDaemon] = results.compactMap { result in
                guard case let .service(name, _, domain, _) = result.endpoint else { return nil }
                let host = "\(name).\(domain)".replacingOccurrences(of: " ", with: "-")
                guard let url = URL(string: "https://\(host):47201") else { return nil }
                return DiscoveredDaemon(id: "lan:\(name)", name: name, kind: .lan, url: url)
            }
            onUpdate(discovered)
        }
        browser.start(queue: queue)
        self.browser = browser
    }

    public func stopLanScan() {
        browser?.cancel()
        browser = nil
    }

    public static func prioritizedRoutes(from endpoints: [Endpoint]) -> [Endpoint] {
        let order: [Endpoint.Kind: Int] = [
            .loopback: 0,
            .lan: 1,
            .tailscale: 2,
            .relay: 3,
            .unknown: 4
        ]
        return endpoints.sorted { lhs, rhs in
            let lRank = order[lhs.kind] ?? 9
            let rRank = order[rhs.kind] ?? 9
            if lRank != rRank { return lRank < rRank }
            return lhs.priority < rhs.priority
        }
    }
}
