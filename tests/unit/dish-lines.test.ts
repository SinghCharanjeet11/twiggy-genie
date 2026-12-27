import { describe, expect, it } from "vitest";
import { dishInLine, saysMore, type DishOption } from "@/lib/dish-lines";

const option = (patch: Partial<DishOption>): DishOption => ({
  id: "D0001",
  name: "Paneer Butter Masala",
  price: 231,
  vegType: "veg",
  rating: 4.2,
  eta: 40,
  restaurant: "Chaat House 49",
  ...patch,
});

describe("dishes in Genie's list", () => {
  const plain = option({});
  const regular = option({ id: "D0002", name: "Paneer Butter Masala (Regular)" });

  it("finds the dish a line names", () => {
    const line = "**Paneer Butter Masala** from Chaat House 49 – ₹231 (40 mins)";
    expect(dishInLine(line, [plain])?.id).toBe("D0001");
  });

  it("reads the narrow spaces and hyphens some models write", () => {
    const line =
      "**Paneer Butter\u202fMasala** \u2013 Chaat\u00a0House\u202f49 \u2013 ₹231 \u2013 40\u202fmin";
    expect(dishInLine(line, [plain])?.id).toBe("D0001");
    expect(saysMore(line, plain)).toBe(false);
  });

  it("prefers the fuller name", () => {
    const line = "Paneer Butter Masala (Regular) from Chaat House 49, ₹231";
    expect(dishInLine(line, [plain, regular])?.id).toBe("D0002");
  });

  it("never guesses: wrong price, wrong restaurant or two equal dishes stay text", () => {
    expect(dishInLine("Paneer Butter Masala from Chaat House 49, ₹2310", [plain])).toBeNull();
    expect(dishInLine("Paneer Butter Masala from Chaat House 4, ₹231", [plain])).toBeNull();
    const line = "Paneer Butter Masala from Chaat House 49, ₹231";
    expect(dishInLine(line, [plain, option({ id: "D0003" })])).toBeNull();
    expect(dishInLine(line, [plain, plain])?.id).toBe("D0001");
  });

  it("tells equal dishes apart by delivery time", () => {
    const line = "Paneer Butter Masala from Chaat House 49, ₹231 (22 mins)";
    const quick = option({ id: "D0003", eta: 22 });
    expect(dishInLine(line, [plain, quick])?.id).toBe("D0003");
    expect(dishInLine(line, [quick, option({ id: "D0004", eta: 22 })])).toBeNull();
  });

  it("accepts a name without its size, but not another size", () => {
    const short = "Paneer Butter Masala from Chaat House 49, ₹231 (40 mins)";
    expect(dishInLine(short, [regular])?.id).toBe("D0002");
    expect(saysMore(short, regular)).toBe(false);
    const large = "Paneer Butter Masala (Large) from Chaat House 49, ₹231 (40 mins)";
    expect(dishInLine(large, [regular])).toBeNull();
    // Without a time, a short name shared by two sizes is a tie.
    const other = option({ id: "D0005", name: "Paneer Butter Masala (Large)" });
    expect(dishInLine(short, [regular, other])).toBeNull();
  });

  it("keeps Genie's words when they add something", () => {
    expect(saysMore("Paneer Butter Masala from Chaat House 49 – ₹231 (40 mins)", plain)).toBe(
      false,
    );
    expect(saysMore("Paneer Butter Masala from Chaat House 49, ₹231, mild", plain)).toBe(true);
  });
});
