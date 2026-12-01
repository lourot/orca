import XCTest
@testable import OrcaComputerUseMacOSCore

final class ClickWindowIdentityTests: XCTestCase {
    func testInvalidOrForeignWindowReferencesFallBackToValidatedParents() {
        struct Node {
            let isWindow: Bool
            let owner: Int
            let window: Int?
            let parent: Int?
        }
        let nodes = [
            1: Node(isWindow: true, owner: 41, window: nil, parent: nil),
            2: Node(isWindow: false, owner: 41, window: nil, parent: 1),
            3: Node(isWindow: true, owner: 52, window: nil, parent: nil),
            4: Node(isWindow: false, owner: 41, window: 99, parent: 2),
            5: Node(isWindow: false, owner: 41, window: 1, parent: nil),
            6: Node(isWindow: false, owner: 41, window: 3, parent: 1),
            7: Node(isWindow: false, owner: 41, window: 99, parent: nil),
            8: Node(isWindow: false, owner: 41, window: 99, parent: 8)
        ]
        let cases: [(start: Int, expected: Int?)] = [(1, 1), (4, 1), (5, 1), (6, 1), (7, nil), (8, nil)]
        for item in cases {
            XCTAssertEqual(AccessibilityWindowIdentity.containingWindow(
                of: item.start,
                isWindow: { nodes[$0]?.isWindow == true && nodes[$0]?.owner == 41 },
                window: { nodes[$0]?.window },
                parent: { nodes[$0]?.parent }
            ), item.expected, "start: \(item.start)")
        }
    }

    func testForegroundClickCannotPressAnUnidentifiedOrCoveredWindow() {
        let target = SyntheticMouseClickDelivery.Recipient(ownerPID: 41, windowID: 101)
        let other = SyntheticMouseClickDelivery.Recipient(ownerPID: 52, windowID: 202)
        for hit in [SyntheticMouseClickDelivery.RecipientObservation.focused(other), .unavailable, .dismissed] {
            var posted: [SyntheticMouseClickDelivery.Step] = []
            XCTAssertThrowsError(try SyntheticMouseClickDelivery.deliver(
                clickCount: 1,
                target: target,
                currentObservation: {
                    SyntheticMouseClickDelivery.topmostObservation(hit: hit, target: target, targetOnScreen: true)
                },
                makeEvent: { $0 },
                post: { posted.append($0) },
                pause: { _ in }
            ))
            XCTAssertEqual(posted, [.move])
        }
    }

    func testForegroundClickAcceptsFinalDismissalButRejectsOcclusionOrUnreadableTarget() throws {
        let target = SyntheticMouseClickDelivery.Recipient(ownerPID: 41, windowID: 101)
        let other = SyntheticMouseClickDelivery.Recipient(ownerPID: 52, windowID: 202)
        let cases: [(hit: SyntheticMouseClickDelivery.RecipientObservation, onScreen: Bool?, succeeds: Bool)] = [
            (.focused(target), true, true), (.focused(other), false, true),
            (.focused(other), true, false), (.unavailable, true, false), (.dismissed, true, false),
            (.unavailable, nil, false), (.focused(other), nil, false)
        ]
        for item in cases {
            var posted: [SyntheticMouseClickDelivery.Step] = []
            var afterPress = false
            let deliver = {
                try SyntheticMouseClickDelivery.deliver(
                    clickCount: 1,
                    target: target,
                    currentObservation: {
                        afterPress
                            ? SyntheticMouseClickDelivery.topmostObservation(hit: item.hit, target: target, targetOnScreen: item.onScreen)
                            : .focused(target)
                    },
                    makeEvent: { $0 },
                    post: {
                        posted.append($0)
                        if case .buttonUp = $0 { afterPress = true }
                    },
                    pause: { _ in }
                )
            }
            if item.succeeds {
                XCTAssertNoThrow(try deliver())
            } else {
                XCTAssertThrowsError(try deliver())
            }
            XCTAssertEqual(posted, [.move, .buttonDown(pressIndex: 1), .buttonUp(pressIndex: 1)])
        }
    }
}
