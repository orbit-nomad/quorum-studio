#if canImport(ActivityKit) && os(iOS)
import ActivityKit
import SwiftUI
import WidgetKit

public struct QuorumPipelineAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var currentNode: String
        public var activeAgent: String
        public var stepDone: Int
        public var stepTotal: Int
        public var waitingApprovals: Int
        public var maxQuotaPercent: Int

        public init(currentNode: String, activeAgent: String, stepDone: Int, stepTotal: Int, waitingApprovals: Int, maxQuotaPercent: Int) {
            self.currentNode = currentNode
            self.activeAgent = activeAgent
            self.stepDone = stepDone
            self.stepTotal = stepTotal
            self.waitingApprovals = waitingApprovals
            self.maxQuotaPercent = maxQuotaPercent
        }
    }

    public var taskId: String
    public var taskTitle: String

    public init(taskId: String, taskTitle: String) {
        self.taskId = taskId
        self.taskTitle = taskTitle
    }
}

public struct QuorumLiveActivityWidget: Widget {
    public init() {}

    public var body: some WidgetConfiguration {
        ActivityConfiguration(for: QuorumPipelineAttributes.self) { context in
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(context.attributes.taskTitle)
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                    Spacer()
                    Text("\(context.state.stepDone)/\(context.state.stepTotal)")
                        .font(.caption.monospacedDigit().weight(.semibold))
                }
                Text("\(context.state.activeAgent) · \(context.state.currentNode)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .padding()
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.state.activeAgent, systemImage: "cpu")
                        .font(.caption.weight(.semibold))
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("\(context.state.maxQuotaPercent)%")
                        .font(.caption.monospacedDigit().weight(.semibold))
                        .foregroundStyle(context.state.maxQuotaPercent >= 90 ? .red : (context.state.maxQuotaPercent >= 70 ? .orange : .green))
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text(context.state.currentNode).font(.caption)
                        Spacer()
                        if context.state.waitingApprovals > 0 {
                            Label("\(context.state.waitingApprovals) waiting", systemImage: "hand.raised.fill")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.orange)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: context.state.waitingApprovals > 0 ? "hand.raised.fill" : "point.3.connected.trianglepath.dotted")
                    .foregroundStyle(context.state.waitingApprovals > 0 ? .orange : .blue)
            } compactTrailing: {
                Text("\(context.state.stepDone)/\(context.state.stepTotal)")
                    .font(.caption2.monospacedDigit())
            } minimal: {
                Image(systemName: "point.3.connected.trianglepath.dotted")
            }
        }
    }
}
#endif
