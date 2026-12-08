import { describe, expect, it } from "vitest";
import { confirmDestination, isAuthLinkType } from "@/lib/auth-links";

describe("confirmDestination", () => {
  it("keeps panel paths", () => {
    expect(confirmDestination("/admin/definir-senha")).toBe("/admin/definir-senha");
  });

  it("falls back to /admin for anything else", () => {
    expect(confirmDestination(null)).toBe("/admin");
    expect(confirmDestination("")).toBe("/admin");
    expect(confirmDestination("/pedido/C67-1")).toBe("/admin");
    expect(confirmDestination("https://example.com/admin/")).toBe("/admin");
    expect(confirmDestination("/admin//example.com")).toBe("/admin");
  });
});

describe("isAuthLinkType", () => {
  it("accepts only invite and recovery", () => {
    expect(isAuthLinkType("invite")).toBe(true);
    expect(isAuthLinkType("recovery")).toBe(true);
    expect(isAuthLinkType("magiclink")).toBe(false);
    expect(isAuthLinkType(null)).toBe(false);
  });
});
