import { describe, expect, it } from "vitest";
import { micProblem } from "@/components/chat/use-voice";

describe("microphone problems", () => {
  it("names the cause instead of blaming the speaker", () => {
    expect(micProblem("not-allowed")).toMatch(/blocked/);
    expect(micProblem("NotAllowedError")).toMatch(/blocked/);
    expect(micProblem("audio-capture")).toMatch(/No working microphone/);
    expect(micProblem("NotFoundError")).toMatch(/No working microphone/);
    expect(micProblem("no-speech")).toMatch(/couldn't hear/);
    expect(micProblem("network")).toMatch(/speech service/);
  });

  it("says nothing when the user stopped it, and has a fallback", () => {
    expect(micProblem("aborted")).toBe("");
    expect(micProblem("something-new")).toMatch(/didn't catch/);
  });
});
