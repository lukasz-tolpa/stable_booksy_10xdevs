import { describe, expect, it } from "vitest";
import { addedInstructorHref, addedInstructorId, instructorAnchor } from "@/lib/instructors/added";

const LIST = [{ id: 3 }, { id: 7 }];

describe("addedInstructorHref", () => {
  it("prowadzi na stronę instruktorów z numerem dodanego instruktora i kotwicą jego karty", () => {
    expect(addedInstructorHref(7)).toBe("/osrodek/instruktorzy?dodano=7#instruktor-7");
  });
});

describe("instructorAnchor", () => {
  it("nazywa kartę instruktora na stronie", () => {
    expect(instructorAnchor(7)).toBe("instruktor-7");
  });
});

describe("addedInstructorId", () => {
  it("oddaje numer dodanego instruktora, gdy stoi na liście aktywnych", () => {
    expect(addedInstructorId("7", LIST)).toBe(7);
  });

  it("bez parametru nie ma potwierdzenia", () => {
    expect(addedInstructorId(null, LIST)).toBeNull();
    expect(addedInstructorId("", LIST)).toBeNull();
  });

  it("numer spoza listy aktywnych nie daje potwierdzenia", () => {
    expect(addedInstructorId("8", LIST)).toBeNull();
  });

  it("odrzuca wartość, która nie jest numerem", () => {
    expect(addedInstructorId("7abc", LIST)).toBeNull();
    expect(addedInstructorId("-7", LIST)).toBeNull();
    expect(addedInstructorId("07", LIST)).toBeNull();
    expect(addedInstructorId(" 7", LIST)).toBeNull();
  });
});
