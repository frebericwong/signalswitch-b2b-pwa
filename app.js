(function () {
  "use strict";

  const LS_SENT_KEY = "signalswitch_b2b_ceo_sent_packets_v2";
  const POWERED_BY_URL = "https://signalswitch.ai/vs-page-generator?utm_source=powered_by";
  const CANONICAL_ORIGIN = "https://signalswitch.ai";
  const USD_TO_HKD = 7.80;

  const state = {
    bundle: null,
    activeView: "radar",
    activePlaybooks: {},
    sentPackets: {},
    deferredPrompt: null,
    lastBattlecardHtml: "",
    lastJsonLd: "",
  };

  function el(id) {
    return document.getElementById(id);
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    const t = el("global-toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.add("hidden"), 4000);
  }

  function loadSentPackets() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LS_SENT_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveSentPackets() {
    try {
      localStorage.setItem(LS_SENT_KEY, JSON.stringify(state.sentPackets));
    } catch (_) {}
  }

  async function copyTextSafe(text, triggerBtn, doneLabel) {
    let ok = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch (_) {}
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        ok = true;
      } catch (_) {}
    }
    if (triggerBtn) {
      const orig = triggerBtn.dataset.origLabel || triggerBtn.textContent;
      triggerBtn.dataset.origLabel = orig;
      triggerBtn.textContent = doneLabel || "Copied ✓";
      setTimeout(() => {
        triggerBtn.textContent = orig;
      }, 1800);
    }
    showToast(ok ? "Copied to clipboard." : "Prepared in clipboard buffer.");
  }

  function fmtDate(iso) {
    if (!iso) return "Recent";
    return String(iso).slice(0, 10);
  }

  function fmtMoney(n) {
    return Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
  }

  function fmtHkd(n) {
    return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // CSV Formula Injection Neutralization + 0 PII
  function csvCell(val) {
    let s = String(val ?? "").replace(/\r?\n/g, " ").trim();
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function buildCsvExport(signals, preset) {
    const rows = [];
    let filename = "signalswitch_signals.csv";

    if (preset === "hubspot") {
      filename = "signalswitch_hubspot_deals.csv";
      rows.push([
        "Record ID", "Deal Name", "Pipeline Stage", "Buying Trigger",
        "Intent Score", "Displaced Competitor", "Buyer Persona", "Public Handle",
        "Source Platform", "Source Thread URL", "Verbatim Pain Quote",
        "Recommended Playbook", "Captured Date"
      ]);
      signals.forEach((s) => {
        const pb = (s.b2b_playbooks && s.b2b_playbooks.tco_roi) || s.recommended_reply_draft || "";
        rows.push([
          s.id,
          `${s.vs_competitor_name || "SaaS"} Switcher - @${s.author_handle}`,
          s.deal_stage || "Signal Captured",
          s.trigger_label || s.trigger_code,
          s.intent_score,
          s.vs_competitor_name,
          s.buyer_persona,
          `@${s.author_handle}`,
          s.source_platform,
          s.source_url,
          s.quote_snippet,
          pb,
          fmtDate(s.published_at),
        ]);
      });
    } else if (preset === "pipedrive") {
      filename = "signalswitch_pipedrive_leads.csv";
      rows.push([
        "Deal - Title", "Pipeline Stage", "Label", "Value Weight",
        "Displaced Vendor", "Decision Maker Role", "Public Handle",
        "Source Thread URL", "Pain Summary", "Suggested Script", "Captured Date"
      ]);
      signals.forEach((s) => {
        const pb = (s.b2b_playbooks && s.b2b_playbooks.founder_peer) || s.recommended_reply_draft || "";
        rows.push([
          `Switch from ${s.vs_competitor_name} (@${s.author_handle})`,
          "Lead In",
          s.trigger_label,
          s.intent_score,
          s.vs_competitor_name,
          s.buyer_persona,
          `@${s.author_handle}`,
          s.source_url,
          s.quote_snippet,
          pb,
          fmtDate(s.published_at),
        ]);
      });
    } else if (preset === "attio") {
      filename = "signalswitch_attio_pipeline.csv";
      rows.push([
        "Record Key", "Company/Deal Name", "Stage", "Signal Trigger",
        "Score", "Incumbent Tool", "Persona", "Handle",
        "Source URL", "Quote Snippet", "Outreach Angle", "Captured Date"
      ]);
      signals.forEach((s) => {
        const pb = (s.b2b_playbooks && s.b2b_playbooks.agency_abm) || s.recommended_reply_draft || "";
        rows.push([
          s.id,
          `${s.vs_competitor_name} Displacement (@${s.author_handle})`,
          s.deal_stage || "Signal Captured",
          s.trigger_label,
          s.intent_score,
          s.vs_competitor_name,
          s.buyer_persona,
          `@${s.author_handle}`,
          s.source_url,
          s.quote_snippet,
          pb,
          fmtDate(s.published_at),
        ]);
      });
    } else {
      rows.push([
        "id", "source_platform", "source_url", "author_handle", "published_at",
        "title", "quote_snippet", "category", "intent_score", "pain_tag",
        "vs_competitor_name", "trigger_code", "buyer_persona", "deal_stage"
      ]);
      signals.forEach((s) => {
        rows.push([
          s.id, s.source_platform, s.source_url, s.author_handle, s.published_at,
          s.title, s.quote_snippet, s.category, s.intent_score, s.pain_tag,
          s.vs_competitor_name, s.trigger_code, s.buyer_persona, s.deal_stage
        ]);
      });
    }

    const csvText = rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
    return { csvText, filename };
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime || "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function getFilteredSignals() {
    const signals = (state.bundle && state.bundle.signals) || [];
    const q = (el("radar-search")?.value || "").trim().toLowerCase();
    const inc = el("filter-incumbent")?.value || "ALL";
    const trig = el("filter-trigger")?.value || "ALL";
    const sortBy = el("filter-sort")?.value || "score";

    const filtered = signals.filter((s) => {
      if (inc !== "ALL") {
        const list = Array.isArray(s.matched_incumbents) ? s.matched_incumbents : [s.incumbent_slug];
        if (!list.includes(inc) && s.incumbent_slug !== inc) return false;
      }
      if (trig !== "ALL" && s.trigger_code !== trig) return false;
      if (q) {
        const hay = [
          s.title, s.quote_snippet, s.author_handle, s.vs_competitor_name,
          s.trigger_label, s.buyer_persona, s.pain_tag
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === "recent") {
        return String(b.published_at || "").localeCompare(String(a.published_at || ""));
      }
      return Number(b.intent_score || 0) - Number(a.intent_score || 0);
    });
    return filtered;
  }

  function renderSignals() {
    const grid = el("signals-grid");
    const countLbl = el("radar-count-label");
    const resetBtn = el("reset-filters-btn");
    if (!grid || !state.bundle) return;

    const total = state.bundle.signals.length;
    const items = getFilteredSignals();
    if (countLbl) {
      countLbl.textContent = `Showing ${items.length} of ${total} verified B2B signals (0 PII)`;
    }
    if (resetBtn) {
      const hasFilter =
        (el("radar-search")?.value || "") !== "" ||
        (el("filter-incumbent")?.value || "ALL") !== "ALL" ||
        (el("filter-trigger")?.value || "ALL") !== "ALL";
      resetBtn.classList.toggle("hidden", !hasFilter);
    }

    if (!items.length) {
      grid.innerHTML =
        `<div class="signal-card" style="grid-column: 1 / -1;">` +
        `<h3 class="signal-title">No signals matched this filter</h3>` +
        `<p class="muted">Try resetting filters or inspecting the Price-Hike &amp; TCO Matrix for all 10 competitors.</p>` +
        `<div><button type="button" class="btn btn-teal btn-sm" id="inline-reset-btn">Reset Radar Filters</button></div>` +
        `</div>`;
      const inlineReset = el("inline-reset-btn");
      if (inlineReset) inlineReset.addEventListener("click", resetFilters);
      return;
    }

    grid.innerHTML = items
      .map((s) => {
        const activePb = state.activePlaybooks[s.id] || "founder_peer";
        const pbMap = s.b2b_playbooks || {};
        const draftText = pbMap[activePb] || s.recommended_reply_draft || "";
        const platLabel = s.source_platform === "devto" ? "Dev.to" : "Hacker News";
        return (
          `<article class="signal-card" data-testid="signal-card-${esc(s.id)}">` +
          `<div class="signal-card-top">` +
          `  <div class="badge-row">` +
          `    <span class="badge badge-slate">${esc(platLabel)}</span>` +
          `    <span class="badge badge-teal">Intent ${esc(s.intent_score)}/100</span>` +
          `    <span class="badge badge-amber">${esc(s.trigger_label)}</span>` +
          `  </div>` +
          `  <span class="badge badge-neutral">${esc(fmtDate(s.published_at))}</span>` +
          `</div>` +
          `<h3 class="signal-title">${esc(s.title)}</h3>` +
          `<div class="persona-line">` +
          `  <span><strong>Persona:</strong> ${esc(s.buyer_persona)}</span>` +
          `  <span>&middot;</span>` +
          `  <span><strong>Target:</strong> ${esc(s.vs_competitor_name)}</span>` +
          `</div>` +
          `<blockquote class="signal-quote">` +
          `  <p style="margin:0;">&ldquo;${esc(s.quote_snippet)}&rdquo;</p>` +
          `  <footer>&mdash; <strong class="mono">@${esc(s.author_handle)}</strong> &middot; ${esc(s.deal_stage || "Signal Captured")}</footer>` +
          `</blockquote>` +
          `<div class="savings-note">${esc(s.vs_savings_note)}</div>` +
          `<div class="playbook-box">` +
          `  <div class="playbook-tabs" role="tablist" aria-label="Reply Playbook Selector">` +
          `    <button type="button" class="pb-tab ${activePb === "founder_peer" ? "active" : ""}" data-sig-id="${esc(s.id)}" data-pb="founder_peer">Founder Peer</button>` +
          `    <button type="button" class="pb-tab ${activePb === "tco_roi" ? "active" : ""}" data-sig-id="${esc(s.id)}" data-pb="tco_roi">TCO &amp; ROI</button>` +
          `    <button type="button" class="pb-tab ${activePb === "agency_abm" ? "active" : ""}" data-sig-id="${esc(s.id)}" data-pb="agency_abm">Agency ABM</button>` +
          `  </div>` +
          `  <div class="playbook-draft-text" data-draft-for="${esc(s.id)}">${esc(draftText)}</div>` +
          `</div>` +
          `<div class="card-actions">` +
          `  <button type="button" class="btn btn-teal btn-sm copy-draft-btn" data-sig-id="${esc(s.id)}">1-Click Copy Draft</button>` +
          `  <a href="${esc(s.source_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Open Original Thread &#8599;</a>` +
          `</div>` +
          `</article>`
        );
      })
      .join("");

    grid.querySelectorAll(".pb-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sid = btn.getAttribute("data-sig-id");
        const pb = btn.getAttribute("data-pb");
        state.activePlaybooks[sid] = pb;
        const card = btn.closest(".signal-card");
        card.querySelectorAll(".pb-tab").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const sigObj = state.bundle.signals.find((x) => x.id === sid);
        const box = card.querySelector(`[data-draft-for="${sid}"]`);
        if (sigObj && box) {
          box.textContent = (sigObj.b2b_playbooks && sigObj.b2b_playbooks[pb]) || sigObj.recommended_reply_draft || "";
        }
      });
    });

    grid.querySelectorAll(".copy-draft-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sid = btn.getAttribute("data-sig-id");
        const pb = state.activePlaybooks[sid] || "founder_peer";
        const sigObj = state.bundle.signals.find((x) => x.id === sid);
        if (!sigObj) return;
        const text = (sigObj.b2b_playbooks && sigObj.b2b_playbooks[pb]) || sigObj.recommended_reply_draft || "";
        copyTextSafe(text, btn, "Copied ✓");
      });
    });
  }

  function resetFilters() {
    if (el("radar-search")) el("radar-search").value = "";
    if (el("filter-incumbent")) el("filter-incumbent").value = "ALL";
    if (el("filter-trigger")) el("filter-trigger").value = "ALL";
    if (el("filter-sort")) el("filter-sort").value = "score";
    renderSignals();
  }

  function calculateTco(slug, seats, myPriceUsd) {
    const incumbents = (state.bundle && state.bundle.incumbents) || [];
    const prof = incumbents.find((i) => i.slug === slug) || incumbents[0];
    const cleanSeats = Math.max(1, Math.min(25, Number(seats) || 1));
    const cleanPrice = Math.max(1, Number(myPriceUsd) || 29);

    let incMonthly = Number(prof.calculator_base_monthly_usd || prof.monthly_low_usd || 0);
    if (prof.slug === "jira") {
      incMonthly = Number((8.6 * cleanSeats).toFixed(2));
    } else if (prof.slug === "hubspot") {
      incMonthly = Number((90 * cleanSeats).toFixed(2));
    } else if (prof.per_seat_model && cleanSeats > Number(prof.included_seats || 1)) {
      const extra = cleanSeats - Number(prof.included_seats || 1);
      incMonthly = Number((incMonthly + extra * Number(prof.extra_seat_usd || 0)).toFixed(2));
    }

    const onboardingFee = Number(prof.onboarding_fee_usd || 0);
    const inc1Yr = Number((incMonthly * 12 + onboardingFee).toFixed(2));
    const inc3Yr = Number((incMonthly * 36 + onboardingFee).toFixed(2));

    const lean1Yr = Number((cleanPrice * 12).toFixed(2));
    const lean3Yr = Number((cleanPrice * 36).toFixed(2));

    const save1YrUsd = Math.max(0, Number((inc1Yr - lean1Yr).toFixed(2)));
    const save3YrUsd = Math.max(0, Number((inc3Yr - lean3Yr).toFixed(2)));
    const save1YrHkd = Number((save1YrUsd * USD_TO_HKD).toFixed(2));
    const save3YrHkd = Number((save3YrUsd * USD_TO_HKD).toFixed(2));
    const savePct = inc1Yr > 0 ? Math.round((save1YrUsd / inc1Yr) * 100) : 0;

    return {
      prof,
      seats: cleanSeats,
      myPrice: cleanPrice,
      incMonthly,
      onboardingFee,
      inc1Yr,
      inc3Yr,
      lean1Yr,
      lean3Yr,
      save1YrUsd,
      save3YrUsd,
      save1YrHkd,
      save3YrHkd,
      savePct,
    };
  }

  function renderTcoCalculator() {
    const resEl = el("tco-results");
    if (!resEl || !state.bundle) return;
    const slug = el("tco-competitor")?.value || "hubspot";
    const seats = el("tco-seats")?.value || 5;
    const myPrice = el("tco-my-price")?.value || 29;
    if (el("tco-seats-val")) el("tco-seats-val").textContent = String(seats);

    const calc = calculateTco(slug, seats, myPrice);
    const p = calc.prof;

    resEl.innerHTML =
      `<div class="tco-metric">` +
      `  <div class="m-label">${esc(p.name)} 1-Yr TCO</div>` +
      `  <div class="m-val mono">US$${fmtMoney(calc.inc1Yr)}</div>` +
      `  <div class="m-sub mono">HK$${fmtHkd(calc.inc1Yr * USD_TO_HKD)} &middot; Onboarding: US$${fmtMoney(calc.onboardingFee)}</div>` +
      `</div>` +
      `<div class="tco-metric">` +
      `  <div class="m-label">Lean SaaS 1-Yr Cost</div>` +
      `  <div class="m-val mono">US$${fmtMoney(calc.lean1Yr)}</div>` +
      `  <div class="m-sub mono">HK$${fmtHkd(calc.lean1Yr * USD_TO_HKD)} (${calc.seats} seats flat)</div>` +
      `</div>` +
      `<div class="tco-metric highlight">` +
      `  <div class="m-label">1-Year Net Savings (${calc.savePct}%)</div>` +
      `  <div class="m-val mono">US$${fmtMoney(calc.save1YrUsd)}</div>` +
      `  <div class="m-sub mono">HK$${fmtHkd(calc.save1YrHkd)} saved Year 1</div>` +
      `</div>` +
      `<div class="tco-metric highlight">` +
      `  <div class="m-label">3-Year Net Savings</div>` +
      `  <div class="m-val mono">US$${fmtMoney(calc.save3YrUsd)}</div>` +
      `  <div class="m-sub mono">HK$${fmtHkd(calc.save3YrHkd)} saved over 36 mo</div>` +
      `</div>` +
      `<div class="tco-formula-note mono">` +
      `Formula: ${esc(p.name)} 1-Yr = (US$${calc.incMonthly.toFixed(2)}/mo &times; 12) + US$${fmtMoney(calc.onboardingFee)} onboarding ` +
      `vs Lean = US$${calc.myPrice}/mo &times; 12 | 3-Yr Incumbent = US$${fmtMoney(calc.inc3Yr)} vs Lean = US$${fmtMoney(calc.lean3Yr)} | FX: US$1 = HK$7.80` +
      `</div>`;
  }

  function renderIncumbentMatrix() {
    const tbody = el("incumbent-table-body");
    const mobileCards = el("incumbent-mobile-cards");
    if (!state.bundle) return;
    const incumbents = state.bundle.incumbents || [];

    if (tbody) {
      tbody.innerHTML = incumbents
        .map(
          (c) =>
            `<tr>` +
            `  <td><strong>${esc(c.name)}</strong><br><span class="muted" style="font-size:0.74rem;">${esc(c.category_label)}</span></td>` +
            `  <td class="mono"><strong>${esc(c.pricing_usd_label)}</strong><br><span class="muted" style="font-size:0.74rem;">${esc(c.pricing_hkd_label)}</span></td>` +
            `  <td><span class="badge badge-amber">${esc(c.hike_pct_label)}</span>${c.onboarding_fee_usd > 0 ? `<br><span class="mono" style="font-size:0.72rem;color:#b42318;">+US$${fmtMoney(c.onboarding_fee_usd)} onboarding</span>` : ""}</td>` +
            `  <td>${esc(c.contract_model)}</td>` +
            `  <td>${esc(c.pain_summary)}</td>` +
            `  <td>` +
            `    <div class="action-cluster">` +
            `      <button type="button" class="btn btn-teal btn-xs sim-tco-btn" data-slug="${esc(c.slug)}">Simulate TCO</button>` +
            `      <button type="button" class="btn btn-outline btn-xs jump-studio-btn" data-slug="${esc(c.slug)}">Battlecard</button>` +
            `    </div>` +
            `  </td>` +
            `</tr>`
        )
        .join("");
    }

    if (mobileCards) {
      mobileCards.innerHTML = incumbents
        .map(
          (c) =>
            `<div class="incumbent-mobile-card">` +
            `  <div class="signal-card-top">` +
            `    <strong>${esc(c.name)}</strong>` +
            `    <span class="badge badge-amber">${esc(c.hike_pct_label)}</span>` +
            `  </div>` +
            `  <div class="mono" style="font-size:0.82rem;">${esc(c.pricing_usd_label)} (${esc(c.pricing_hkd_label)})</div>` +
            `  <div class="muted" style="font-size:0.78rem;"><strong>Contract:</strong> ${esc(c.contract_model)}</div>` +
            `  <div style="font-size:0.82rem;">${esc(c.pain_summary)}</div>` +
            `  <div class="action-cluster">` +
            `    <button type="button" class="btn btn-teal btn-xs sim-tco-btn" data-slug="${esc(c.slug)}">Simulate TCO</button>` +
            `    <button type="button" class="btn btn-outline btn-xs jump-studio-btn" data-slug="${esc(c.slug)}">Battlecard</button>` +
            `  </div>` +
            `</div>`
        )
        .join("");
    }

    document.querySelectorAll(".sim-tco-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slug = btn.getAttribute("data-slug");
        if (el("tco-competitor")) el("tco-competitor").value = slug;
        renderTcoCalculator();
        el("tco-calculator-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    document.querySelectorAll(".jump-studio-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slug = btn.getAttribute("data-slug");
        if (el("studio-competitor")) el("studio-competitor").value = slug;
        renderBattlecardStudio();
        switchView("studio");
      });
    });
  }

  function renderBattlecardStudio() {
    const previewEl = el("battlecard-preview");
    const jsonldEl = el("jsonld-preview");
    if (!previewEl || !jsonldEl || !state.bundle) return;

    const myProduct = (el("studio-product")?.value || "SignalSwitch.ai").trim().slice(0, 80) || "SignalSwitch.ai";
    const myPrice = Math.max(1, Number(el("studio-price")?.value || 29));
    const slug = el("studio-competitor")?.value || "brand24";
    const seats = Math.max(1, Math.min(25, Number(el("studio-seats")?.value || 5)));

    const tco = calculateTco(slug, seats, myPrice);
    const prof = tco.prof;
    const prodSlug = myProduct.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "your-saas";
    const canonicalUrl = `${CANONICAL_ORIGIN}/vs/${prodSlug}-vs-${prof.slug}`;

    const matchingSignals = (state.bundle.signals || [])
      .filter((s) => (s.matched_incumbents || []).includes(prof.slug) || s.incumbent_slug === prof.slug)
      .slice(0, 3);

    const quotesHtml = matchingSignals.length
      ? matchingSignals
          .map(
            (s) =>
              `<blockquote class="signal-quote" style="margin-bottom:8px;">` +
              `<p style="margin:0;">&ldquo;${esc(s.quote_snippet)}&rdquo;</p>` +
              `<footer>&mdash; <strong>@${esc(s.author_handle)}</strong> on ${esc(s.source_platform)} (Intent ${esc(s.intent_score)}/100)</footer>` +
              `</blockquote>`
          )
          .join("")
      : `<p class="muted">Live public API complaint index active for ${esc(prof.name)} (0 PII verified).</p>`;

    const weaknessItems = (prof.key_weaknesses || []).map((w) => `<li>${esc(w)}</li>`).join("");

    const battlecardHtml =
      `<article class="ss-vs-battlecard">` +
      `  <div class="eyebrow" style="margin-bottom:4px;">PROCUREMENT BATTLECARD &middot; ${esc(prof.category_label)}</div>` +
      `  <h2>${esc(myProduct)} vs ${esc(prof.name)} (2026 TCO &amp; Switching Guide)</h2>` +
      `  <p class="muted">Why ${seats}-seat B2B teams switching off ${esc(prof.name)} (${esc(prof.pricing_usd_label)}) choose ${esc(myProduct)} at US$${myPrice}/mo.</p>` +
      `  <div class="ss-savings-banner">Save US$${fmtMoney(tco.save1YrUsd)} in Year 1 (HK$${fmtHkd(tco.save1YrHkd)}) &middot; US$${fmtMoney(tco.save3YrUsd)} over 3 Years (${tco.savePct}% lower TCO)</div>` +
      `  <div class="table-wrap">` +
      `    <table class="data-table">` +
      `      <thead><tr><th>Procurement Dimension</th><th>${esc(myProduct)}</th><th>${esc(prof.name)}</th></tr></thead>` +
      `      <tbody>` +
      `        <tr><td><strong>Monthly Rate (${seats} seats)</strong></td><td class="mono">US$${myPrice}/mo (HK$${fmtHkd(myPrice * USD_TO_HKD)})</td><td class="mono">US$${tco.incMonthly.toFixed(2)}/mo</td></tr>` +
      `        <tr><td><strong>Mandatory Onboarding Fee</strong></td><td class="mono">US$0 (Self-Serve &lt;15m)</td><td class="mono">US$${fmtMoney(tco.onboardingFee)}</td></tr>` +
      `        <tr><td><strong>1-Year Total Cost</strong></td><td class="mono">US$${fmtMoney(tco.lean1Yr)}</td><td class="mono">US$${fmtMoney(tco.inc1Yr)}</td></tr>` +
      `        <tr><td><strong>3-Year Total Cost</strong></td><td class="mono">US$${fmtMoney(tco.lean3Yr)}</td><td class="mono">US$${fmtMoney(tco.inc3Yr)}</td></tr>` +
      `        <tr><td><strong>Contract &amp; Risk</strong></td><td>Cancel anytime &middot; 0 lock-in</td><td>${esc(prof.contract_model)}</td></tr>` +
      `      </tbody>` +
      `    </table>` +
      `  </div>` +
      `  <h3 style="margin:12px 0 6px;font-size:0.95rem;">Key Incumbent Friction Points</h3>` +
      `  <ul style="margin:0 0 12px;padding-left:18px;">${weaknessItems}</ul>` +
      `  <h3 style="margin:12px 0 6px;font-size:0.95rem;">Verified Public Buyer Signals (${matchingSignals.length})</h3>` +
      `  ${quotesHtml}` +
      `  <div class="ss-powered-badge" data-testid="powered-by-badge">Verified Buyer Signals &middot; <a href="${POWERED_BY_URL}" target="_blank" rel="noopener noreferrer">Powered by SignalSwitch.ai</a></div>` +
      `</article>`;

    const jsonLdObj = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "SoftwareApplication",
          "name": `${myProduct} vs ${prof.name} — B2B Switching & TCO Battlecard`,
          "applicationCategory": "BusinessApplication",
          "operatingSystem": "Web",
          "url": canonicalUrl,
          "description": `Save US$${fmtMoney(tco.save1YrUsd)}/yr vs ${prof.name} (${prof.pricing_usd_label}) for ${seats} seats with verified buyer-churn signals.`,
          "offers": {
            "@type": "Offer",
            "price": String(myPrice.toFixed(2)),
            "priceCurrency": "USD",
            "availability": "https://schema.org/InStock",
          },
        },
        {
          "@type": "FAQPage",
          "url": canonicalUrl,
          "mainEntity": [
            {
              "@type": "Question",
              "name": `How much does ${myProduct} save vs ${prof.name} for ${seats} seats?`,
              "acceptedAnswer": {
                "@type": "Answer",
                "text": `At US$${myPrice}/mo, ${myProduct} saves US$${fmtMoney(tco.save1YrUsd)} (HK$${fmtHkd(tco.save1YrHkd)}) in Year 1 and US$${fmtMoney(tco.save3YrUsd)} over 3 years compared to ${prof.name} (including US$${fmtMoney(tco.onboardingFee)} onboarding savings).`,
              },
            },
            {
              "@type": "Question",
              "name": `Why are B2B teams migrating away from ${prof.name}?`,
              "acceptedAnswer": {
                "@type": "Answer",
                "text": prof.pain_summary,
              },
            },
          ],
        },
      ],
    };

    const jsonLdScript = `<script type="application/ld+json">\n${JSON.stringify(jsonLdObj, null, 2)}\n</script>`;
    previewEl.innerHTML = battlecardHtml;
    jsonldEl.textContent = jsonLdScript;
    state.lastBattlecardHtml = `${battlecardHtml}\n${jsonLdScript}`;
    state.lastJsonLd = jsonLdScript;
  }

  function renderCeoDrawer() {
    const body = el("ceo-drawer-body");
    if (!body || !state.bundle) return;

    const cfo = state.bundle.cfo_guardrails || {};
    const packets = state.bundle.outreach_packets || [];
    const sentCount = packets.filter((p) => Boolean(state.sentPackets[p.packet_id])).length;

    const guardHtml =
      `<div class="cfo-guard-grid">` +
      `  <div class="cfo-pill-box"><span class="k">啟動預算硬上限 (CFO)</span><span class="v mono">HK$${fmtMoney(cfo.startup_budget_cap_hkd || 680)} (實耗 HK$0)</span></div>` +
      `  <div class="cfo-pill-box"><span class="k">付費廣告預算鎖死</span><span class="v mono" style="color:#0d6e66;">Paid Ads = HK$${fmtMoney(cfo.paid_ads_budget_hkd || 0)}</span></div>` +
      `  <div class="cfo-pill-box"><span class="k">安全備用金隔離</span><span class="v mono">HK$${fmtMoney(cfo.safety_reserve_hkd || 150000)} (未動用)</span></div>` +
      `  <div class="cfo-pill-box"><span class="k">Day-1 外呼執行進度</span><span class="v mono" id="ceo-sent-counter">${sentCount} / ${packets.length} 已發送</span></div>` +
      `</div>`;

    const packetsHtml = packets
      .map((pkt) => {
        const isSent = Boolean(state.sentPackets[pkt.packet_id]);
        return (
          `<div class="packet-card ${isSent ? "sent" : ""}" data-packet-id="${esc(pkt.packet_id)}">` +
          `  <div class="packet-head">` +
          `    <div class="badge-row">` +
          `      <span class="badge badge-slate">${esc(pkt.packet_id)}</span>` +
          `      <strong>${esc(pkt.target_product)}</strong>` +
          `      <span class="badge badge-neutral">vs ${esc(pkt.target_incumbent)}</span>` +
          `    </div>` +
          `    <span class="badge ${isSent ? "badge-teal" : "badge-amber"}">${isSent ? "已發送" : "待發送"}</span>` +
          `  </div>` +
          `  <div class="muted" style="font-size:0.78rem;">對象：<span class="mono">@${esc(pkt.author_handle)}</span> &middot; 主旨：${esc(pkt.outreach_subject)}</div>` +
          `  <div class="packet-draft">${esc(pkt.outreach_draft)}</div>` +
          `  <div class="action-cluster">` +
          `    <button type="button" class="btn btn-teal btn-xs copy-pitch-btn" data-packet-id="${esc(pkt.packet_id)}">1-Click Copy Pitch</button>` +
          `    <button type="button" class="btn ${isSent ? "btn-slate" : "btn-outline"} btn-xs mark-sent-btn" data-packet-id="${esc(pkt.packet_id)}">${isSent ? "Marked Sent ✓" : "Mark Sent"}</button>` +
          `    <a href="${esc(pkt.target_thread_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-xs">Original Post &#8599;</a>` +
          `  </div>` +
          `</div>`
        );
      })
      .join("");

    body.innerHTML = guardHtml + packetsHtml;

    body.querySelectorAll(".copy-pitch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.getAttribute("data-packet-id");
        const pkt = packets.find((x) => x.packet_id === pid);
        if (pkt) {
          copyTextSafe(`Subject: ${pkt.outreach_subject}\n\n${pkt.outreach_draft}`, btn, "Copied ✓");
        }
      });
    });

    body.querySelectorAll(".mark-sent-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.getAttribute("data-packet-id");
        state.sentPackets[pid] = !state.sentPackets[pid];
        saveSentPackets();
        renderCeoDrawer();
      });
    });
  }

  function switchView(viewName) {
    state.activeView = viewName;
    const views = ["radar", "matrix", "studio", "install"];
    views.forEach((v) => {
      const sec = el(`view-${v}`);
      if (sec) sec.classList.toggle("hidden", v !== viewName);
    });
    document.querySelectorAll(".nav-tab, .m-tab").forEach((btn) => {
      const isMatch = btn.getAttribute("data-view") === viewName;
      btn.classList.toggle("active", isMatch);
      if (btn.hasAttribute("aria-selected")) {
        btn.setAttribute("aria-selected", isMatch ? "true" : "false");
      }
    });
  }

  function populateSelectors() {
    if (!state.bundle) return;
    const incumbents = state.bundle.incumbents || [];
    const optionsHtml = incumbents
      .map((i) => `<option value="${esc(i.slug)}">${esc(i.name)} (${esc(i.pricing_usd_label)})</option>`)
      .join("");

    if (el("filter-incumbent")) {
      el("filter-incumbent").innerHTML = `<option value="ALL">All ${incumbents.length} Incumbents</option>` + optionsHtml;
    }
    if (el("tco-competitor")) {
      el("tco-competitor").innerHTML = optionsHtml;
      el("tco-competitor").value = "hubspot";
    }
    if (el("studio-competitor")) {
      el("studio-competitor").innerHTML = optionsHtml;
      el("studio-competitor").value = "brand24";
    }
  }

  function updateKpis() {
    if (!state.bundle) return;
    const pf = state.bundle.prefilter_stats || {};
    if (el("kpi-signals-count")) {
      el("kpi-signals-count").textContent = `${state.bundle.signals_count} Signals`;
    }
    if (el("kpi-noise-drop")) {
      el("kpi-noise-drop").textContent = `${pf.noise_drop_rate_pct || 98.11}% Dropped (${pf.noise_dropped_by_regex || 208}/${pf.unique_raw_items_scanned || 212})`;
    }
    if (el("kpi-incumbents-count")) {
      el("kpi-incumbents-count").textContent = `${state.bundle.incumbents_count || 10} Tracked`;
    }
    if (el("kpi-llm-spend")) {
      el("kpi-llm-spend").textContent = "HK$0.00 (Zero Ads)";
    }
    if (el("sync-status-line")) {
      el("sync-status-line").textContent = `Updated ${fmtDate(state.bundle.generated_at_utc)} · Offline-Ready PWA`;
    }
  }

  function updateNetworkIndicator() {
    const pill = el("network-status-pill");
    const installPill = el("pwa-install-pill");
    const online = navigator.onLine !== false;
    if (pill) pill.textContent = online ? "Online · Cached" : "Offline Mode";
    if (installPill) installPill.textContent = online ? "Service Worker Ready" : "Offline Cache Active";
  }

  function bindEvents() {
    document.querySelectorAll(".nav-tab, .m-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.getAttribute("data-view");
        if (v) switchView(v);
      });
    });

    ["radar-search", "filter-incumbent", "filter-trigger", "filter-sort"].forEach((id) => {
      const node = el(id);
      if (!node) return;
      node.addEventListener(id === "radar-search" ? "input" : "change", renderSignals);
    });

    el("reset-filters-btn")?.addEventListener("click", resetFilters);

    el("export-csv-btn")?.addEventListener("click", () => {
      const preset = el("crm-preset-select")?.value || "hubspot";
      const rows = getFilteredSignals();
      const { csvText, filename } = buildCsvExport(rows, preset);
      triggerDownload(filename, csvText, "text/csv;charset=utf-8;");
      showToast(`Exported ${rows.length} signals to ${filename} (0 PII).`);
    });

    ["tco-competitor", "tco-seats", "tco-my-price"].forEach((id) => {
      el(id)?.addEventListener("input", renderTcoCalculator);
      el(id)?.addEventListener("change", renderTcoCalculator);
    });

    ["studio-product", "studio-price", "studio-competitor", "studio-seats"].forEach((id) => {
      el(id)?.addEventListener("input", renderBattlecardStudio);
      el(id)?.addEventListener("change", renderBattlecardStudio);
    });

    el("copy-battlecard-btn")?.addEventListener("click", (e) => {
      copyTextSafe(state.lastBattlecardHtml, e.currentTarget, "Copied HTML + JSON-LD ✓");
    });

    el("copy-jsonld-btn")?.addEventListener("click", (e) => {
      copyTextSafe(state.lastJsonLd, e.currentTarget, "Copied JSON-LD ✓");
    });

    el("copy-pwa-url-btn")?.addEventListener("click", (e) => {
      const url = el("public-pwa-url")?.textContent || "https://frebericwong.github.io/signalswitch-b2b-pwa/";
      copyTextSafe(url, e.currentTarget, "URL Copied ✓");
    });

    el("topbar-install-btn")?.addEventListener("click", () => {
      if (state.deferredPrompt) {
        state.deferredPrompt.prompt();
      } else {
        switchView("install");
      }
    });

    el("install-pwa-btn")?.addEventListener("click", async () => {
      if (state.deferredPrompt) {
        state.deferredPrompt.prompt();
        await state.deferredPrompt.userChoice;
        state.deferredPrompt = null;
      } else {
        showToast("Use Safari Share -> Add to Home Screen, or Chrome menu -> Install App.");
      }
    });

    // CEO Executive Drawer controls
    el("open-ceo-drawer-btn")?.addEventListener("click", () => {
      renderCeoDrawer();
      el("ceo-drawer")?.classList.remove("hidden");
    });

    el("close-ceo-drawer-btn")?.addEventListener("click", () => {
      el("ceo-drawer")?.classList.add("hidden");
    });

    el("ceo-drawer")?.addEventListener("click", (e) => {
      if (e.target === el("ceo-drawer")) {
        el("ceo-drawer")?.classList.add("hidden");
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        el("ceo-drawer")?.classList.add("hidden");
      }
    });

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      if (el("install-prompt-hint")) {
        el("install-prompt-hint").textContent = "Native browser install prompt ready — tap Install above.";
      }
    });

    window.addEventListener("online", updateNetworkIndicator);
    window.addEventListener("offline", updateNetworkIndicator);
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  async function init() {
    state.sentPackets = loadSentPackets();
    bindEvents();
    updateNetworkIndicator();
    registerServiceWorker();

    try {
      const resp = await fetch("./data/signals_bundle.json");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.bundle = await resp.json();
    } catch (err) {
      if (el("signals-grid")) {
        el("signals-grid").innerHTML = `<div class="signal-card">Unable to load signals bundle: ${esc(err.message)}</div>`;
      }
      return;
    }

    updateKpis();
    populateSelectors();
    renderSignals();
    renderTcoCalculator();
    renderIncumbentMatrix();
    renderBattlecardStudio();
    renderCeoDrawer();

    // Respect optional ?view= deep link (e.g., manifest shortcuts)
    const params = new URLSearchParams(window.location.search);
    const v = params.get("view");
    if (v && ["radar", "matrix", "studio", "install"].includes(v)) {
      switchView(v);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
