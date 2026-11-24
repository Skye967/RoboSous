import { describe, expect, it } from "vitest";
import { editCount, parseSalesCsv, readReport } from "./sales";

const TODAY = "2026-11-23";

function parse(text: string) {
  return parseSalesCsv(text, TODAY);
}

function nights(text: string) {
  const result = parse(text);
  if ("error" in result) throw new Error(result.error);
  return result.nights;
}

describe("parseSalesCsv", () => {
  it("finds columns by name, ignoring case, spaces and order, and keeps others raw", () => {
    const [night] = nights(
      " Qty ,ITEM,Date,Covers,Server\n3,Short Rib,2026-11-20,150,Ana\n",
    );
    expect(night).toEqual({
      date: "2026-11-20",
      covers: 150,
      reservations: null,
      items: [{ posName: "Short Rib", qty: 3 }],
      rows: [
        {
          " Qty ": "3",
          ITEM: "Short Rib",
          Date: "2026-11-20",
          Covers: "150",
          Server: "Ana",
        },
      ],
    });
  });

  it("reads a header after a byte-order mark", () => {
    expect(
      nights("﻿date,item,qty,covers\n2026-11-20,Burrata,2,90"),
    ).toHaveLength(1);
  });

  it("groups nights oldest first and takes m/d/yyyy dates", () => {
    const result = nights(
      "date,item,qty,covers,reservations\n11/21/2026,Burrata,2,90,60\n2026-11-20,Burrata,4,100,\n",
    );
    expect(result.map((n) => [n.date, n.covers, n.reservations])).toEqual([
      ["2026-11-20", 100, null],
      ["2026-11-21", 90, 60],
    ]);
  });

  it("sums a POS name repeated in any case, trimmed, keeping its first spelling", () => {
    const [night] = nights(
      "date,item,qty,covers\n2026-11-20,Short Rib ,3,90\n2026-11-20,SHORT RIB,2,90\n,,,\n",
    );
    expect(night.items).toEqual([{ posName: "Short Rib", qty: 5 }]);
  });

  it.each([
    ["date,item,qty\n2026-11-20,Burrata,2", "The file needs covers column."],
    ["date,item,qty,covers\n", "The file has no sales rows."],
    [
      "date,item,qty,covers\n2026-11-24,Burrata,2,90",
      "Row 2: 2026-11-24 hasn't happened yet.",
    ],
    [
      "date,item,qty,covers\n1939-12-31,Burrata,2,90",
      "Row 2: 1939-12-31 is too long ago.",
    ],
    [
      "date,item,qty,covers\n2026-02-30,Burrata,2,90",
      "Row 2: the date isn't yyyy-mm-dd or m/d/yyyy.",
    ],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,2.5,90",
      "Row 2: qty must be a whole number from 0 to 9999.",
    ],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,,90",
      "Row 2: qty must be a whole number from 0 to 9999.",
    ],
    ["date,item,qty,covers\n2026-11-20,  ,2,90", "Row 2: the item is blank."],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,2,",
      "Row 2: the night has no covers.",
    ],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,2,99999999999",
      "Row 2: Covers must be a whole number from 0 to 9999.",
    ],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,2,90\n2026-11-20,Salmon,2,91",
      "Row 3: Covers differs from earlier rows of the same night.",
    ],
    [
      "date,item,qty,covers,reservations\n2026-11-20,Burrata,2,90,91",
      "Row 2: reservations are more than covers.",
    ],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,2",
      "Row 2: the night has no covers.",
    ],
    [
      'date,item,qty,covers\n2026-11-20,"Burrata,2,90',
      "Row 2: Quoted field unterminated.",
    ],
    [
      "date,item,qty,covers\n\n2026-11-20,Burrata,x,90",
      "Row 3: qty must be a whole number from 0 to 9999.",
    ],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,1e2,90",
      "Row 2: qty must be a whole number from 0 to 9999.",
    ],
    [
      "date,item,qty,covers\n2026-11-20,Burrata,2,0x1A",
      "Row 2: Covers must be a whole number from 0 to 9999.",
    ],
    [
      "date,item,Qty,covers,qty \n2026-11-20,Burrata,2,90,3",
      "The file has two qty columns.",
    ],
  ])("refuses %j", (text, error) => {
    expect(parse(text)).toEqual({ error });
  });
});

describe("parseSalesCsv, number forms", () => {
  it("reads a count written with a zero decimal", () => {
    const [night] = nights(
      "date,item,qty,covers\n2026-11-20,Burrata,2.0,90.00",
    );
    expect(night).toMatchObject({ covers: 90, items: [{ qty: 2 }] });
  });

  it("imports two other columns that share a name", () => {
    expect(
      nights("date,item,qty,covers,notes,Notes\n2026-11-20,Burrata,2,90,a,b"),
    ).toHaveLength(1);
  });
});

describe("parseSalesCsv, uneven rows", () => {
  it("reads rows with a trailing comma or a dropped last cell", () => {
    const [night] = nights(
      "date,item,qty,covers,reservations\n2026-11-20,Burrata,2,90,60,\n2026-11-20,Salmon,3,90\n",
    );
    expect(night).toMatchObject({
      covers: 90,
      reservations: 60,
      items: [
        { posName: "Burrata", qty: 2 },
        { posName: "Salmon", qty: 3 },
      ],
    });
    expect(night.rows[0].__parsed_extra).toEqual([""]);
  });
});

describe("readReport", () => {
  it("reads columns from every row when the first is short", () => {
    const [night] = nights(
      "date,item,qty,covers,reservations\n2026-11-20,Salmon,3,90\n2026-11-20,Burrata,2,90,60\n",
    );
    expect(
      readReport({
        file: "pos.csv",
        importedAt: "2026-11-21T07:04:00.000Z",
        rows: night.rows,
      }),
    ).toMatchObject({ covers: 90, reservations: 60 });
  });

  it("works the POS numbers out of the stored rows", () => {
    const [night] = nights(
      "date,item,qty,covers,reservations\n2026-11-20,Burrata,2,90,60\n2026-11-20,burrata,1,90,60\n",
    );
    expect(
      readReport({
        file: "pos.csv",
        importedAt: "2026-11-21T07:04:00.000Z",
        rows: night.rows,
      }),
    ).toEqual({
      file: "pos.csv",
      importedAt: "2026-11-21T07:04:00.000Z",
      covers: 90,
      reservations: 60,
      items: [{ posName: "Burrata", qty: 3 }],
    });
  });

  it("gives null for a report in another shape", () => {
    expect(readReport({ covers: 90, items: [] })).toBeNull();
  });
});

describe("editCount", () => {
  const pos = {
    covers: 90,
    reservations: null,
    items: [{ posName: "Burrata", qty: 3 }],
  };
  // A new file with other numbers than the stored report, and reservations.
  const next = {
    covers: 92,
    reservations: 55,
    items: [{ posName: "Burrata", qty: 5 }],
  };
  const record = {
    covers: 90,
    reservations: null,
    lines: [{ posName: "BURRATA", qty: 3 }],
  };

  it("counts nothing when the numbers are the POS's", () => {
    expect(editCount(record, pos, next)).toBe(0);
  });

  it("counts covers and each changed line the new file would change", () => {
    expect(
      editCount(
        { ...record, covers: 95, lines: [{ posName: "Burrata", qty: 4 }] },
        pos,
        next,
      ),
    ).toBe(2);
  });

  it("counts an edit the new file sets to the same number as none", () => {
    expect(
      editCount(
        { ...record, covers: 92, lines: [{ posName: "Burrata", qty: 5 }] },
        pos,
        next,
      ),
    ).toBe(0);
  });

  it("counts an edited line the new file drops", () => {
    expect(
      editCount({ ...record, lines: [{ posName: "Burrata", qty: 4 }] }, pos, {
        ...next,
        items: [],
      }),
    ).toBe(1);
  });

  it("counts entered reservations only when the new file replaces them", () => {
    const entered = { ...record, reservations: 60 };
    expect(editCount(entered, pos, { ...next, reservations: null })).toBe(0);
    expect(editCount(entered, pos, next)).toBe(1);
  });

  it("counts reservations kept from an earlier file as none when the new file agrees", () => {
    const kept = { ...record, reservations: 55 };
    expect(editCount(kept, pos, next)).toBe(0);
  });

  it("counts nothing without POS numbers", () => {
    expect(editCount({ ...record, covers: 1 }, null, next)).toBe(0);
  });
});
