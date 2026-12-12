// Hand-written mirror of supabase/migrations until the project exists.
// Replace with: supabase gen types typescript --linked > lib/database.types.ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Timestamps = { created_at: string; updated_at: string };

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13";
  };
  public: {
    Tables: {
      stores: {
        Row: {
          id: string;
          slug: string;
          name: string;
          address: string;
          phone: string | null;
          whatsapp_ready: string;
          whatsapp_made_to_order: string;
          whatsapp_support: string;
          hours: Json;
          active: boolean;
          sort: number;
          // stage 11: origin of the delivery and the Juma category
          address_street: string | null;
          address_number: string | null;
          address_district: string | null;
          delivery_category_id: string | null;
          delivery_category_name: string | null;
          // stage 12: InfiniteTag of the store's InfinitePay account (key only in env)
          payment_handle: string | null;
          // takes made-to-order orders (Loja 3 · Jeribá does not)
          accepts_made_to_order: boolean;
        } & Timestamps;
        Insert: {
          id?: string;
          slug: string;
          name: string;
          address: string;
          phone?: string | null;
          whatsapp_ready: string;
          whatsapp_made_to_order: string;
          whatsapp_support: string;
          hours?: Json;
          active?: boolean;
          sort?: number;
          address_street?: string | null;
          address_number?: string | null;
          address_district?: string | null;
          delivery_category_id?: string | null;
          delivery_category_name?: string | null;
          payment_handle?: string | null;
          accepts_made_to_order?: boolean;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["stores"]["Insert"]>;
        Relationships: [];
      };
      delivery_quotes: {
        Row: {
          id: string;
          store_id: string;
          address_key: string;
          street: string;
          number: string;
          district: string;
          status: Database["public"]["Enums"]["delivery_quote_status"];
          fee_cents: number | null;
          km: number | null;
          minutes: number | null;
          category_id: string | null;
          error: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          address_key: string;
          street: string;
          number: string;
          district: string;
          status: Database["public"]["Enums"]["delivery_quote_status"];
          fee_cents?: number | null;
          km?: number | null;
          minutes?: number | null;
          category_id?: string | null;
          error?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["delivery_quotes"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "delivery_quotes_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      // stage 15: staff reads (RLS by order); only the service role writes,
      // through courier_call_begin / courier_call_record.
      courier_calls: {
        Row: {
          id: string;
          order_id: string;
          store_id: string;
          attempt: number;
          external_id: string;
          machine_id: string | null;
          state: Database["public"]["Enums"]["courier_call_state"];
          juma_status: string | null;
          juma_phase: string | null;
          driver_name: string | null;
          driver_phone: string | null;
          vehicle_plate: string | null;
          vehicle_model: string | null;
          tracking_url: string | null;
          estimated_cents: number | null;
          final_cents: number | null;
          final_km: number | null;
          cancelled_by: "loja" | "entregador" | "juma" | null;
          cancel_reason: string | null;
          error: string | null;
          requested_by: string | null;
          requested_by_name: string;
          cancelled_by_user: string | null;
          cancelled_by_name: string | null;
          requested_at: string;
          accepted_at: string | null;
          finished_at: string | null;
          cancelled_at: string | null;
          checked_at: string | null;
        } & Timestamps;
        Insert: {
          id?: string;
          order_id: string;
          store_id: string;
          attempt: number;
          external_id: string;
          state?: Database["public"]["Enums"]["courier_call_state"];
          requested_by_name: string;
        };
        Update: Partial<Database["public"]["Tables"]["courier_calls"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "courier_calls_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "courier_calls_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          id: string;
          slug: string;
          name: string;
          kind: Database["public"]["Enums"]["category_kind"];
          sort: number;
          active: boolean;
        } & Timestamps;
        Insert: {
          id?: string;
          slug: string;
          name: string;
          kind: Database["public"]["Enums"]["category_kind"];
          sort?: number;
          active?: boolean;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["categories"]["Insert"]>;
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          category_id: string;
          slug: string;
          name: string;
          description: string;
          type: Database["public"]["Enums"]["product_type"];
          price_cents: number;
          price_pending: boolean;
          active: boolean;
          featured: boolean;
          // Kept in step by a trigger (stage 19): in_delivery and not in_vitrine.
          delivery_only: boolean;
          // Stage 19 (AD-035): where a unit product is shown.
          in_vitrine: boolean;
          in_delivery: boolean;
          seasonal: boolean;
          // Stage 20 (AD-036): seasonal product that may be ordered for a date.
          preorder: boolean;
          sort: number;
          min_qty: number | null;
          step_qty: number | null;
          lead_time_hours: number;
          weights_kg: number[];
          formats: string[];
          kit_contents: string | null;
          store_ids: string[];
        } & Timestamps;
        Insert: {
          id?: string;
          category_id: string;
          slug: string;
          name: string;
          description?: string;
          type: Database["public"]["Enums"]["product_type"];
          price_cents: number;
          price_pending?: boolean;
          active?: boolean;
          featured?: boolean;
          delivery_only?: boolean;
          in_vitrine?: boolean;
          in_delivery?: boolean;
          seasonal?: boolean;
          preorder?: boolean;
          sort?: number;
          min_qty?: number | null;
          step_qty?: number | null;
          lead_time_hours?: number;
          weights_kg?: number[];
          formats?: string[];
          kit_contents?: string | null;
          store_ids?: string[];
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["products"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      product_images: {
        Row: {
          id: string;
          product_id: string;
          path: string;
          alt: string;
          sort: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          path: string;
          alt?: string;
          sort?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["product_images"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      addons: {
        Row: {
          id: string;
          name: string;
          price_cents: number;
          active: boolean;
          sort: number;
        } & Timestamps;
        Insert: {
          id?: string;
          name: string;
          price_cents: number;
          active?: boolean;
          sort?: number;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["addons"]["Insert"]>;
        Relationships: [];
      };
      product_addons: {
        Row: { product_id: string; addon_id: string };
        Insert: { product_id: string; addon_id: string };
        Update: { product_id?: string; addon_id?: string };
        Relationships: [
          {
            foreignKeyName: "product_addons_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_addons_addon_id_fkey";
            columns: ["addon_id"];
            isOneToOne: false;
            referencedRelation: "addons";
            referencedColumns: ["id"];
          },
        ];
      };
      stock: {
        Row: { product_id: string; store_id: string; quantity: number; updated_at: string };
        Insert: { product_id: string; store_id: string; quantity?: number; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["stock"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "stock_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          id: string;
          code: string;
          public_token: string;
          store_id: string;
          status: Database["public"]["Enums"]["order_status"];
          expires_at: string | null;
          customer_name: string;
          customer_whatsapp: string;
          notes: string | null;
          fulfillment: Database["public"]["Enums"]["fulfillment"];
          delivery_address: string | null;
          scheduled_for: string | null;
          subtotal_cents: number;
          has_made_to_order: boolean;
          confirmed_at: string | null;
          cancelled_at: string | null;
          cancel_reason: string | null;
          handled_by: string | null;
          customer_tax_id: string | null;
          // stage 11: address in fields, fee (null = to be agreed) and total
          delivery_street: string | null;
          delivery_number: string | null;
          delivery_complement: string | null;
          delivery_district: string | null;
          delivery_reference: string | null;
          delivery_fee_cents: number | null;
          delivery_quote_id: string | null;
          // Generated: subtotal_cents - discount_cents + coalesce(delivery_fee_cents, 0).
          total_cents: number;
          // stage 12: InfinitePay (written only by the server, through functions)
          payment_status: Database["public"]["Enums"]["online_payment_status"] | null;
          payment_handle: string | null;
          checkout_url: string | null;
          invoice_slug: string | null;
          transaction_nsu: string | null;
          capture_method: "credit_card" | "pix" | null;
          installments: number | null;
          amount_cents: number | null;
          paid_amount_cents: number | null;
          receipt_url: string | null;
          paid_at: string | null;
          payment_valid_until: string | null;
          payment_note: string | null;
          checkout_id: string | null;
          payment_lead_id: string | null;
          delivery_km: number | null;
          own_delivery: boolean;
          // Stage 20 (AD-036): made-to-order part made only of Natal preorders.
          seasonal_preorder: boolean;
          // Stage 21 (AD-037): coupon applied by create_checkout. The discount
          // is over the products only, never over the delivery fee.
          coupon_id: string | null;
          coupon_code: string | null;
          discount_cents: number;
          // Stage 22 (AD-038): discount of a Pix-only coupon, not yet given.
          // Goes to discount_cents when Pix is paid on the site.
          pix_discount_cents: number;
        } & Timestamps;
        Insert: {
          id?: string;
          code?: string;
          public_token?: string;
          store_id: string;
          status?: Database["public"]["Enums"]["order_status"];
          expires_at?: string | null;
          customer_name: string;
          customer_whatsapp: string;
          notes?: string | null;
          fulfillment: Database["public"]["Enums"]["fulfillment"];
          delivery_address?: string | null;
          scheduled_for?: string | null;
          subtotal_cents: number;
          has_made_to_order?: boolean;
          confirmed_at?: string | null;
          cancelled_at?: string | null;
          cancel_reason?: string | null;
          handled_by?: string | null;
          customer_tax_id?: string | null;
          delivery_street?: string | null;
          delivery_number?: string | null;
          delivery_complement?: string | null;
          delivery_district?: string | null;
          delivery_reference?: string | null;
          delivery_fee_cents?: number | null;
          delivery_quote_id?: string | null;
          total_cents?: never;
          payment_status?: Database["public"]["Enums"]["online_payment_status"] | null;
          payment_handle?: string | null;
          checkout_url?: string | null;
          invoice_slug?: string | null;
          transaction_nsu?: string | null;
          capture_method?: "credit_card" | "pix" | null;
          installments?: number | null;
          amount_cents?: number | null;
          paid_amount_cents?: number | null;
          receipt_url?: string | null;
          paid_at?: string | null;
          payment_valid_until?: string | null;
          payment_note?: string | null;
          checkout_id?: string | null;
          payment_lead_id?: string | null;
          delivery_km?: number | null;
          own_delivery?: boolean;
          seasonal_preorder?: boolean;
          coupon_id?: string | null;
          coupon_code?: string | null;
          discount_cents?: number;
          pix_discount_cents?: number;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["orders"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "orders_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string | null;
          name_snapshot: string;
          type: Database["public"]["Enums"]["product_type"];
          qty: number;
          unit_price_cents: number;
          total_cents: number;
          options: Json;
          position: number;
          piece_id: string | null;
          // Stage 20 (AD-036): seasonal product ordered for a date (no stock).
          preorder: boolean;
        };
        Insert: {
          id?: string;
          order_id: string;
          product_id?: string | null;
          name_snapshot: string;
          type: Database["public"]["Enums"]["product_type"];
          qty: number;
          unit_price_cents: number;
          total_cents: number;
          options?: Json;
          position?: number;
          piece_id?: string | null;
          preorder?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["order_items"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          id: number;
          product_id: string;
          store_id: string;
          delta: number;
          reason: Database["public"]["Enums"]["stock_reason"];
          order_id: string | null;
          user_id: string | null;
          quantity_after: number | null;
          actor_name: string | null;
          created_at: string;
          piece_id: string | null;
          weight_g: number | null;
        };
        Insert: {
          id?: never;
          product_id: string;
          store_id: string;
          delta: number;
          reason: Database["public"]["Enums"]["stock_reason"];
          order_id?: string | null;
          user_id?: string | null;
          quantity_after?: number | null;
          actor_name?: string | null;
          created_at?: string;
          piece_id?: string | null;
          weight_g?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["stock_movements"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      order_events: {
        Row: {
          id: number;
          order_id: string;
          from_status: Database["public"]["Enums"]["order_status"] | null;
          to_status: Database["public"]["Enums"]["order_status"];
          actor_id: string | null;
          actor_name: string;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: never;
          order_id: string;
          from_status?: Database["public"]["Enums"]["order_status"] | null;
          to_status: Database["public"]["Enums"]["order_status"];
          actor_id?: string | null;
          actor_name: string;
          note?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["order_events"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_events: {
        Row: {
          id: number;
          order_id: string | null;
          source: "webhook" | "return" | "checkout";
          kind: string;
          transaction_nsu: string | null;
          payload: Json;
          created_at: string;
        };
        Insert: {
          id?: never;
          order_id?: string | null;
          source: "webhook" | "return" | "checkout";
          kind: string;
          transaction_nsu?: string | null;
          payload?: Json;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["payment_events"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "payment_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      staff: {
        Row: {
          user_id: string;
          name: string;
          role: Database["public"]["Enums"]["staff_role"];
          store_id: string | null;
          active: boolean;
          // stage 16: attendant manages products sold only in their store
          can_manage_products: boolean;
        } & Timestamps;
        Insert: {
          user_id: string;
          name: string;
          role: Database["public"]["Enums"]["staff_role"];
          store_id?: string | null;
          active?: boolean;
          can_manage_products?: boolean;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["staff"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "staff_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      // Stage 21 (AD-037): discount coupons, managed by the admin.
      coupons: {
        Row: {
          id: string;
          code: string;
          kind: Database["public"]["Enums"]["coupon_kind"];
          value: number;
          channels: string[];
          starts_at: string | null;
          ends_at: string | null;
          max_uses: number | null;
          once_per_customer: boolean;
          min_subtotal_cents: number | null;
          active: boolean;
          // Stage 22 (AD-038): the discount only when paid with Pix.
          pix_only: boolean;
        } & Timestamps;
        Insert: {
          id?: string;
          code: string;
          kind: Database["public"]["Enums"]["coupon_kind"];
          value: number;
          channels: string[];
          starts_at?: string | null;
          ends_at?: string | null;
          max_uses?: number | null;
          once_per_customer?: boolean;
          min_subtotal_cents?: number | null;
          active?: boolean;
          pix_only?: boolean;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["coupons"]["Insert"]>;
        Relationships: [];
      };
      highlights: {
        Row: {
          id: string;
          slot: Database["public"]["Enums"]["highlight_slot"];
          product_id: string | null;
          title: string;
          subtitle: string | null;
          image_path: string | null;
          cta_label: string | null;
          cta_href: string | null;
          starts_at: string | null;
          ends_at: string | null;
          active: boolean;
          sort: number;
        } & Timestamps;
        Insert: {
          id?: string;
          slot: Database["public"]["Enums"]["highlight_slot"];
          product_id?: string | null;
          title: string;
          subtitle?: string | null;
          image_path?: string | null;
          cta_label?: string | null;
          cta_href?: string | null;
          starts_at?: string | null;
          ends_at?: string | null;
          active?: boolean;
          sort?: number;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["highlights"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "highlights_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      showcase_pieces: {
        Row: {
          id: string;
          product_id: string;
          store_id: string;
          weight_g: number;
          status: Database["public"]["Enums"]["piece_status"];
          order_id: string | null;
        } & Timestamps;
        Insert: {
          id?: string;
          product_id: string;
          store_id: string;
          weight_g: number;
          status?: Database["public"]["Enums"]["piece_status"];
          order_id?: string | null;
        } & Partial<Timestamps>;
        Update: Partial<Database["public"]["Tables"]["showcase_pieces"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "showcase_pieces_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "showcase_pieces_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "showcase_pieces_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: {
          id: number;
          reservation_minutes: number;
          order_whatsapp_template: string;
          confirmation_whatsapp_template: string;
          privacy_text: string;
          privacy_reviewed: boolean;
          updated_at: string;
          own_delivery_store_id: string | null;
          own_delivery_base_km: number;
          own_delivery_base_cents: number;
          own_delivery_km_cents: number;
          own_delivery_max_km: number;
        };
        Insert: {
          id?: number;
          reservation_minutes?: number;
          order_whatsapp_template: string;
          confirmation_whatsapp_template?: string;
          privacy_text?: string;
          privacy_reviewed?: boolean;
          updated_at?: string;
          own_delivery_store_id?: string | null;
          own_delivery_base_km?: number;
          own_delivery_base_cents?: number;
          own_delivery_km_cents?: number;
          own_delivery_max_km?: number;
        };
        Update: Partial<Database["public"]["Tables"]["settings"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "settings_own_delivery_store_id_fkey";
            columns: ["own_delivery_store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      product_availability: {
        Row: {
          product_id: string | null;
          store_id: string | null;
          available: boolean | null;
          quantity: number | null;
        };
        Relationships: [];
      };
      piece_availability: {
        Row: {
          id: string | null;
          product_id: string | null;
          store_id: string | null;
          weight_g: number | null;
          created_at: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      is_admin: { Args: never; Returns: boolean };
      reorder: { Args: { p_table: string; p_ids: string[] }; Returns: undefined };
      set_product_addons: { Args: { p_product_id: string; p_addon_ids: string[] }; Returns: undefined };
      adjust_stock: { Args: { p_product_id: string; p_store_id: string; p_delta: number }; Returns: number };
      set_stock: { Args: { p_product_id: string; p_store_id: string; p_quantity: number }; Returns: number };
      count_stock: { Args: { p_store_id: string; p_items: Json }; Returns: number };
      quote_order: { Args: { p_store_id: string; p_items: Json }; Returns: Json };
      create_order: { Args: { p_store_id: string; p_customer: Json; p_items: Json }; Returns: Json };
      create_checkout: { Args: { p_customer: Json; p_parts: Json }; Returns: Json };
      // Stage 21 (AD-037): checkout preview of a coupon.
      quote_coupon: { Args: { p_code: string; p_parts: Json }; Returns: Json };
      own_delivery_fee: { Args: { p_km: number }; Returns: number | null };
      get_order_public: { Args: { p_code: string; p_token: string }; Returns: Json };
      get_order_delivery: { Args: { p_code: string; p_token: string }; Returns: Json };
      get_public_settings: { Args: never; Returns: Json };
      expire_orders: { Args: never; Returns: number };
      advance_order: {
        Args: {
          p_order_id: string;
          p_from: Database["public"]["Enums"]["order_status"];
          p_to: Database["public"]["Enums"]["order_status"];
        };
        Returns: Database["public"]["Enums"]["order_status"];
      };
      cancel_order: {
        Args: { p_order_id: string; p_from: Database["public"]["Enums"]["order_status"]; p_reason: string };
        Returns: undefined;
      };
      reactivate_order: { Args: { p_order_id: string }; Returns: undefined };
      list_cake_showcase: { Args: never; Returns: Json };
      report_summary: { Args: { p_from: string; p_to: string; p_store_id?: string | null }; Returns: Json };
      staff_store: { Args: never; Returns: string };
      add_piece: { Args: { p_product_id: string; p_store_id: string; p_weight_g: number }; Returns: string };
      sell_piece: { Args: { p_piece_id: string }; Returns: undefined };
      discard_piece: { Args: { p_piece_id: string }; Returns: undefined };
      set_piece_weight: { Args: { p_piece_id: string; p_weight_g: number }; Returns: undefined };
      delete_product: { Args: { p_product_id: string }; Returns: string[] };
      // stage 12 (service role only)
      begin_online_payment: { Args: { p_code: string; p_token: string }; Returns: Json };
      attach_payment_link: {
        Args: { p_order_id: string; p_valid_until: string; p_checkout_url: string; p_invoice_slug: string | null };
        Returns: boolean;
      };
      settle_online_payment: {
        Args: {
          p_order_id: string;
          p_transaction_nsu: string;
          p_invoice_slug: string | null;
          p_amount_cents: number;
          p_paid_amount_cents: number | null;
          p_installments: number | null;
          p_capture_method: string | null;
          p_receipt_url: string | null;
        };
        Returns: Json;
      };
      // stage 15
      courier_call_begin: { Args: { p_order_id: string; p_retry_uncertain?: boolean }; Returns: Json };
      courier_call_cancel_check: { Args: { p_call_id: string }; Returns: Json };
      get_order_courier: { Args: { p_code: string; p_token: string }; Returns: Json };
      // stage 15 (service role only)
      courier_call_record: {
        Args: { p_call_id: string; p_patch: Json };
        Returns: Database["public"]["Tables"]["courier_calls"]["Row"];
      };
    };
    Enums: {
      category_kind: "vitrine" | "encomenda" | "delivery";
      product_type: "vitrine" | "vitrine_kg" | "bolo_kg" | "cento" | "kit";
      stock_reason: "ajuste" | "reserva" | "devolucao" | "venda" | "descarte" | "correcao_peso";
      piece_status: "disponivel" | "reservado" | "vendido" | "descartado";
      order_status:
        | "novo"
        | "confirmado"
        | "em_producao"
        | "pronto"
        | "entregue"
        | "cancelado"
        | "expirado";
      fulfillment: "retirada" | "entrega";
      staff_role: "admin" | "atendente";
      highlight_slot: "bolo_do_mes" | "combo_semana" | "banner";
      delivery_quote_status: "ok" | "falhou";
      online_payment_status: "aguardando_pagamento" | "pago" | "expirado" | "cancelado" | "conferir";
      coupon_kind: "percentual" | "valor";
      courier_call_state:
        | "abrindo"
        | "incerta"
        | "ativa"
        | "recusada"
        | "finalizada"
        | "cancelada"
        | "nao_atendida"
        | "conferir";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicSchema = Database["public"];

export type Tables<T extends keyof PublicSchema["Tables"] | keyof PublicSchema["Views"]> =
  T extends keyof PublicSchema["Tables"]
    ? PublicSchema["Tables"][T]["Row"]
    : T extends keyof PublicSchema["Views"]
      ? PublicSchema["Views"][T]["Row"]
      : never;

export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];

export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];

export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];
