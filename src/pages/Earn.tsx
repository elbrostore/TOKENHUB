
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  ShieldCheck,
  Gift,
  Search,
  RefreshCw,
} from "lucide-react";

import {
  fetchOgadsCatalog,
} from "../lib/api";

import { formatTokens, friendlyError } from "../lib/format";
import {
  Alert,
  Badge,
  EmptyState,
  Loading,
} from "../components/ui";

import type {
  OgadsOffer,
  OfferCategory,
} from "../lib/types";

function safeUrl(url: string | null): string | null {
  if (!url) return null;

  try {
    const parsed = new URL(url);

    return parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}


const categories: {
  id: "all" | OfferCategory;
  label: string;
}[] = [
  { id: "all", label: "All offers" },
  { id: "offers", label: "Offers" },
  { id: "surveys", label: "Surveys" },
  { id: "ptc", label: "PTC" },
  { id: "shortlinks", label: "Shortlinks" },
  { id: "tasks", label: "Tasks" },
];

function OfferCard({
  offer,
  onOpen,
  busy,
}: {
  offer: OgadsOffer;
  onOpen: () => void;
  busy: boolean;
}) {
  const image = safeUrl(offer.image) || safeUrl(offer.cover);

  return (
    <article className="task-card offer-card">
      {image ? (
        <div
          style={{
            width: "100%",
            height: 150,
            overflow: "hidden",
            borderRadius: 10,
            marginBottom: 14,
            background: "var(--surface, #171717)",
          }}
        >
          <img
            src={image}
            alt={offer.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        </div>
      ) : (
        <div
          className="task-icon"
          style={{ marginBottom: 14 }}
        >
          <Gift size={25} />
        </div>
      )}

      <div className="task-card-top">
        <span className="chip">
          {offer.category.toUpperCase()}
        </span>

        {offer.multiStep && (
          <Badge status="pending" />
        )}
      </div>

      <h4>{offer.title}</h4>

      <p style={{ whiteSpace: "pre-line" }}>
        {offer.description || "Complete this offer to earn tokens."}
      </p>

      {offer.steps.length > 0 && (
        <div style={{ marginTop: 10, marginBottom: 12 }}>
          <div className="muted">
            {offer.steps.length} completion step
            {offer.steps.length === 1 ? "" : "s"}
          </div>
        </div>
      )}

      <div className="task-card-bottom">
        <div className="reward">
          <strong>+{formatTokens(offer.reward)}</strong>
          <span>tokens</span>
        </div>

        <button
          className="primary-button small"
          onClick={onOpen}
          disabled={busy}
          title="Open this OGAds offer"
        >
          Start offer
          <ArrowUpRight size={14} />
        </button>
      </div>

      <div className="muted" style={{ marginTop: 10 }}>
        Reward subject to provider verification.
      </div>
    </article>
  );
}

export function Earn() {
  const [catalog, setCatalog] = useState<OgadsOffer[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] =
    useState<"all" | OfferCategory>("all");

  const [search, setSearch] = useState("");

  const [message, setMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadCatalog = async () => {
    setCatalogLoading(true);
    setCatalogError(null);

    try {
      const result = await fetchOgadsCatalog();
      setCatalog(result.offers || []);

      const failedCategories = Object.keys(result.errors || {});

      if (!result.offers?.length && failedCategories.length > 0) {
        setCatalogError(
          "The offer provider is temporarily unavailable. Please try again."
        );
      }
    } catch (error) {
      setCatalogError(friendlyError(error));
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const openOffer = (offer: OgadsOffer) => {
    setMessage(null);
    const url = safeUrl(offer.url);

    if (!url) {
      setMessage({
        kind: "error",
        text: "This OGAds offer does not have a valid secure tracking link.",
      });
      return;
    }

    // A fresh click ID is returned by OGAds as {aff_sub} in its postback.
    // The authenticated user ID remains in {aff_sub4}.
    const trackingUrl = new URL(url);
    trackingUrl.searchParams.set("aff_sub", crypto.randomUUID());

    const opened = window.open(trackingUrl.toString(), "_blank");

    if (!opened) {
      setMessage({
        kind: "error",
        text: "Your browser blocked the new tab. Allow pop-ups and try again.",
      });
      return;
    }

    opened.opener = null;

    setMessage({
      kind: "success",
      text: "OGAds offer opened. Tokens are credited only after verified provider confirmation.",
    });
  };


  const filteredOffers = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return catalog.filter((offer) => {
      const matchesCategory =
        selectedCategory === "all" ||
        offer.category === selectedCategory;

      const matchesSearch =
        !normalizedSearch ||
        offer.title.toLowerCase().includes(normalizedSearch) ||
        offer.description.toLowerCase().includes(normalizedSearch);

      return matchesCategory && matchesSearch;
    });
  }, [catalog, selectedCategory, search]);


  return (
    <>
      <div className="info-banner">
        <ShieldCheck size={18} />
        Rewards are credited only after verified provider confirmation.
        Duplicate callbacks cannot pay twice.
      </div>

      {message && (
        <Alert
          kind={message.kind}
          onClose={() => setMessage(null)}
        >
          {message.text}
        </Alert>
      )}


      <section style={{ marginBottom: 30 }}>
        <div className="task-card-top" style={{ marginBottom: 14 }}>
          <div>
            <h3 style={{ marginBottom: 5 }}>OGAds Offers</h3>
            <p className="muted" style={{ margin: 0 }}>
              Available offers from OGAds.
            </p>
          </div>

          <button
            className="primary-button small"
            onClick={loadCatalog}
            disabled={catalogLoading}
          >
            <RefreshCw size={14} />
            {catalogLoading ? "Loading..." : "Refresh"}
          </button>
        </div>

        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 16,
          }}
        >
          {categories.map((category) => (
            <button
              key={category.id}
              className={
                selectedCategory === category.id
                  ? "primary-button small"
                  : "secondary-button small"
              }
              onClick={() => setSelectedCategory(category.id)}
            >
              {category.label}
            </button>
          ))}
        </div>

        <div
          style={{
            position: "relative",
            marginBottom: 16,
          }}
        >
          <Search
            size={17}
            style={{
              position: "absolute",
              left: 12,
              top: "50%",
              transform: "translateY(-50%)",
              opacity: 0.6,
            }}
          />

          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search offers..."
            aria-label="Search offers"
            style={{
              width: "100%",
              padding: "12px 12px 12px 38px",
              borderRadius: 8,
              border: "1px solid var(--border, #333)",
              background: "var(--surface, #171717)",
              color: "inherit",
            }}
          />
        </div>

        {catalogLoading ? (
          <Loading />
        ) : catalogError ? (
          <div>
            <Alert kind="error">{catalogError}</Alert>
            <button
              className="primary-button small"
              onClick={loadCatalog}
              style={{ marginTop: 10 }}
            >
              Try again
            </button>
          </div>
        ) : filteredOffers.length === 0 ? (
          <EmptyState
            title="No offers found"
            text={
              catalog.length === 0
                ? "There are no available offers right now. Please check again later."
                : "Try another category or search term."
            }
          />
        ) : (
          <div className="card-grid">
            {filteredOffers.map((offer) => (
              <OfferCard
                key={`${offer.provider}-${offer.id}`}
                offer={offer}
                onOpen={() => openOffer(offer)}
                busy={false}
              />
            ))}
          </div>
        )}
      </section>

    </>
  );
}
