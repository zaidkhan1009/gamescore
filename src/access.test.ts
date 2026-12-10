import { describe, expect, it } from "vitest";
import { anonymousAccess, memberAccess } from "./access";

describe("which screen to show", () => {
  it("lets members in and turns others away", () => {
    expect(memberAccess([{ user_id: "u" }], null)).toBe("open");
    expect(memberAccess([], null)).toBe("notMember");
  });
  it("lets a signed-in person carry on when the server cannot be reached", () => {
    expect(memberAccess(null, { code: "" })).toBe("open");
  });
  it("asks for sign-in only once anonymous access is closed", () => {
    expect(anonymousAccess(null)).toBe("open");
    expect(anonymousAccess({ code: "42501" })).toBe("signIn");
    expect(anonymousAccess({ code: "" })).toBe("open");
  });
});
