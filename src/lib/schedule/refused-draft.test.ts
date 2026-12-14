import { describe, expect, it } from "vitest";
import { SLOT_KIND } from "@/lib/schedule/kind";
import { restoreRefusedDraft, serializeRefusedDraft, type RefusedDraft } from "@/lib/schedule/refused-draft";
import { seatKey } from "@/lib/schedule/sheet";

const DAY = "2026-12-10";
const KAROL = 1;
const OLA = 2;
const BELLA = 11;
const KASZTAN = 12;
const HALA = 7;

const KNOWN = { horseIds: [BELLA, KASZTAN], instructorIds: [KAROL, OLA] };

const draft: RefusedDraft = {
  day: DAY,
  openHour: "10",
  closeHour: "14",
  horseIds: [BELLA],
  instructorIds: [KAROL],
  maps: {
    seats: { [seatKey(KAROL, 10)]: 2 },
    places: { [seatKey(KAROL, 10)]: HALA },
    kinds: { [seatKey(KAROL, 10)]: SLOT_KIND.training },
  },
};

describe("restoreRefusedDraft", () => {
  it("oddaje ułożony dzień po odmowie zapisu tego samego dnia", () => {
    expect(restoreRefusedDraft(serializeRefusedDraft(draft), DAY, KNOWN)).toEqual(draft);
  });

  it("nie przenosi szkicu na inny dzień", () => {
    expect(restoreRefusedDraft(serializeRefusedDraft(draft), "2026-12-11", KNOWN)).toBeNull();
  });

  it("bez zapamiętanego szkicu nie ma czego przywracać", () => {
    expect(restoreRefusedDraft(null, DAY, KNOWN)).toBeNull();
  });

  it("uszkodzony albo obcy wpis nie jest szkicem", () => {
    expect(restoreRefusedDraft("{nie json", DAY, KNOWN)).toBeNull();
    expect(restoreRefusedDraft(JSON.stringify({ day: DAY, openHour: 10 }), DAY, KNOWN)).toBeNull();
    expect(restoreRefusedDraft(JSON.stringify([DAY]), DAY, KNOWN)).toBeNull();
  });

  it("pomija konie i instruktorów, których w formularzu już nie ma", () => {
    const stale = { ...draft, horseIds: [BELLA, 99], instructorIds: [KAROL, 98] };

    const restored = restoreRefusedDraft(serializeRefusedDraft(stale), DAY, KNOWN);

    expect(restored?.horseIds).toEqual([BELLA]);
    expect(restored?.instructorIds).toEqual([KAROL]);
  });

  it("pomija wpisy map o złym kształcie zamiast psuć siatkę", () => {
    const raw = JSON.stringify({
      ...draft,
      maps: {
        seats: { [seatKey(KAROL, 10)]: 2, [seatKey(KAROL, 11)]: "dużo" },
        places: { [seatKey(KAROL, 10)]: HALA, [seatKey(KAROL, 11)]: null },
        kinds: { [seatKey(KAROL, 10)]: SLOT_KIND.training, [seatKey(KAROL, 11)]: "wyścig" },
      },
    });

    expect(restoreRefusedDraft(raw, DAY, KNOWN)?.maps).toEqual(draft.maps);
  });
});
