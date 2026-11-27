import { describe, expect, it } from "vitest";
import { cell, headerLabel, headerName, isBlank, readCsv } from "./csv";

describe("readCsv", () => {
  it("keeps blank lines as rows, so each index matches its line", () => {
    expect(readCsv("A,B\n1,2\n\n3,4")).toEqual({
      headers: ["A", "B"],
      rows: [{ A: "1", B: "2" }, { A: "" }, { A: "3", B: "4" }],
    });
  });

  it("names the row of a broken quote, counting the header", () => {
    expect(readCsv('A,B\n1,2\n"3,4\n')).toEqual({
      error: "Row 3: Quoted field unterminated.",
    });
  });

  it("reads an empty file as no headers and no rows", () => {
    expect(readCsv("")).toEqual({ headers: [], rows: [] });
  });
});

describe("headers", () => {
  it("drops a byte-order mark and spaces; headerName ignores case", () => {
    expect(headerLabel("﻿ Item Name ")).toBe("Item Name");
    expect(headerName("﻿ Item Name ")).toBe("item name");
  });
});

describe("rows", () => {
  it("treats a run of commas as blank, and a missing cell as empty", () => {
    expect(isBlank({ A: " ", B: "", __parsed_extra: ["", " "] })).toBe(true);
    expect(isBlank({ A: "", __parsed_extra: ["x"] })).toBe(false);
    expect(cell({ A: " 1 " }, "A")).toBe("1");
    expect(cell({ A: "1" }, "B")).toBe("");
    expect(cell({ A: "1" }, undefined)).toBe("");
  });
});
