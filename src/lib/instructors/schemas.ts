import { z } from "zod";
import { formInt } from "@/lib/form-data";
import { INVITE_EMAIL_MESSAGE } from "@/lib/instructors/errors";

/** Schematy formularzy strony Instruktorzy; komunikaty po polsku. */

const instructorIdField = formInt("Nieprawidłowy instruktor").pipe(
  z.number().positive({ error: "Nieprawidłowy instruktor" }),
);

/** Przełączenie flagi `active` — identyfikator instruktora i docelowy stan. */
export const toggleInstructorSchema = z.object({
  instructorId: instructorIdField,
  active: z.enum(["true", "false"]).transform((value) => value === "true"),
});

/**
 * Adres po przycięciu spacji i małymi literami — tak samo zapisuje go baza (`instructor_invitations_email_check`)
 * i tak porówna go z adresem konta przy przyjęciu.
 */
const inviteEmailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: INVITE_EMAIL_MESSAGE }));

/** „Zaproś instruktora” i „Zaproś ponownie” (#181): sam adres, dla którego zaproszenie zadziała. */
export const inviteByEmailSchema = z.object({ email: inviteEmailField });

/** Sam identyfikator zaproszenia — „Wycofaj” zaproszenie oczekujące (#181). */
export const invitationIdSchema = z.object({
  invitationId: formInt("Nieprawidłowe zaproszenie").pipe(z.number().positive({ error: "Nieprawidłowe zaproszenie" })),
});

/** Nadanie (`true`) albo odebranie (`false`) uprawnienia do układania grafiku (#78). */
export const schedulePermissionSchema = z.object({
  instructorId: instructorIdField,
  granted: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export type ToggleInstructorInput = z.infer<typeof toggleInstructorSchema>;
