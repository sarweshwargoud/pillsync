export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          target_id: string | null
          target_type: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      caregiver_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          can_manage_stock: boolean
          caregiver_id: string
          id: string
          patient_id: string
          relationship: string | null
          removed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          can_manage_stock?: boolean
          caregiver_id: string
          id?: string
          patient_id: string
          relationship?: string | null
          removed_at?: string | null
          status?: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          can_manage_stock?: boolean
          caregiver_id?: string
          id?: string
          patient_id?: string
          relationship?: string | null
          removed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "caregiver_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caregiver_assignments_caregiver_id_fkey"
            columns: ["caregiver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caregiver_assignments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dose_logs: {
        Row: {
          actual_time: string | null
          created_at: string
          id: string
          medication_id: string
          patient_id: string
          quantity_consumed: number
          schedule_id: string | null
          scheduled_for: string
          snoozed_until: string | null
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_time?: string | null
          created_at?: string
          id?: string
          medication_id: string
          patient_id: string
          quantity_consumed?: number
          schedule_id?: string | null
          scheduled_for: string
          snoozed_until?: string | null
          source?: string
          status: string
          updated_at?: string
        }
        Update: {
          actual_time?: string | null
          created_at?: string
          id?: string
          medication_id?: string
          patient_id?: string
          quantity_consumed?: number
          schedule_id?: string | null
          scheduled_for?: string
          snoozed_until?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dose_logs_medication_id_fkey"
            columns: ["medication_id"]
            isOneToOne: false
            referencedRelation: "medications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dose_logs_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dose_logs_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "medication_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      medication_schedules: {
        Row: {
          created_at: string
          days_of_week: number[]
          id: string
          is_active: boolean
          medication_id: string
          patient_id: string
          time_of_day: string
          timezone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          days_of_week?: number[]
          id?: string
          is_active?: boolean
          medication_id: string
          patient_id: string
          time_of_day: string
          timezone?: string
        }
        Update: {
          created_at?: string
          days_of_week?: number[]
          id?: string
          is_active?: boolean
          medication_id?: string
          patient_id?: string
          time_of_day?: string
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "medication_schedules_medication_id_fkey"
            columns: ["medication_id"]
            isOneToOne: false
            referencedRelation: "medications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medication_schedules_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      medications: {
        Row: {
          category: string
          created_at: string
          dosage: string
          dose_quantity: number
          end_date: string | null
          food_instructions: string
          frequency: string
          id: string
          image_path: string | null
          initial_quantity: number
          is_active: boolean
          low_stock_days: number
          name: string
          notes: string | null
          patient_id: string
          prescription_id: string | null
          quantity_available: number
          refill_lead_days: number
          start_date: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          dosage?: string
          dose_quantity?: number
          end_date?: string | null
          food_instructions?: string
          frequency?: string
          id?: string
          image_path?: string | null
          initial_quantity?: number
          is_active?: boolean
          low_stock_days?: number
          name: string
          notes?: string | null
          patient_id: string
          prescription_id?: string | null
          quantity_available?: number
          refill_lead_days?: number
          start_date?: string
          unit?: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          dosage?: string
          dose_quantity?: number
          end_date?: string | null
          food_instructions?: string
          frequency?: string
          id?: string
          image_path?: string | null
          initial_quantity?: number
          is_active?: boolean
          low_stock_days?: number
          name?: string
          notes?: string | null
          patient_id?: string
          prescription_id?: string | null
          quantity_available?: number
          refill_lead_days?: number
          start_date?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "medications_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medications_prescription_id_fkey"
            columns: ["prescription_id"]
            isOneToOne: false
            referencedRelation: "prescriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          channel: string
          created_at: string
          detail: string | null
          id: string
          notification_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          detail?: string | null
          id?: string
          notification_id: string
          status: string
          user_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          detail?: string | null
          id?: string
          notification_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          caregiver_alerts: boolean
          email_enabled: boolean
          in_app_enabled: boolean
          missed_dose_alerts: boolean
          push_enabled: boolean
          refill_alerts: boolean
          reminder_alerts: boolean
          sms_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caregiver_alerts?: boolean
          email_enabled?: boolean
          in_app_enabled?: boolean
          missed_dose_alerts?: boolean
          push_enabled?: boolean
          refill_alerts?: boolean
          reminder_alerts?: boolean
          sms_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          caregiver_alerts?: boolean
          email_enabled?: boolean
          in_app_enabled?: boolean
          missed_dose_alerts?: boolean
          push_enabled?: boolean
          refill_alerts?: boolean
          reminder_alerts?: boolean
          sms_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          dedupe_key: string | null
          id: string
          is_read: boolean
          message: string
          notification_type: string
          related_medication_id: string | null
          related_patient_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key?: string | null
          id?: string
          is_read?: boolean
          message?: string
          notification_type: string
          related_medication_id?: string | null
          related_patient_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          dedupe_key?: string | null
          id?: string
          is_read?: boolean
          message?: string
          notification_type?: string
          related_medication_id?: string | null
          related_patient_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_related_medication_id_fkey"
            columns: ["related_medication_id"]
            isOneToOne: false
            referencedRelation: "medications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_related_patient_id_fkey"
            columns: ["related_patient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prescriptions: {
        Row: {
          error_message: string | null
          extracted_data: Json | null
          extracted_text: string | null
          file_name: string | null
          file_path: string | null
          id: string
          mime_type: string | null
          patient_id: string
          uploaded_at: string
          verification_status: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          error_message?: string | null
          extracted_data?: Json | null
          extracted_text?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          mime_type?: string | null
          patient_id: string
          uploaded_at?: string
          verification_status?: string
          verified_at?: string | null
        }
        Update: {
          error_message?: string | null
          extracted_data?: Json | null
          extracted_text?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          mime_type?: string | null
          patient_id?: string
          uploaded_at?: string
          verification_status?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prescriptions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          date_of_birth: string | null
          email: string
          full_name: string
          id: string
          is_active: boolean
          is_demo: boolean
          phone: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          date_of_birth?: string | null
          email?: string
          full_name?: string
          id: string
          is_active?: boolean
          is_demo?: boolean
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          date_of_birth?: string | null
          email?: string
          full_name?: string
          id?: string
          is_active?: boolean
          is_demo?: boolean
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_adjustments: {
        Row: {
          change_amount: number
          created_at: string
          created_by: string | null
          id: string
          medication_id: string
          note: string | null
          patient_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          change_amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          medication_id: string
          note?: string | null
          patient_id: string
          reason: string
        }
        Update: {
          change_amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          medication_id?: string
          note?: string | null
          patient_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_medication_id_fkey"
            columns: ["medication_id"]
            isOneToOne: false
            referencedRelation: "medications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          caregiver_missed_alerts_enabled: boolean
          expiry_alerts_enabled: boolean
          id: number
          low_stock_alerts_enabled: boolean
          missed_dose_grace_minutes: number
          reminder_window_minutes: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          caregiver_missed_alerts_enabled?: boolean
          expiry_alerts_enabled?: boolean
          id?: number
          low_stock_alerts_enabled?: boolean
          missed_dose_grace_minutes?: number
          reminder_window_minutes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          caregiver_missed_alerts_enabled?: boolean
          expiry_alerts_enabled?: boolean
          id?: number
          low_stock_alerts_enabled?: boolean
          missed_dose_grace_minutes?: number
          reminder_window_minutes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "system_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_platform_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      caregiver_patient_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      patient_caregiver_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      process_medication_reminders: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      seed_demo_all: { Args: Record<PropertyKey, never>; Returns: Json }
      seed_demo_data: { Args: Record<PropertyKey, never>; Returns: Json }
      seed_demo_patient: {
        Args: {
          _meds: Json
          _miss_every: number
          _patient: string
          _tz: string
        }
        Returns: undefined
      }
      stock_manager_patient_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
    }
    Enums: {
      app_role: "patient" | "caregiver" | "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["patient", "caregiver", "admin"],
    },
  },
} as const
