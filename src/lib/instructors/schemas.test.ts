import { describe, expect, it } from "vitest";
import {
  invitationIdSchema,
  inviteByEmailSchema,
  schedulePermissionSchema,
  toggleInstructorSchema,
} from "@/lib/instructors/schemas";

describe("toggleInstructorSchema", () => {
  it("zamienia tekstowy stan na wartość logiczną", () => {
    expect(toggleInstructorSchema.safeParse({ instructorId: "4", active: "false" }).data).toEqual({
      instructorId: 4,
      active: false,
    });
    expect(toggleInstructorSchema.safeParse({ instructorId: "4", active: "true" }).data).toEqual({
      instructorId: 4,
      active: true,
    });
  });

  it.each(["0", "-3", "1.5", "abc", "", "   ", "1e3", "0x10"])(
    "odrzuca identyfikator %j polskim komunikatem pola",
    (instructorId) => {
      const result = toggleInstructorSchema.safeParse({ instructorId, active: "true" });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("Nieprawidłowy instruktor");
    },
  );

  it("odrzuca stan spoza dozwolonego zbioru", () => {
    expect(toggleInstructorSchema.safeParse({ instructorId: "4", active: "maybe" }).success).toBe(false);
  });
});

describe("inviteByEmailSchema", () => {
  it("przepuszcza adres, zapisując go małymi literami bez spacji na brzegach", () => {
    expect(inviteByEmailSchema.safeParse({ email: "  Joanna.Wrona@Example.COM " }).data).toEqual({
      email: "joanna.wrona@example.com",
    });
  });

  it.each(["", "   ", "joanna", "joanna@", "@example.com", "jo anna@example.com"])(
    "odrzuca adres %j polskim komunikatem pola",
    (email) => {
      const result = inviteByEmailSchema.safeParse({ email });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("Podaj poprawny adres e-mail instruktora");
    },
  );
});

describe("invitationIdSchema", () => {
  it("przepuszcza identyfikator zaproszenia", () => {
    expect(invitationIdSchema.safeParse({ invitationId: " 12 " }).data).toEqual({ invitationId: 12 });
  });

  it.each(["0", "-1", "x", ""])("odrzuca identyfikator %j", (invitationId) => {
    expect(invitationIdSchema.safeParse({ invitationId }).success).toBe(false);
  });
});

describe("schedulePermissionSchema", () => {
  it("zamienia tekstowy stan uprawnienia na wartość logiczną", () => {
    expect(schedulePermissionSchema.safeParse({ instructorId: "3", granted: "true" }).data).toEqual({
      instructorId: 3,
      granted: true,
    });
    expect(schedulePermissionSchema.safeParse({ instructorId: "3", granted: "false" }).data).toEqual({
      instructorId: 3,
      granted: false,
    });
  });

  it.each([
    { instructorId: "3", granted: "tak" },
    { instructorId: "3", granted: undefined },
    { instructorId: "0", granted: "true" },
  ])("odrzuca nieczytelny formularz %j", (input) => {
    expect(schedulePermissionSchema.safeParse(input).success).toBe(false);
  });
});
