import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function getNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function getList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return value.split(",").map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const ogadsApiKey = Deno.env.get("OGADS_API_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !ogadsApiKey) {
      return response({
        success: false,
        error: "Server configuration is incomplete",
      }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const accessToken = authHeader.replace(/^Bearer\s+/i, "");

    if (!accessToken) {
      return response({ success: false, error: "Authentication required" }, 401);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const { data: authData, error: authError } =
      await supabase.auth.getUser(accessToken);

    if (authError || !authData.user) {
      return response({ success: false, error: "Invalid session" }, 401);
    }

    const userAgent = req.headers.get("user-agent") ?? "";
    const ip =
      req.headers.get("cf-connecting-ip") ??
      req.headers.get("x-real-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "";

    if (!ip || !userAgent) {
      return response({
        success: false,
        error: "Visitor IP or user agent is missing",
      }, 400);
    }

    const url = new URL("https://appcomplete.org/api/v2");
    url.searchParams.set("ip", ip);
    url.searchParams.set("user_agent", userAgent);
    url.searchParams.set(
      "lang",
      req.headers.get("accept-language") ?? "en",
    );
    url.searchParams.set(
      "site",
      req.headers.get("origin") ?? "https://tokenhub-coral.vercel.app",
    );
    url.searchParams.set("max", "50");
    url.searchParams.set("aff_sub4", authData.user.id);

    const ogadsResponse = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${ogadsApiKey}`,
        Accept: "application/json",
      },
    });

    const raw = await ogadsResponse.json().catch(() => null);

    if (!ogadsResponse.ok) {
      console.error("OGAds API error:", ogadsResponse.status);
      return response({
        success: false,
        error: "OGAds could not return offers",
      }, 502);
    }

    const sourceOffers = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.offers)
        ? raw.offers
        : Array.isArray(raw?.data)
          ? raw.data
          : Array.isArray(raw?.data?.offers)
            ? raw.data.offers
            : [];

    const offers = sourceOffers.map((item: Record<string, unknown>, index: number) => {
      const payout = getNumber(item.payout ?? item.amount ?? item.price);
      const trackingUrl = getText(
        item.link ?? item.url ?? item.tracking_url ?? item.click_url,
      );
      const rawCategory = getText(
        item.category ?? item.type ?? item.offer_type,
      ).toLowerCase();
      const category = rawCategory.includes("survey")
        ? "surveys"
        : rawCategory.includes("ptc") || rawCategory.includes("click")
          ? "ptc"
          : rawCategory.includes("short")
            ? "shortlinks"
            : rawCategory.includes("task")
              ? "tasks"
              : "offers";

      return {
        id: getText(item.id ?? item.offer_id) || `ogads-${index}`,
        provider: "OGAds",
        title: getText(item.name ?? item.title) || "Available offer",
        description: getText(
          item.description ?? item.adcopy ?? item.ad_copy,
        ),
        image: getText(
          item.image ?? item.thumbnail ?? item.artwork ?? item.icon,
        ) || null,
        cover: getText(item.cover ?? item.banner) || null,

        // Existing TOKENHUB accounting gives 20% of provider reward units.
        // Displayed reward is therefore 20 tokens per $1 payout.
        reward: Math.floor(payout * 20),

        category,
        devices: getList(item.devices ?? item.device),
        countries: getList(item.countries ?? item.country),
        steps: [],
        multiStep: false,
        url: trackingUrl,
        payout,
      };
    }).filter((offer: Record<string, unknown>) =>
      typeof offer.url === "string" &&
      offer.url.startsWith("https://") &&
      Number(offer.reward) > 0
    );

    return response({
      success: true,
      country: null,
      offers,
      errors: {},
    });
  } catch (error) {
    console.error("OGAds catalog error:", error);
    return response({
      success: false,
      error: "Unexpected server error",
    }, 500);
  }
});