// GENEROWANY PLIK - nie edytowac recznie.
// Regeneracja po kazdej zmianie schematu: npm run db:types
// (wymaga uruchomionego lokalnego stacku: npx supabase start)

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      boarding_fees: {
        Row: {
          amount: number;
          created_at: string;
          from_month: string;
          horse_id: number;
          id: number;
          stable_id: number;
        };
        Insert: {
          amount: number;
          created_at?: string;
          from_month: string;
          horse_id: number;
          id?: never;
          stable_id: number;
        };
        Update: {
          amount?: number;
          created_at?: string;
          from_month?: string;
          horse_id?: number;
          id?: never;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "boarding_fees_horse_fkey";
            columns: ["horse_id", "stable_id"];
            isOneToOne: false;
            referencedRelation: "horse_owners";
            referencedColumns: ["horse_id", "stable_id"];
          },
        ];
      };
      bookings: {
        Row: {
          accepted_at: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          created_at: string;
          horse_id: number | null;
          hour: number;
          id: number;
          instructor_id: number;
          rejected_at: string | null;
          rejection_reason: string | null;
          rejection_source: string | null;
          rider_id: string | null;
          schedule_day_id: number;
          status: string;
        };
        Insert: {
          accepted_at?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          created_at?: string;
          horse_id?: number | null;
          hour: number;
          id?: never;
          instructor_id: number;
          rejected_at?: string | null;
          rejection_reason?: string | null;
          rejection_source?: string | null;
          rider_id?: string | null;
          schedule_day_id: number;
          status?: string;
        };
        Update: {
          accepted_at?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          created_at?: string;
          horse_id?: number | null;
          hour?: number;
          id?: never;
          instructor_id?: number;
          rejected_at?: string | null;
          rejection_reason?: string | null;
          rejection_source?: string | null;
          rider_id?: string | null;
          schedule_day_id?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookings_horse_fkey";
            columns: ["horse_id"];
            isOneToOne: false;
            referencedRelation: "horses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookings_instructor_fkey";
            columns: ["instructor_id"];
            isOneToOne: false;
            referencedRelation: "instructors";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookings_rider_id_fkey";
            columns: ["rider_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookings_schedule_day_fkey";
            columns: ["schedule_day_id"];
            isOneToOne: false;
            referencedRelation: "schedule_days";
            referencedColumns: ["id"];
          },
        ];
      };
      extra_costs: {
        Row: {
          amount: number;
          created_at: string;
          id: number;
          month: string;
          name: string;
          rider_id: string;
          stable_id: number;
          updated_at: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          id?: never;
          month: string;
          name: string;
          rider_id: string;
          stable_id: number;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: never;
          month?: string;
          name?: string;
          rider_id?: string;
          stable_id?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "extra_costs_rider_id_fkey";
            columns: ["rider_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "extra_costs_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      horse_owners: {
        Row: {
          created_at: string;
          horse_id: number;
          rider_id: string | null;
          stable_id: number;
        };
        Insert: {
          created_at?: string;
          horse_id: number;
          rider_id?: string | null;
          stable_id: number;
        };
        Update: {
          created_at?: string;
          horse_id?: number;
          rider_id?: string | null;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "horse_owners_horse_fkey";
            columns: ["horse_id", "stable_id"];
            isOneToOne: true;
            referencedRelation: "horses";
            referencedColumns: ["id", "stable_id"];
          },
          {
            foreignKeyName: "horse_owners_rider_id_fkey";
            columns: ["rider_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "horse_owners_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      horse_stays: {
        Row: {
          arrival_day: string;
          created_at: string;
          departure_day: string | null;
          departure_set_at: string | null;
          departure_set_by: string | null;
          horse_id: number;
          id: number;
          stable_id: number;
        };
        Insert: {
          arrival_day: string;
          created_at?: string;
          departure_day?: string | null;
          departure_set_at?: string | null;
          departure_set_by?: string | null;
          horse_id: number;
          id?: never;
          stable_id: number;
        };
        Update: {
          arrival_day?: string;
          created_at?: string;
          departure_day?: string | null;
          departure_set_at?: string | null;
          departure_set_by?: string | null;
          horse_id?: number;
          id?: never;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "horse_stays_horse_fkey";
            columns: ["horse_id", "stable_id"];
            isOneToOne: false;
            referencedRelation: "horse_owners";
            referencedColumns: ["horse_id", "stable_id"];
          },
        ];
      };
      horses: {
        Row: {
          active: boolean;
          created_at: string;
          id: number;
          kind: string;
          name: string;
          notes: string | null;
          stable_id: number;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          id?: never;
          kind?: string;
          name: string;
          notes?: string | null;
          stable_id: number;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          id?: never;
          kind?: string;
          name?: string;
          notes?: string | null;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "horses_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      instructor_invitations: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          email: string;
          email_reserved_at: string | null;
          email_sent_at: string | null;
          expires_at: string;
          id: number;
          instructor_id: number | null;
          revoked_at: string | null;
          stable_id: number;
          token_hash: string;
        };
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          email: string;
          email_reserved_at?: string | null;
          email_sent_at?: string | null;
          expires_at?: string;
          id?: never;
          instructor_id?: number | null;
          revoked_at?: string | null;
          stable_id: number;
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          email?: string;
          email_reserved_at?: string | null;
          email_sent_at?: string | null;
          expires_at?: string;
          id?: never;
          instructor_id?: number | null;
          revoked_at?: string | null;
          stable_id?: number;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "instructor_invitations_instructor_fkey";
            columns: ["instructor_id", "stable_id"];
            isOneToOne: false;
            referencedRelation: "instructors";
            referencedColumns: ["id", "stable_id"];
          },
          {
            foreignKeyName: "instructor_invitations_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      instructors: {
        Row: {
          account_id: string | null;
          active: boolean;
          arranges_schedule: boolean;
          created_at: string;
          detached_at: string | null;
          id: number;
          name: string;
          stable_id: number;
        };
        Insert: {
          account_id?: string | null;
          active?: boolean;
          arranges_schedule?: boolean;
          created_at?: string;
          detached_at?: string | null;
          id?: never;
          name: string;
          stable_id: number;
        };
        Update: {
          account_id?: string | null;
          active?: boolean;
          arranges_schedule?: boolean;
          created_at?: string;
          detached_at?: string | null;
          id?: never;
          name?: string;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "instructors_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "instructors_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      invitation_email_attempts: {
        Row: {
          attempted_at: string;
          email_hash: string;
          id: number;
          stable_id: number;
        };
        Insert: {
          attempted_at?: string;
          email_hash: string;
          id?: never;
          stable_id: number;
        };
        Update: {
          attempted_at?: string;
          email_hash?: string;
          id?: never;
          stable_id?: number;
        };
        Relationships: [];
      };
      notification_views: {
        Row: {
          profile_id: string;
          seen_at: string;
        };
        Insert: {
          profile_id: string;
          seen_at: string;
        };
        Update: {
          profile_id?: string;
          seen_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_views_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          booking_id: number | null;
          created_at: string;
          horse_id: number | null;
          id: number;
          kind: string;
          reason: string | null;
          recipient_id: string;
        };
        Insert: {
          booking_id?: number | null;
          created_at?: string;
          horse_id?: number | null;
          id?: never;
          kind: string;
          reason?: string | null;
          recipient_id: string;
        };
        Update: {
          booking_id?: number | null;
          created_at?: string;
          horse_id?: number | null;
          id?: never;
          kind?: string;
          reason?: string | null;
          recipient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_booking_id_fkey";
            columns: ["booking_id"];
            isOneToOne: false;
            referencedRelation: "bookings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_horse_id_fkey";
            columns: ["horse_id"];
            isOneToOne: false;
            referencedRelation: "horses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      places: {
        Row: {
          active: boolean;
          created_at: string;
          id: number;
          name: string;
          stable_id: number;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          id?: never;
          name: string;
          stable_id: number;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          id?: never;
          name?: string;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "places_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string | null;
          id: string;
          role: string;
        };
        Insert: {
          created_at?: string;
          full_name?: string | null;
          id: string;
          role: string;
        };
        Update: {
          created_at?: string;
          full_name?: string | null;
          id?: string;
          role?: string;
        };
        Relationships: [];
      };
      rates: {
        Row: {
          amount: number | null;
          from_month: string;
          id: number;
          kind: string;
          rider_id: string | null;
          stable_id: number;
        };
        Insert: {
          amount?: number | null;
          from_month: string;
          id?: never;
          kind?: string;
          rider_id?: string | null;
          stable_id: number;
        };
        Update: {
          amount?: number | null;
          from_month?: string;
          id?: never;
          kind?: string;
          rider_id?: string | null;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "rates_rider_id_fkey";
            columns: ["rider_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rates_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      schedule_day_horses: {
        Row: {
          created_at: string;
          horse_id: number;
          schedule_day_id: number;
          stable_id: number;
        };
        Insert: {
          created_at?: string;
          horse_id: number;
          schedule_day_id: number;
          stable_id: number;
        };
        Update: {
          created_at?: string;
          horse_id?: number;
          schedule_day_id?: number;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_day_horses_day_fkey";
            columns: ["schedule_day_id", "stable_id"];
            isOneToOne: false;
            referencedRelation: "schedule_days";
            referencedColumns: ["id", "stable_id"];
          },
          {
            foreignKeyName: "schedule_day_horses_horse_fkey";
            columns: ["horse_id", "stable_id"];
            isOneToOne: false;
            referencedRelation: "horses";
            referencedColumns: ["id", "stable_id"];
          },
        ];
      };
      schedule_day_instructors: {
        Row: {
          created_at: string;
          instructor_id: number;
          schedule_day_id: number;
          stable_id: number;
        };
        Insert: {
          created_at?: string;
          instructor_id: number;
          schedule_day_id: number;
          stable_id: number;
        };
        Update: {
          created_at?: string;
          instructor_id?: number;
          schedule_day_id?: number;
          stable_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_day_instructors_day_fkey";
            columns: ["schedule_day_id", "stable_id"];
            isOneToOne: false;
            referencedRelation: "schedule_days";
            referencedColumns: ["id", "stable_id"];
          },
          {
            foreignKeyName: "schedule_day_instructors_instructor_fkey";
            columns: ["instructor_id", "stable_id"];
            isOneToOne: false;
            referencedRelation: "instructors";
            referencedColumns: ["id", "stable_id"];
          },
        ];
      };
      schedule_days: {
        Row: {
          close_hour: number;
          created_at: string;
          day: string;
          id: number;
          open_hour: number;
          stable_id: number;
          updated_at: string;
        };
        Insert: {
          close_hour: number;
          created_at?: string;
          day: string;
          id?: never;
          open_hour: number;
          stable_id: number;
          updated_at?: string;
        };
        Update: {
          close_hour?: number;
          created_at?: string;
          day?: string;
          id?: never;
          open_hour?: number;
          stable_id?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_days_stable_id_fkey";
            columns: ["stable_id"];
            isOneToOne: false;
            referencedRelation: "stables";
            referencedColumns: ["id"];
          },
        ];
      };
      schedule_slots: {
        Row: {
          hour: number;
          instructor_id: number;
          kind: string;
          place_id: number;
          schedule_day_id: number;
          seats: number;
        };
        Insert: {
          hour: number;
          instructor_id: number;
          kind?: string;
          place_id: number;
          schedule_day_id: number;
          seats?: number;
        };
        Update: {
          hour?: number;
          instructor_id?: number;
          kind?: string;
          place_id?: number;
          schedule_day_id?: number;
          seats?: number;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_slots_day_instructor_fkey";
            columns: ["schedule_day_id", "instructor_id"];
            isOneToOne: false;
            referencedRelation: "schedule_day_instructors";
            referencedColumns: ["schedule_day_id", "instructor_id"];
          },
          {
            foreignKeyName: "schedule_slots_place_id_fkey";
            columns: ["place_id"];
            isOneToOne: false;
            referencedRelation: "places";
            referencedColumns: ["id"];
          },
        ];
      };
      stables: {
        Row: {
          city: string;
          created_at: string;
          description: string | null;
          id: number;
          name: string;
          owner_id: string;
        };
        Insert: {
          city: string;
          created_at?: string;
          description?: string | null;
          id?: never;
          name: string;
          owner_id: string;
        };
        Update: {
          city?: string;
          created_at?: string;
          description?: string | null;
          id?: never;
          name?: string;
          owner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stables_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_booking: { Args: { p_booking_id: number }; Returns: string };
      accept_instructor_invitation: {
        Args: { p_confirmed?: boolean; p_token: string };
        Returns: number;
      };
      add_boarding_horse: {
        Args: { p_arrival: string; p_name: string; p_rider_email: string };
        Returns: number;
      };
      add_horse_stay: {
        Args: { p_arrival: string; p_horse_id: number };
        Returns: number;
      };
      assign_my_slot_horse: {
        Args: { p_booking_id: number; p_horse_id?: number };
        Returns: undefined;
      };
      count_pending_bookings: { Args: never; Returns: number };
      create_stable: {
        Args: { p_city: string; p_name: string };
        Returns: number;
      };
      detach_my_instructor: {
        Args: never;
        Returns: {
          instructor_name: string;
          stable_name: string;
        }[];
      };
      find_rider_by_email: { Args: { p_email: string }; Returns: string };
      get_my_month_bookings: {
        Args: { p_from: string; p_to: string };
        Returns: {
          anonymised: boolean;
          boarder: boolean;
          day: string;
          horse_name: string;
          hour: number;
          rider_key: string;
          rider_name: string;
        }[];
      };
      get_my_notifications: {
        Args: never;
        Returns: {
          booking_id: number;
          created_at: string;
          day: string;
          horse_name: string;
          hour: number;
          id: number;
          instructor_name: string;
          kind: string;
          reason: string;
          rider_name: string;
          stable_name: string;
        }[];
      };
      get_my_slot_bookings: {
        Args: { p_from: string };
        Returns: {
          anonymised: boolean;
          booking_id: number;
          day: string;
          horse_id: number;
          horse_name: string;
          hour: number;
          own: boolean;
          rider_name: string;
        }[];
      };
      get_my_slot_horse_options: {
        Args: { p_from: string };
        Returns: {
          booking_id: number;
          horse_id: number;
          horse_name: string;
          taken: boolean;
        }[];
      };
      get_pending_bookings: {
        Args: never;
        Returns: {
          booking_id: number;
          created_at: string;
          day: string;
          hour: number;
          instructor_id: number;
          instructor_name: string;
          kind: string;
          place_name: string;
          rejected_before: boolean;
          rider_email: string;
          rider_id: string;
          rider_name: string;
          seats: number;
          taken: number;
        }[];
      };
      get_place_occupancy: {
        Args: { p_day: string; p_stable_id: number };
        Returns: {
          hour: number;
          instructor_id: number;
          instructor_name: string;
          kind: string;
          place_id: number;
          taken: number;
        }[];
      };
      get_slot_occupancy: {
        Args: { p_day: string; p_stable_id: number };
        Returns: {
          hour: number;
          instructor_id: number;
          taken: number;
          waiting: number;
        }[];
      };
      get_stable_boarding_horses: {
        Args: never;
        Returns: {
          arrival_day: string;
          departure_day: string;
          departure_set_by: string;
          horse_id: number;
          horse_name: string;
          rider_email: string;
          rider_id: string;
          rider_name: string;
          stay_id: number;
        }[];
      };
      invitation_by_token: {
        Args: { p_token: string };
        Returns: {
          email: string;
          email_registered: boolean;
          own_stable: boolean;
          stable_name: string;
          state: string;
        }[];
      };
      invite_instructor: {
        Args: { p_email: string };
        Returns: {
          expires_at: string;
          invitation_id: number;
          token: string;
        }[];
      };
      list_instructor_accounts: {
        Args: never;
        Returns: {
          arranges_schedule: boolean;
          email: string;
          instructor_id: number;
          owner: boolean;
        }[];
      };
      list_instructor_invitations: {
        Args: never;
        Returns: {
          email: string;
          email_sent_at: string;
          expires_at: string;
          id: number;
        }[];
      };
      mark_invitation_email_sent: {
        Args: { p_invitation_id: number };
        Returns: boolean;
      };
      mark_notifications_seen: { Args: never; Returns: string };
      my_instructor: {
        Args: never;
        Returns: {
          active: boolean;
          arranges_schedule: boolean;
          id: number;
          name: string;
          stable_name: string;
          stable_owner_id: string;
        }[];
      };
      my_instructor_invitations: {
        Args: never;
        Returns: {
          stable_name: string;
        }[];
      };
      reject_booking: {
        Args: { p_booking_id: number; p_reason: string };
        Returns: string;
      };
      reserve_invitation_email: {
        Args: { p_invitation_id: number };
        Returns: boolean;
      };
      revoke_invitation: { Args: { p_invitation_id: number }; Returns: boolean };
      save_schedule_day: {
        Args: {
          p_close_hour: number;
          p_day: string;
          p_horse_ids: number[];
          p_instructor_ids: number[];
          p_open_hour: number;
          p_seats?: Json;
        };
        Returns: number;
      };
      schedule_stable_id: { Args: never; Returns: number };
      search_stables: {
        Args: { p_term: string };
        Returns: {
          city: string;
          created_at: string;
          description: string | null;
          id: number;
          name: string;
          owner_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "stables";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      set_schedule_permission: {
        Args: { p_granted: boolean; p_instructor_id: number };
        Returns: undefined;
      };
      set_stay_departure: {
        Args: { p_departure: string; p_stay_id: number };
        Returns: number;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
