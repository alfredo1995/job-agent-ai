import { describe, expect, it } from "vitest";
import {
  canTransition,
  getValidTransitions,
  isTerminalState,
  isAutonomousState,
  requiresManualAction,
  isConfirmedSubmission,
} from "./application-state";
import type { ApplicationStatus } from "@/modules/applications/schemas";

describe("ApplicationStateMachine", () => {
  it("should allow discovered → analyzed transition", () => {
    expect(canTransition("discovered", "analyzed")).toBe(true);
  });

  it("should allow analyzed → qualified transition", () => {
    expect(canTransition("analyzed", "qualified")).toBe(true);
  });

  it("should allow qualified → prepared transition", () => {
    expect(canTransition("qualified", "prepared")).toBe(true);
  });

  it("should allow prepared → submitting transition", () => {
    expect(canTransition("prepared", "submitting")).toBe(true);
  });

  it("should allow submitting → submitted transition", () => {
    expect(canTransition("submitting", "submitted")).toBe(true);
  });

  it("should allow submitting → confirmation_pending transition", () => {
    expect(canTransition("submitting", "confirmation_pending")).toBe(true);
  });

  it("should NOT allow discovered → submitted (skip states)", () => {
    expect(canTransition("discovered", "submitted")).toBe(false);
  });

  it("should NOT allow submitted → discovered (regression)", () => {
    expect(canTransition("submitted", "discovered")).toBe(false);
  });

  it("should NOT allow transition to terminal state from non-terminal", () => {
    expect(canTransition("approved", "rejected")).toBe(false);
  });

  it("should return valid transitions for prepared state", () => {
    const transitions = getValidTransitions("prepared");
    expect(transitions).toContain("submitting");
    expect(transitions).toContain("failed");
    expect(transitions).toContain("manual_action_required");
  });

  it("should identify terminal states", () => {
    expect(isTerminalState("approved")).toBe(true);
    expect(isTerminalState("rejected")).toBe(true);
    expect(isTerminalState("cancelled")).toBe(true);
    expect(isTerminalState("no_response")).toBe(true);
    expect(isTerminalState("submitted")).toBe(false);
    expect(isTerminalState("prepared")).toBe(false);
  });

  it("should identify autonomous states", () => {
    expect(isAutonomousState("discovered")).toBe(true);
    expect(isAutonomousState("prepared")).toBe(true);
    expect(isAutonomousState("submitted")).toBe(true);
    expect(isAutonomousState("approved")).toBe(false);
    expect(isAutonomousState("rejected")).toBe(false);
  });

  it("should identify manual action required state", () => {
    expect(requiresManualAction("manual_action_required")).toBe(true);
    expect(requiresManualAction("submitted")).toBe(false);
  });

  it("should identify confirmed submission state", () => {
    expect(isConfirmedSubmission("submitted")).toBe(true);
    expect(isConfirmedSubmission("confirmation_pending")).toBe(false);
    expect(isConfirmedSubmission("prepared")).toBe(false);
  });

  it("should list all valid transitions from interested", () => {
    const transitions = getValidTransitions("interested" as ApplicationStatus);
    expect(transitions).toContain("preparing");
    expect(transitions).toContain("submitted");
    expect(transitions).toContain("reviewing");
    expect(transitions).toContain("rejected");
    expect(transitions).toContain("cancelled");
    expect(transitions).toContain("no_response");
    expect(transitions).toContain("failed");
  });
});
