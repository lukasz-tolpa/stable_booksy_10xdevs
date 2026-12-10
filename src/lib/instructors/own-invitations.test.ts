import { describe, expect, it } from "vitest";
import { ownInvitationNotices } from "@/lib/instructors/own-invitations";

describe("ownInvitationNotices", () => {
  it("mówi, który ośrodek zaprosił konto, i każe poprosić o ponowne przesłanie linku", () => {
    expect(ownInvitationNotices([{ stable_name: "Stadnina Pod Dębem" }])).toEqual([
      "Ośrodek Stadnina Pod Dębem zaprosił Cię jako instruktora. Poproś o ponowne przesłanie linku zaproszenia.",
    ]);
  });

  it("konto zaproszone przez dwa ośrodki ma osobne zdanie dla każdego, w kolejności odczytu", () => {
    expect(ownInvitationNotices([{ stable_name: "Stadnina Pod Dębem" }, { stable_name: "Stajnia Nad Rzeką" }])).toEqual(
      [
        "Ośrodek Stadnina Pod Dębem zaprosił Cię jako instruktora. Poproś o ponowne przesłanie linku zaproszenia.",
        "Ośrodek Stajnia Nad Rzeką zaprosił Cię jako instruktora. Poproś o ponowne przesłanie linku zaproszenia.",
      ],
    );
  });

  it("konto bez żywych zaproszeń nie ma żadnego zdania", () => {
    expect(ownInvitationNotices([])).toEqual([]);
  });
});
