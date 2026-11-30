import { describe, expect, it } from "vitest";
import { normalizeRqe } from "./rqe";

describe("normalizeRqe", () => {
  it("fica só com os dígitos do que foi digitado ou colado", () => {
    expect(normalizeRqe("RQE nº 12.345")).toBe("12345");
    expect(normalizeRqe(" 54321 ")).toBe("54321");
    expect(normalizeRqe("sem número")).toBe("");
  });

  it("corta no limite aceito pela API", () => {
    expect(normalizeRqe("123456789012")).toBe("1234567890");
  });
});
