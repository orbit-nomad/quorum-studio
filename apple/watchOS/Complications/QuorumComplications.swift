#if os(watchOS)
import SwiftUI
import WidgetKit

struct QuorumComplicationEntry: TimelineEntry {
    let date: Date
    let maxQuotaPercent: Int
    let waitingCount: Int
    let activeStep: String
}

struct QuorumComplicationProvider: TimelineProvider {
    func placeholder(in context: Context) -> QuorumComplicationEntry {
        QuorumComplicationEntry(date: .now, maxQuotaPercent: 64, waitingCount: 1, activeStep: "Codex ⇄ DeepSeek")
    }

    func getSnapshot(in context: Context, completion: @escaping (QuorumComplicationEntry) -> Void) {
        completion(placeholder(in: context))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<QuorumComplicationEntry>) -> Void) {
        let entry = placeholder(in: context)
        completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(300))))
    }
}

struct QuorumComplicationWidget: Widget {
    let kind = "QuorumWatchComplication"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: QuorumComplicationProvider()) { entry in
            switch entry.waitingCount {
            case 1...:
                VStack(alignment: .leading, spacing: 2) {
                    Label("\(entry.waitingCount) wait", systemImage: "hand.raised.fill")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.orange)
                    Text(entry.activeStep)
                        .font(.caption2)
                        .lineLimit(1)
                }
            default:
                Gauge(value: Double(entry.maxQuotaPercent), in: 0 ... 100) {
                    Text("Q")
                } currentValueLabel: {
                    Text("\(entry.maxQuotaPercent)%").monospacedDigit()
                }
                .gaugeStyle(.accessoryCircular)
                .tint(entry.maxQuotaPercent >= 90 ? .red : (entry.maxQuotaPercent >= 70 ? .orange : .green))
            }
        }
        .configurationDisplayName("Quorum Status")
        .description("Live AI quota ring and waiting approval count.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular])
    }
}
#endif
