// Generado por scripts/gen-db-types-local.ts. NO editar a mano.
// Con el proyecto de Supabase enlazado se reemplaza con `npm run db:types`.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13"
  }
  public: {
    Tables: {
      announcement_views: {
        Row: {
          user_id: string
          announcement_id: string
        }
        Insert: {
          user_id?: string
          announcement_id: string
        }
        Update: {
          user_id?: string
          announcement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_views_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          id: string
          variant_id: string | null
          offer_linked: boolean
          title: string
          body: string
          image_url: string | null
          button_label: string
          destination: string | null
          starts_at: string | null
          ends_at: string | null
          status: string
          created_at: string
          requires_discount: boolean
        }
        Insert: {
          id?: string
          variant_id?: string | null
          offer_linked?: boolean
          title: string
          body?: string
          image_url?: string | null
          button_label?: string
          destination?: string | null
          starts_at?: string | null
          ends_at?: string | null
          status?: string
          created_at?: string
          requires_discount?: boolean
        }
        Update: {
          id?: string
          variant_id?: string | null
          offer_linked?: boolean
          title?: string
          body?: string
          image_url?: string | null
          button_label?: string
          destination?: string | null
          starts_at?: string | null
          ends_at?: string | null
          status?: string
          created_at?: string
          requires_discount?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "announcements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          id: number
          occurred_at: string
          actor_id: string | null
          action: string
          table_name: string
          record_id: string | null
          old_data: Json | null
          new_data: Json | null
          branch_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          occurred_at?: string
          actor_id?: string | null
          action: string
          table_name: string
          record_id?: string | null
          old_data?: Json | null
          new_data?: Json | null
          branch_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          occurred_at?: string
          actor_id?: string | null
          action?: string
          table_name?: string
          record_id?: string | null
          old_data?: Json | null
          new_data?: Json | null
          branch_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          id: string
          code: string
          name: string
          address: string | null
          phone: string | null
          is_default: boolean
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code: string
          name: string
          address?: string | null
          phone?: string | null
          is_default?: boolean
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          name?: string
          address?: string | null
          phone?: string | null
          is_default?: boolean
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      brands: {
        Row: {
          id: string
          name: string
          slug: string
          logo_url: string | null
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          logo_url?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          logo_url?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      business_hours: {
        Row: {
          id: string
          branch_id: string
          weekday: number
          opens_at: string
          closes_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          branch_id?: string
          weekday: number
          opens_at: string
          closes_at: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          branch_id?: string
          weekday?: number
          opens_at?: string
          closes_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_hours_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          id: string
          code: string
          branch_id: string
          status: string
          opened_by: string
          opened_at: string
          opening_amount: number
          closed_by: string | null
          closed_at: string | null
          expected_cash: number | null
          counted_cash: number | null
          difference: number | null
          summary: Json | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code?: string
          branch_id?: string
          status?: string
          opened_by: string
          opened_at?: string
          opening_amount: number
          closed_by?: string | null
          closed_at?: string | null
          expected_cash?: number | null
          counted_cash?: number | null
          difference?: number | null
          summary?: Json | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          branch_id?: string
          status?: string
          opened_by?: string
          opened_at?: string
          opening_amount?: number
          closed_by?: string | null
          closed_at?: string | null
          expected_cash?: number | null
          counted_cash?: number | null
          difference?: number | null
          summary?: Json | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_sessions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          id: string
          name: string
          slug: string
          sort_order: number
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          sort_order?: number
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          sort_order?: number
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      credit_note_items: {
        Row: {
          id: string
          credit_note_id: string
          invoice_item_id: string
          quantity: number
          amount: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          credit_note_id: string
          invoice_item_id: string
          quantity: number
          amount: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          credit_note_id?: string
          invoice_item_id?: string
          quantity?: number
          amount?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_note_items_credit_note_id_fkey"
            columns: ["credit_note_id"]
            isOneToOne: false
            referencedRelation: "credit_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_note_items_invoice_item_id_fkey"
            columns: ["invoice_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_items"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_notes: {
        Row: {
          id: string
          code: string
          branch_id: string
          invoice_id: string
          reason: string
          total: number
          applied_to_balance: number
          refund_amount: number
          refund_method: string | null
          cash_session_id: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code: string
          branch_id?: string
          invoice_id: string
          reason: string
          total: number
          applied_to_balance?: number
          refund_amount?: number
          refund_method?: string | null
          cash_session_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          branch_id?: string
          invoice_id?: string
          reason?: string
          total?: number
          applied_to_balance?: number
          refund_amount?: number
          refund_method?: string | null
          cash_session_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_notes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          id: string
          branch_id: string
          user_id: string | null
          full_name: string
          phone: string
          email: string | null
          address: string | null
          customer_type: string
          rnc: string | null
          notes: string | null
          active: boolean
          created_at: string
          updated_at: string
          business_name: string | null
          credit_limit: number | null
          credit_days: number
        }
        Insert: {
          id?: string
          branch_id?: string
          user_id?: string | null
          full_name: string
          phone: string
          email?: string | null
          address?: string | null
          customer_type?: string
          rnc?: string | null
          notes?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
          business_name?: string | null
          credit_limit?: number | null
          credit_days?: number
        }
        Update: {
          id?: string
          branch_id?: string
          user_id?: string | null
          full_name?: string
          phone?: string
          email?: string | null
          address?: string | null
          customer_type?: string
          rnc?: string | null
          notes?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
          business_name?: string | null
          credit_limit?: number | null
          credit_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "customers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      document_counters: {
        Row: {
          branch_id: string
          doc_type: string
          prefix: string
          last_value: number
          created_at: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          doc_type: string
          prefix: string
          last_value?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          doc_type?: string
          prefix?: string
          last_value?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_counters_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      import_jobs: {
        Row: {
          id: string
          branch_id: string
          file_name: string
          status: string
          row_count: number
          summary: Json
          created_by: string | null
          reverted_at: string | null
          reverted_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          branch_id?: string
          file_name: string
          status?: string
          row_count?: number
          summary?: Json
          created_by?: string | null
          reverted_at?: string | null
          reverted_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          branch_id?: string
          file_name?: string
          status?: string
          row_count?: number
          summary?: Json
          created_by?: string | null
          reverted_at?: string | null
          reverted_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_jobs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_item_lots: {
        Row: {
          id: string
          invoice_item_id: string
          lot_id: string
          quantity_ml: number
          unit_cost: number
          cost: number
          returned_ml: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          invoice_item_id: string
          lot_id: string
          quantity_ml: number
          unit_cost: number
          cost: number
          returned_ml?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          invoice_item_id?: string
          lot_id?: string
          quantity_ml?: number
          unit_cost?: number
          cost?: number
          returned_ml?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_item_lots_invoice_item_id_fkey"
            columns: ["invoice_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_item_lots_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "stock_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          id: string
          invoice_id: string
          line_no: number
          variant_id: string
          sku: string
          product_name: string
          variant_label: string
          sale_unit: string
          quantity: number
          list_price: number
          unit_price: number
          discount: number
          line_total: number
          returned_quantity: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          invoice_id: string
          line_no: number
          variant_id: string
          sku: string
          product_name: string
          variant_label: string
          sale_unit?: string
          quantity: number
          list_price: number
          unit_price: number
          discount?: number
          line_total: number
          returned_quantity?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          invoice_id?: string
          line_no?: number
          variant_id?: string
          sku?: string
          product_name?: string
          variant_label?: string
          sale_unit?: string
          quantity?: number
          list_price?: number
          unit_price?: number
          discount?: number
          line_total?: number
          returned_quantity?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          id: string
          code: string
          branch_id: string
          cash_session_id: string | null
          order_id: string | null
          customer_id: string | null
          customer_name: string
          customer_phone: string | null
          customer_rnc: string | null
          fiscal_type: string | null
          ncf: string | null
          price_list: string
          status: string
          currency_code: string
          subtotal: number
          line_discount_total: number
          invoice_discount: number
          discount_reason: string | null
          discount_by: string | null
          shipping_cost: number
          tax_rate: number
          prices_include_tax: boolean
          tax_total: number
          total: number
          paid_total: number
          refunded_total: number
          balance: number
          change_given: number
          notes: string | null
          cashier_id: string
          voided_at: string | null
          voided_by: string | null
          void_reason: string | null
          created_at: string
          updated_at: string
          due_date: string | null
        }
        Insert: {
          id?: string
          code: string
          branch_id?: string
          cash_session_id?: string | null
          order_id?: string | null
          customer_id?: string | null
          customer_name?: string
          customer_phone?: string | null
          customer_rnc?: string | null
          fiscal_type?: string | null
          ncf?: string | null
          price_list?: string
          status?: string
          currency_code?: string
          subtotal: number
          line_discount_total?: number
          invoice_discount?: number
          discount_reason?: string | null
          discount_by?: string | null
          shipping_cost?: number
          tax_rate?: number
          prices_include_tax?: boolean
          tax_total?: number
          total: number
          paid_total?: number
          refunded_total?: number
          balance?: number
          change_given?: number
          notes?: string | null
          cashier_id: string
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
          updated_at?: string
          due_date?: string | null
        }
        Update: {
          id?: string
          code?: string
          branch_id?: string
          cash_session_id?: string | null
          order_id?: string | null
          customer_id?: string | null
          customer_name?: string
          customer_phone?: string | null
          customer_rnc?: string | null
          fiscal_type?: string | null
          ncf?: string | null
          price_list?: string
          status?: string
          currency_code?: string
          subtotal?: number
          line_discount_total?: number
          invoice_discount?: number
          discount_reason?: string | null
          discount_by?: string | null
          shipping_cost?: number
          tax_rate?: number
          prices_include_tax?: boolean
          tax_total?: number
          total?: number
          paid_total?: number
          refunded_total?: number
          balance?: number
          change_given?: number
          notes?: string | null
          cashier_id?: string
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
          updated_at?: string
          due_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_discount_by_fkey"
            columns: ["discount_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          id: number
          order_id: string
          status: string
          actor_id: string | null
          note: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          order_id: string
          status: string
          actor_id?: string | null
          note?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          order_id?: string
          status?: string
          actor_id?: string | null
          note?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          variant_id: string
          product_name: string
          variant_label: string
          quantity: number
          unit_price: number
          line_total: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          order_id: string
          variant_id: string
          product_name: string
          variant_label: string
          quantity: number
          unit_price: number
          line_total: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          order_id?: string
          variant_id?: string
          product_name?: string
          variant_label?: string
          quantity?: number
          unit_price?: number
          line_total?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          id: string
          number: string
          branch_id: string
          customer_id: string | null
          user_id: string | null
          channel: string
          kind: string
          status: string
          customer_name: string
          customer_phone: string
          delivery_method: string
          delivery_zone: string | null
          delivery_address: string | null
          notes: string | null
          currency_code: string
          subtotal: number
          discount_total: number
          shipping_cost: number
          total: number
          scheduled: boolean
          ip_hash: string | null
          created_at: string
          updated_at: string
          invoice_id: string | null
        }
        Insert: {
          id?: string
          number?: string
          branch_id?: string
          customer_id?: string | null
          user_id?: string | null
          channel?: string
          kind?: string
          status?: string
          customer_name: string
          customer_phone: string
          delivery_method: string
          delivery_zone?: string | null
          delivery_address?: string | null
          notes?: string | null
          currency_code?: string
          subtotal: number
          discount_total?: number
          shipping_cost?: number
          total: number
          scheduled?: boolean
          ip_hash?: string | null
          created_at?: string
          updated_at?: string
          invoice_id?: string | null
        }
        Update: {
          id?: string
          number?: string
          branch_id?: string
          customer_id?: string | null
          user_id?: string | null
          channel?: string
          kind?: string
          status?: string
          customer_name?: string
          customer_phone?: string
          delivery_method?: string
          delivery_zone?: string | null
          delivery_address?: string | null
          notes?: string | null
          currency_code?: string
          subtotal?: number
          discount_total?: number
          shipping_cost?: number
          total?: number
          scheduled?: boolean
          ip_hash?: string | null
          created_at?: string
          updated_at?: string
          invoice_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          id: string
          invoice_id: string
          branch_id: string
          cash_session_id: string | null
          kind: string
          method: string
          amount: number
          tendered: number | null
          reference: string | null
          received_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          invoice_id: string
          branch_id?: string
          cash_session_id?: string | null
          kind?: string
          method: string
          amount: number
          tendered?: number | null
          reference?: string | null
          received_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          invoice_id?: string
          branch_id?: string
          cash_session_id?: string | null
          kind?: string
          method?: string
          amount?: number
          tendered?: number | null
          reference?: string | null
          received_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          code: string
          name: string
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          code: string
          name: string
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          code?: string
          name?: string
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      price_tiers: {
        Row: {
          id: string
          variant_id: string
          min_qty: number
          max_qty: number | null
          unit_price: number
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          variant_id: string
          min_qty: number
          max_qty?: number | null
          unit_price: number
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          variant_id?: string
          min_qty?: number
          max_qty?: number | null
          unit_price?: number
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_tiers_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          id: string
          product_id: string
          sku: string
          barcode: string | null
          kind: string
          size_ml: number
          retail_price: number
          compare_at_price: number | null
          source_variant_id: string | null
          sort_order: number
          active: boolean
          created_at: string
          updated_at: string
          min_stock: number
          import_job_id: string | null
        }
        Insert: {
          id?: string
          product_id: string
          sku: string
          barcode?: string | null
          kind?: string
          size_ml: number
          retail_price: number
          compare_at_price?: number | null
          source_variant_id?: string | null
          sort_order?: number
          active?: boolean
          created_at?: string
          updated_at?: string
          min_stock?: number
          import_job_id?: string | null
        }
        Update: {
          id?: string
          product_id?: string
          sku?: string
          barcode?: string | null
          kind?: string
          size_ml?: number
          retail_price?: number
          compare_at_price?: number | null
          source_variant_id?: string | null
          sort_order?: number
          active?: boolean
          created_at?: string
          updated_at?: string
          min_stock?: number
          import_job_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_import_job_id_fkey"
            columns: ["import_job_id"]
            isOneToOne: false
            referencedRelation: "import_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_source_variant_id_fkey"
            columns: ["source_variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          id: string
          slug: string
          name: string
          brand_id: string | null
          category_id: string | null
          gender: string
          concentration: string | null
          description: string | null
          notes_top: string[]
          notes_heart: string[]
          notes_base: string[]
          image_url: string | null
          gallery: string[]
          featured: boolean
          sold_count: number
          active: boolean
          created_at: string
          updated_at: string
          import_job_id: string | null
        }
        Insert: {
          id?: string
          slug: string
          name: string
          brand_id?: string | null
          category_id?: string | null
          gender?: string
          concentration?: string | null
          description?: string | null
          notes_top?: string[]
          notes_heart?: string[]
          notes_base?: string[]
          image_url?: string | null
          gallery?: string[]
          featured?: boolean
          sold_count?: number
          active?: boolean
          created_at?: string
          updated_at?: string
          import_job_id?: string | null
        }
        Update: {
          id?: string
          slug?: string
          name?: string
          brand_id?: string | null
          category_id?: string | null
          gender?: string
          concentration?: string | null
          description?: string | null
          notes_top?: string[]
          notes_heart?: string[]
          notes_base?: string[]
          image_url?: string | null
          gallery?: string[]
          featured?: boolean
          sold_count?: number
          active?: boolean
          created_at?: string
          updated_at?: string
          import_job_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_import_job_id_fkey"
            columns: ["import_job_id"]
            isOneToOne: false
            referencedRelation: "import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          id: string
          email: string | null
          full_name: string | null
          phone: string | null
          active: boolean
          branch_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email?: string | null
          full_name?: string | null
          phone?: string | null
          active?: boolean
          branch_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string | null
          full_name?: string | null
          phone?: string | null
          active?: boolean
          branch_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_costs: {
        Row: {
          id: string
          purchase_order_id: string
          kind: string
          description: string | null
          amount: number
          currency_code: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          purchase_order_id: string
          kind: string
          description?: string | null
          amount: number
          currency_code: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          purchase_order_id?: string
          kind?: string
          description?: string | null
          amount?: number
          currency_code?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_costs_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_items: {
        Row: {
          id: string
          purchase_order_id: string
          variant_id: string
          quantity: number
          supplier_unit_cost: number
          location: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          purchase_order_id: string
          variant_id: string
          quantity: number
          supplier_unit_cost: number
          location?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          purchase_order_id?: string
          variant_id?: string
          quantity?: number
          supplier_unit_cost?: number
          location?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          id: string
          code: string
          branch_id: string
          supplier_id: string
          container_number: string | null
          order_date: string
          currency_code: string
          exchange_rate: number
          status: string
          notes: string | null
          received_at: string | null
          received_by: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code?: string
          branch_id?: string
          supplier_id: string
          container_number?: string | null
          order_date?: string
          currency_code?: string
          exchange_rate?: number
          status?: string
          notes?: string | null
          received_at?: string | null
          received_by?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          branch_id?: string
          supplier_id?: string
          container_number?: string | null
          order_date?: string
          currency_code?: string
          exchange_rate?: number
          status?: string
          notes?: string | null
          received_at?: string | null
          received_by?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_hits: {
        Row: {
          id: number
          key: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          key: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          key?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          role_code: string
          permission_code: string
          created_at: string
          updated_at: string
        }
        Insert: {
          role_code: string
          permission_code: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          role_code?: string
          permission_code?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_code_fkey"
            columns: ["permission_code"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "role_permissions_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["code"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          name: string
          level: number
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          code: string
          name: string
          level: number
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          code?: string
          name?: string
          level?: number
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      special_days: {
        Row: {
          id: string
          branch_id: string
          date: string
          label: string
          closed: boolean
          shifts: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          branch_id?: string
          date: string
          label: string
          closed?: boolean
          shifts?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          branch_id?: string
          date?: string
          label?: string
          closed?: boolean
          shifts?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "special_days_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_lots: {
        Row: {
          id: string
          code: string
          branch_id: string
          variant_id: string
          source: string
          purchase_order_id: string | null
          purchase_item_id: string | null
          supplier_id: string | null
          import_job_id: string | null
          size_ml: number
          initial_ml: number
          remaining_ml: number
          unit_cost: number
          supplier_unit_cost: number | null
          currency_code: string
          exchange_rate: number
          location: string | null
          received_at: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code?: string
          branch_id?: string
          variant_id: string
          source: string
          purchase_order_id?: string | null
          purchase_item_id?: string | null
          supplier_id?: string | null
          import_job_id?: string | null
          size_ml: number
          initial_ml: number
          remaining_ml: number
          unit_cost: number
          supplier_unit_cost?: number | null
          currency_code?: string
          exchange_rate?: number
          location?: string | null
          received_at?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          branch_id?: string
          variant_id?: string
          source?: string
          purchase_order_id?: string | null
          purchase_item_id?: string | null
          supplier_id?: string | null
          import_job_id?: string | null
          size_ml?: number
          initial_ml?: number
          remaining_ml?: number
          unit_cost?: number
          supplier_unit_cost?: number | null
          currency_code?: string
          exchange_rate?: number
          location?: string | null
          received_at?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_lots_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_lots_import_job_id_fkey"
            columns: ["import_job_id"]
            isOneToOne: false
            referencedRelation: "import_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_lots_purchase_item_id_fkey"
            columns: ["purchase_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_lots_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_lots_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_lots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          id: number
          branch_id: string
          lot_id: string
          variant_id: string
          kind: string
          quantity_ml: number
          reason: string | null
          note: string | null
          ref_type: string | null
          ref_id: string | null
          actor_id: string | null
          created_at: string
        }
        Insert: {
          id?: number
          branch_id?: string
          lot_id: string
          variant_id: string
          kind: string
          quantity_ml: number
          reason?: string | null
          note?: string | null
          ref_type?: string | null
          ref_id?: string | null
          actor_id?: string | null
          created_at?: string
        }
        Update: {
          id?: number
          branch_id?: string
          lot_id?: string
          variant_id?: string
          kind?: string
          quantity_ml?: number
          reason?: string | null
          note?: string | null
          ref_type?: string | null
          ref_id?: string | null
          actor_id?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "stock_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      store_settings: {
        Row: {
          id: number
          business_name: string
          slogan: string | null
          description: string | null
          rnc: string | null
          phone: string | null
          email: string | null
          whatsapp_number: string
          address: string | null
          directions: string | null
          map_url: string | null
          latitude: number | null
          longitude: number | null
          store_photos: string[]
          social_links: Json
          currency_code: string
          currency_symbol: string
          timezone: string
          wholesale_min_qty: number
          wholesale_public: boolean
          manual_override: string
          allow_scheduled_orders: boolean
          pickup_enabled: boolean
          delivery_enabled: boolean
          shipping_zones: Json
          free_shipping_over: number | null
          payment_methods: Json
          bank_accounts: Json
          announcement: string | null
          hero_title: string | null
          hero_subtitle: string | null
          policy_returns: string | null
          policy_warranty: string | null
          policy_privacy: string | null
          policy_terms: string | null
          created_at: string
          updated_at: string
          cost_alert_pct: number
          tax_rate: number
          prices_include_tax: boolean
          ticket_width: number
          ticket_footer: string | null
        }
        Insert: {
          id?: number
          business_name?: string
          slogan?: string | null
          description?: string | null
          rnc?: string | null
          phone?: string | null
          email?: string | null
          whatsapp_number?: string
          address?: string | null
          directions?: string | null
          map_url?: string | null
          latitude?: number | null
          longitude?: number | null
          store_photos?: string[]
          social_links?: Json
          currency_code?: string
          currency_symbol?: string
          timezone?: string
          wholesale_min_qty?: number
          wholesale_public?: boolean
          manual_override?: string
          allow_scheduled_orders?: boolean
          pickup_enabled?: boolean
          delivery_enabled?: boolean
          shipping_zones?: Json
          free_shipping_over?: number | null
          payment_methods?: Json
          bank_accounts?: Json
          announcement?: string | null
          hero_title?: string | null
          hero_subtitle?: string | null
          policy_returns?: string | null
          policy_warranty?: string | null
          policy_privacy?: string | null
          policy_terms?: string | null
          created_at?: string
          updated_at?: string
          cost_alert_pct?: number
          tax_rate?: number
          prices_include_tax?: boolean
          ticket_width?: number
          ticket_footer?: string | null
        }
        Update: {
          id?: number
          business_name?: string
          slogan?: string | null
          description?: string | null
          rnc?: string | null
          phone?: string | null
          email?: string | null
          whatsapp_number?: string
          address?: string | null
          directions?: string | null
          map_url?: string | null
          latitude?: number | null
          longitude?: number | null
          store_photos?: string[]
          social_links?: Json
          currency_code?: string
          currency_symbol?: string
          timezone?: string
          wholesale_min_qty?: number
          wholesale_public?: boolean
          manual_override?: string
          allow_scheduled_orders?: boolean
          pickup_enabled?: boolean
          delivery_enabled?: boolean
          shipping_zones?: Json
          free_shipping_over?: number | null
          payment_methods?: Json
          bank_accounts?: Json
          announcement?: string | null
          hero_title?: string | null
          hero_subtitle?: string | null
          policy_returns?: string | null
          policy_warranty?: string | null
          policy_privacy?: string | null
          policy_terms?: string | null
          created_at?: string
          updated_at?: string
          cost_alert_pct?: number
          tax_rate?: number
          prices_include_tax?: boolean
          ticket_width?: number
          ticket_footer?: string | null
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          id: string
          name: string
          contact_name: string | null
          phone: string | null
          email: string | null
          country: string | null
          currency_code: string
          payment_terms: string | null
          notes: string | null
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          contact_name?: string | null
          phone?: string | null
          email?: string | null
          country?: string | null
          currency_code?: string
          payment_terms?: string | null
          notes?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          contact_name?: string | null
          phone?: string | null
          email?: string | null
          country?: string | null
          currency_code?: string
          payment_terms?: string | null
          notes?: string | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      theme_settings: {
        Row: {
          id: number
          preset: string
          mode: string
          colors: Json
          button_gradient: Json | null
          button_style: string
          font_heading: string
          font_body: string
          logo_url: string | null
          logo_dark_url: string | null
          favicon_url: string | null
          hero_image_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          preset?: string
          mode?: string
          colors?: Json
          button_gradient?: Json | null
          button_style?: string
          font_heading?: string
          font_body?: string
          logo_url?: string | null
          logo_dark_url?: string | null
          favicon_url?: string | null
          hero_image_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          preset?: string
          mode?: string
          colors?: Json
          button_gradient?: Json | null
          button_style?: string
          font_heading?: string
          font_body?: string
          logo_url?: string | null
          logo_dark_url?: string | null
          favicon_url?: string | null
          hero_image_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_permissions: {
        Row: {
          user_id: string
          permission_code: string
          granted_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          user_id: string
          permission_code: string
          granted_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          user_id?: string
          permission_code?: string
          granted_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_permissions_permission_code_fkey"
            columns: ["permission_code"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "user_permissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          user_id: string
          role_code: string
          granted_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          user_id: string
          role_code: string
          granted_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          user_id?: string
          role_code?: string
          granted_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist: {
        Row: {
          id: string
          variant_id: string
          name: string
          phone: string
          ip_hash: string | null
          notified_at: string | null
          notified_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          variant_id: string
          name: string
          phone: string
          ip_hash?: string | null
          notified_at?: string | null
          notified_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          variant_id?: string
          name?: string
          phone?: string
          ip_hash?: string | null
          notified_at?: string | null
          notified_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      wholesale_applications: {
        Row: {
          id: string
          user_id: string
          business_name: string
          contact_name: string
          phone: string
          rnc: string | null
          city: string | null
          business_type: string
          monthly_volume: string | null
          message: string | null
          status: string
          reviewed_by: string | null
          reviewed_at: string | null
          review_note: string | null
          customer_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          business_name: string
          contact_name: string
          phone: string
          rnc?: string | null
          city?: string | null
          business_type: string
          monthly_volume?: string | null
          message?: string | null
          status?: string
          reviewed_by?: string | null
          reviewed_at?: string | null
          review_note?: string | null
          customer_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          business_name?: string
          contact_name?: string
          phone?: string
          rnc?: string | null
          city?: string | null
          business_type?: string
          monthly_volume?: string | null
          message?: string | null
          status?: string
          reviewed_by?: string | null
          reviewed_at?: string | null
          review_note?: string | null
          customer_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wholesale_applications_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wholesale_applications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wholesale_applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      catalog_products: {
        Row: {
          id: string | null
          slug: string | null
          name: string | null
          gender: string | null
          concentration: string | null
          description: string | null
          notes_top: string[] | null
          notes_heart: string[] | null
          notes_base: string[] | null
          image_url: string | null
          gallery: string[] | null
          featured: boolean | null
          sold_count: number | null
          active: boolean | null
          created_at: string | null
          brand_id: string | null
          brand_name: string | null
          brand_slug: string | null
          category_id: string | null
          category_name: string | null
          category_slug: string | null
          min_price: number | null
          max_size_ml: number | null
          has_decants: boolean | null
          variants: Json | null
          search_text: string | null
          in_stock: boolean | null
        }
        Relationships: []
      }
      customer_receivables: {
        Row: {
          customer_id: string | null
          full_name: string | null
          business_name: string | null
          phone: string | null
          customer_type: string | null
          credit_limit: number | null
          credit_days: number | null
          open_invoices: number | null
          balance: number | null
          overdue: number | null
          oldest_due: string | null
          max_days_overdue: number | null
          bucket_current: number | null
          bucket_1_30: number | null
          bucket_31_60: number | null
          bucket_61_90: number | null
          bucket_90_plus: number | null
        }
        Relationships: []
      }
      inventory_levels: {
        Row: {
          variant_id: string | null
          product_id: string | null
          product_name: string | null
          brand_name: string | null
          sku: string | null
          barcode: string | null
          size_ml: number | null
          min_stock: number | null
          active: boolean | null
          remaining_ml: number | null
          full_units: number | null
          open_ml: number | null
          lot_count: number | null
          low_stock: boolean | null
          locations: string[] | null
          decant_count: number | null
        }
        Relationships: []
      }
      invoice_item_margins: {
        Row: {
          invoice_item_id: string | null
          invoice_id: string | null
          cost: number | null
          net_sales: number | null
        }
        Relationships: []
      }
      invoice_margins: {
        Row: {
          invoice_id: string | null
          code: string | null
          created_at: string | null
          status: string | null
          net_sales: number | null
          cost: number | null
          profit: number | null
          margin_pct: number | null
        }
        Relationships: []
      }
      lot_costs: {
        Row: {
          lot_id: string | null
          code: string | null
          variant_id: string | null
          sku: string | null
          product_id: string | null
          product_name: string | null
          size_ml: number | null
          retail_price: number | null
          source: string | null
          supplier_id: string | null
          supplier_name: string | null
          purchase_order_id: string | null
          purchase_order_code: string | null
          import_job_id: string | null
          received_at: string | null
          units: number | null
          remaining_units: number | null
          unit_cost: number | null
          supplier_unit_cost: number | null
          currency_code: string | null
          exchange_rate: number | null
          previous_unit_cost: number | null
          change_pct: number | null
          margin_pct: number | null
        }
        Relationships: []
      }
      variant_costs: {
        Row: {
          variant_id: string | null
          sku: string | null
          product_name: string | null
          size_ml: number | null
          retail_price: number | null
          units_on_hand: number | null
          stock_value_cost: number | null
          stock_value_retail: number | null
          weighted_unit_cost: number | null
          last_unit_cost: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      next_announcement: { Args: { p_seen: string[] }; Returns: Json }
      save_product_with_announcement: { Args: { p_product: Json; p_request: string; p_sku: string }; Returns: string }
      azul_payment_status: { Args: { p_id: string }; Returns: Json }
      resolve_azul_payment: {
        Args: { p_id: string; p_reference: string; p_amount: number; p_status: string; p_rrn?: string }
        Returns: undefined
      }
      start_azul_payment: {
        Args: { p_payload: Json; p_id: string; p_amount: number; p_merchant_id: string; p_currency_code: string }
        Returns: Json
      }
      add_customer_payment: { Args: { p_customer: string; p_method: string; p_amount: number; p_reference?: string }; Returns: Json }
      add_invoice_payment: { Args: { p_invoice: string; p_method: string; p_amount: number; p_reference?: string }; Returns: Json }
      adjust_stock: { Args: { p_variant: string; p_units: number; p_reason: string; p_note?: string }; Returns: undefined }
      apply_wholesale: { Args: { p_payload: Json }; Returns: string }
      cash_session_report: { Args: { p_session?: string }; Returns: Json }
      close_cash_session: { Args: { p_counted_cash: number; p_notes?: string }; Returns: Json }
      create_invoice: { Args: { p_payload: Json }; Returns: Json }
      create_order: { Args: { p_payload: Json }; Returns: Json }
      current_level: { Args: never; Returns: number }
      default_branch_id: { Args: never; Returns: string }
      has_permission: { Args: { p_permission: string }; Returns: boolean }
      has_role: { Args: { p_role: string }; Returns: boolean }
      hit_rate_limit: { Args: { p_key: string; p_max: number; p_window_seconds: number }; Returns: boolean }
      import_inventory: { Args: { p_payload: Json }; Returns: Json }
      is_admin: { Args: never; Returns: boolean }
      is_owner: { Args: never; Returns: boolean }
      is_staff: { Args: never; Returns: boolean }
      is_wholesale: { Args: never; Returns: boolean }
      join_waitlist: { Args: { p_payload: Json }; Returns: Json }
      my_access: { Args: never; Returns: Json }
      open_cash_session: { Args: { p_opening_amount: number; p_notes?: string }; Returns: string }
      pos_search: { Args: { p_query: string; p_limit?: number }; Returns: unknown[] }
      receive_purchase_order: { Args: { p_id: string }; Returns: Json }
      return_invoice_items: { Args: { p_payload: Json }; Returns: Json }
      revert_import: { Args: { p_job: string }; Returns: Json }
      review_wholesale_application: { Args: { p_id: string; p_approve: boolean; p_note?: string; p_credit_limit?: number; p_credit_days?: number }; Returns: Json }
      save_business_hours: { Args: { p_hours: Json }; Returns: undefined }
      save_product: { Args: { p_product: Json }; Returns: string }
      save_product_with_inventory: { Args: { p_product: Json; p_request: string }; Returns: string }
      set_customer_wholesale: { Args: { p_customer: string; p_wholesale: boolean }; Returns: undefined }
      set_stock_count: { Args: { p_variant: string; p_counted_ml: number; p_note?: string }; Returns: number }
      slugify: { Args: { p_text: string }; Returns: string }
      user_level: { Args: { p_user_id: string }; Returns: number }
      variant_available: { Args: { p_variant: string }; Returns: number }
      void_invoice: { Args: { p_invoice: string; p_reason: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof (PublicSchema["Tables"] & PublicSchema["Views"])> =
  (PublicSchema["Tables"] & PublicSchema["Views"])[T] extends { Row: infer R } ? R : never

export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T] extends { Insert: infer I } ? I : never

export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T] extends { Update: infer U } ? U : never
