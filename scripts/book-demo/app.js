/* ============================================================================
   "Book a HackerRank demo" — clickable, front-end-only prototype.
   Screens: identify → loading → book (calendar) | intent fork → confirmation.
   All data is mocked in ./mock-services.js.
   ============================================================================ */
import {
  enrich, enrichCompany, route, getSlots, book, companyHint, PRODUCTS,
  COUNTRIES, countryByCode, PERSONAL_DOMAINS,
} from "./mock-services.js?v=89";

const app = document.getElementById("bd-app");

/* ---- app state ---- */
const params = new URLSearchParams(location.search);
const validProducts = ["chakra", "interview", "all"];
const urlProduct = validProducts.includes(params.get("product")) ? params.get("product") : null;
// Layout variation: v1 = split (headline left / content right), v2 = centered,
// v3 = heading on top + form card left + customer testimonial right (no product
// selector, no checklist). v3 is set per-page via <body data-layout="v3">.
const layoutHint = params.get("layout") || (document.body && document.body.dataset.layout) || "";
const initLayout = layoutHint === "v2" ? "v2" : layoutHint === "v3" ? "v3" : "v1";
// Existing-customer fork presentation: "fullscreen" (split panels, default) or
// "incard" (the two choices sit inside the right stage card, like the calendar).
const forkVariant = params.get("fork") || (document.body && document.body.dataset.fork) || "fullscreen";

const state = {
  screen: "identify",
  email: "",
  emailError: "",
  profile: null,
  product: urlProduct || "chakra", // Chakra is preselected by default
  productPreselected: !!urlProduct,
  layout: initLayout,

  dropdownOpen: false,
  editing: false,
  companyValue: "",
  sizeValue: "",
  sizeError: "",
  countryValue: "",
  countryError: "",
  countryOpen: false,
  countryQuery: "",
  countryActive: 0,
  validating: false,       // email → backend lookup in progress
  validated: false,        // lookup done, size/location revealed
  validatedEmail: "",      // which email the current reveal belongs to
  emailPersonal: false,    // a personal/consumer email was entered
  returnScreen: "identify", // where "Back" on the contact page returns to
  contactSent: false,      // contact-us form submitted
  contactError: "",
  contactName: "",
  contactMsg: "",
  tcsMsg: "",          // existing-customer (tcs.com) fork: hiring-solutions message
  tcsError: "",
  tcsSent: false,
  tcsHiringOpen: false, // in-card fork: hiring option expanded to the message box
  pendingFork: false,  // loading → existing-customer fork
  rep: null,
  slots: null,
  selectedDayId: null,
  selectedTime: null,
  bookingNote: "",         // optional "anything to add" note on the calendar
  requestingTime: false,
  loadingText: "Getting things ready…",
  booking: null,
  protoState: null,
  protoMenuOpen: false,
};

/* ---- prototype states (state switcher) ---- */
const PROTO_STATES = [
  { key: "1", name: "New enterprise lead", email: "priya@acme.com" },
  { key: "2", name: "Existing customer", email: "priya@globex.com" },
  { key: "3", name: "Small team", email: "dev@tinylabs.io" },
  { key: "4", name: "Unknown business domain", email: "pat@newco.com" },
  { key: "5", name: "Personal email (blocked)", email: "alex@gmail.com" },
  { key: "6", name: "Location gap", email: "priya@northwind.com" },
];
const showProto =
  params.get("proto") === "1" ||
  location.hostname === "localhost" ||
  location.hostname === "127.0.0.1";

/* ---- helpers ---- */
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
const emailValid = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e).trim());
const personalEmail = (e) => {
  const d = String(e).trim().toLowerCase().split("@")[1];
  return !!d && PERSONAL_DOMAINS.has(d);
};
// Internal HackerRank emails keep the step-by-step flow (reveal details on the
// identify screen, then pick a slot); everyone else goes straight to the
// calendar with their details prefilled and editable there.
const internalEmail = (e) => {
  const d = String(e).trim().toLowerCase().split("@")[1];
  return !!d && (d === "hackerrank.com" || d.endsWith(".hackerrank.com"));
};
// Existing HRW-customer domains whose people often arrive to practice, not buy —
// route them to a practice-vs-hiring fork instead of the booking flow.
const EXISTING_CUSTOMER_DOMAINS = new Set(["tcs.com"]);
const existingCustomerFork = (e) => {
  const d = String(e).trim().toLowerCase().split("@")[1];
  return !!d && EXISTING_CUSTOMER_DOMAINS.has(d);
};
const avatar = (initials, cls = "") =>
  `<span class="bd-avatar ${cls}" aria-hidden="true">${esc(initials)}</span>`;

const clockIcon =
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="6.25" stroke="currentColor" stroke-width="1.4"/>
    <path d="M8 4.75V8l2.25 1.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
const personIcon =
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="5" r="2.5" stroke="currentColor" stroke-width="1.4"/>
    <path d="M3 13c0-2.2 2.2-3.75 5-3.75S13 10.8 13 13" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`;

/* Company-size options for the identify form. */
const SIZE_OPTIONS = ["1–50", "51–200", "201–1,000", "1,001–5,000", "5,001–10,000", "10,000+"];

/* Chevron for the native <select> fields (native arrow is stripped in CSS). */
const selectChev =
  `<svg class="bd-selectwrap__chev" width="14" height="9" viewBox="0 0 14 9" aria-hidden="true"><path d="M1 1.5 7 7.5 13 1.5" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const searchIcon =
  `<svg class="bd-combo__searchicon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.5"/><path d="M11 11l3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const googleLogo =
  `<svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.5 13.2l7.9 6.2C12.3 13.3 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.1 5.3-4.6 7l7.1 5.5c4.2-3.9 6.6-9.6 6.6-16z"/><path fill="#FBBC05" d="M10.4 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.5 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.3 0 11.6-2.1 15.5-5.7l-7.1-5.5c-2 1.3-4.5 2.1-8.4 2.1-6.4 0-11.7-3.8-13.6-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z"/></svg>`;
const outlookLogo =
  `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect width="16" height="16" rx="3" fill="#0F6CBD"/><path d="M8 4.1c-1.9 0-3.3 1.65-3.3 3.9S6.1 11.9 8 11.9s3.3-1.65 3.3-3.9S9.9 4.1 8 4.1zm0 6.1c-1 0-1.7-.95-1.7-2.2S7 5.8 8 5.8s1.7.95 1.7 2.2S9 10.2 8 10.2z" fill="#fff"/></svg>`;

/* One-line product descriptions. */
const PRODUCT_DESC = {
  chakra: "AI interviewer that actually works",
  interview: "Pair programming for the agentic era",
  all: "Chakra, Screen & Interview demos",
};

/* Left-panel showcase media per product. Swap any of these for a real GIF/MP4
   (e.g. assets/products/chakra.gif) and the panel plays it with no other change.
   Only chakra/interview previews exist today; "all" reuses the Chakra preview. */
const PRODUCT_MEDIA = {
  chakra: "assets/products/chakra-preview.png",
  interview: "assets/products/interview-preview.png",
  all: "assets/products/chakra-preview.png",
};
const PRODUCT_LABEL = { chakra: "Chakra", interview: "Interview", all: "All products" };
const PRODUCT_ICON = { chakra: "chakra.svg", interview: "interview.svg", all: "allproducts.svg" };
const PRODUCT_ORDER = ["chakra", "interview", "all"];

/* Book-screen labels that reflect the product chosen on the identify screen. */
const BOOK_TITLE = { chakra: "HackerRank", interview: "Interview", all: "HackerRank" };
const PRODUCT_EXPERTISE = {
  chakra: "Solutions specialist",
  interview: "Interview specialist",
  all: "Solutions consultant",
};

/* Branded "try it yourself" cards — shown on identify and on the book screen. */
function tryItSection() {
  // Just a text link (no card). Points to the relevant product's try experience.
  const href = state.product === "interview" ? "#" : "start-free-trial.html";
  const noNav = href === "#" ? ' data-action="try"' : "";
  return `<p class="bd-tryit-link">Don't have 30 minutes?
    <a class="bd-link" href="${href}"${noNav}>Try it yourself &rarr;</a></p>`;
}

/* The product-expertise label only applies to product/solutions reps. Customer
   (CSM) and small-team (growth) reps keep their own title. */
function repTitle() {
  if (state.rep.id === "csm" || state.rep.id === "growth") return state.rep.title;
  return PRODUCT_EXPERTISE[state.product] || state.rep.title;
}

function bannerFor(p) {
  if (!p) return "";
  if (p.isCustomer) return `${p.company} already uses HackerRank, so you'll meet your account team.`;
  if (p.tier === "smallteam") return "For smaller teams we suggest a quick 15-min call, or try it yourself below.";
  return "";
}

/* ============================================================================
   Render
   ============================================================================ */
function render() {
  app.innerHTML = SCREENS[state.screen] ? SCREENS[state.screen]() : "";
  renderProtoBar();
  syncLayoutToggle();
  // Hide the testimonial strip on the confirmation (thank-you) screen.
  // Only the full-screen fork takes over the page (plain bg, no strip); the
  // in-card fork lives in the stage like the calendar, so it keeps both.
  const forkFull = state.screen === "existingFork" && forkVariant === "fullscreen";
  const trust = document.querySelector(".bd-trust");
  if (trust) trust.style.display = (state.screen === "confirm" || forkFull) ? "none" : "";
  document.body.classList.toggle("bd-plain-bg", forkFull);
  afterMount();
}

/* Reflect the active layout on the header V1/V2 toggle (lives outside #bd-app). */
function syncLayoutToggle() {
  document.querySelectorAll(".bd-ltoggle__btn").forEach((b) =>
    b.classList.toggle("is-on", b.dataset.layout === state.layout));
}

const SCREENS = {
  identify: renderIdentify,
  loading: renderLoading,
  location: renderLocation,
  fork: renderFork,
  existingFork: renderExistingFork,
  community: renderCommunity,
  book: renderBook,
  confirm: renderConfirm,
  contact: renderContact,
};

/* Shared two-column stage: a static headline on the left, screen content on the
   right. Used by identify → loading → book so the left stays put while the
   right swaps from the form to the calendar. */
const DEMO_CHECK = `<svg class="bd-demolist__check" viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><path d="M5 10.5l3.2 3.2L15 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/* Generic, product-agnostic value points for the v1 left column. */
const DEMO_POINTS = [
  "Learn how HackerRank fits into your hiring workflow",
  "See how we screen and interview any role, at scale",
  "Get pricing built for your team",
];
function demoInfo() {
  const points = DEMO_POINTS;
  const items = points.map(
    (point) => `<li class="bd-demolist__item">${DEMO_CHECK}<span>${point}</span></li>`
  ).join("");
  return `
    <div class="bd-demoinfo">
      <p class="bd-demoinfo__lead">In 30 minutes, you'll:</p>
      <ul class="bd-demolist">${items}</ul>
    </div>`;
}

function stageLayout(right) {
  return `
  <main class="bd-screen bd-stage" aria-labelledby="bd-id-title">
    <div class="bd-stage__left">
      <h1 class="bd-hero__title" id="bd-id-title">Book a HackerRank<br />demo</h1>
      ${demoInfo()}
    </div>
    <div class="bd-stage__right">${right}</div>
  </main>`;
}

/* ===== v3 layout: heading on top, form card left, customer testimonial right =====
   Reuses the current flow; the only differences are the frame (below) plus a
   hidden product selector (handled in renderIdentify). */
const VOICE_HOST = "https://hackerrank.withsherpa.site/_sherpa/assets/static/hr-v1";
const CF_STREAM = "https://customer-f790wlz2d5j6kkhy.cloudflarestream.com";
const hlsUrl = (uid) => `${CF_STREAM}/${uid}/manifest/video.m3u8`;
const VOICES = [
  { quote: "“We insist on it.”", label: "DeepL makes candidates use AI in its new interview round",
    photo: `${VOICE_HOST}/t-deepl-smile.webp`, logo: `${VOICE_HOST}/t-logo-deepl.svg`, company: "DeepL",
    video: "f19901c76b601d1f41ce7b7e44b9ec95" },
  { quote: "1,000+", label: "People hired as Cerebras scaled, with HackerRank",
    photo: `${VOICE_HOST}/t-cerebras.webp`, logo: `${VOICE_HOST}/t-logo-cerebras.svg`, company: "Cerebras",
    video: "26dbc856835b403b61f6071f7d9aa8fb" },
  { quote: "“A game changer”", label: "HackerRank helps HPE find the brightest talent across regions",
    photo: `${VOICE_HOST}/t-hpe-smile.webp`, logo: `${VOICE_HOST}/t-logo-hpe.svg`, company: "HPE",
    video: null },
  { quote: "“Engineering fundamentals still matter.”", label: "But can someone build with AI, business context and judgment?",
    photo: `${VOICE_HOST}/t-adobe-smile.webp`, logo: `${VOICE_HOST}/t-logo-adobe.svg`, company: "Adobe",
    video: "a17d027c898fe7ac4a10e93b1025d6df" },
];
const activeVoice = VOICES[Math.floor(Math.random() * VOICES.length)];
function renderVoice() {
  const v = activeVoice;
  const media = v.video
    ? `<video class="bd-voice__media" data-hls="${hlsUrl(v.video)}" poster="${v.photo}"
         muted loop playsinline preload="auto" aria-hidden="true"></video>`
    : `<img class="bd-voice__media" src="${v.photo}" alt="" loading="lazy" />`;
  return `<figure class="bd-voice ${v.video ? "bd-voice--video" : "bd-voice--photo"}">
    ${media}
    <span class="bd-voice__fade" aria-hidden="true"></span>
    <img class="bd-voice__logo" src="${v.logo}" alt="${esc(v.company)}" loading="lazy" />
    <figcaption class="bd-voice__foot">
      <p class="bd-voice__quote">${esc(v.quote)}</p>
      <p class="bd-voice__label">${esc(v.label)}</p>
    </figcaption>
  </figure>`;
}
function initVoiceVideo() {
  const vid = app.querySelector("video.bd-voice__media[data-hls]");
  if (!vid || vid.dataset.wired) return;
  vid.dataset.wired = "1";
  vid.muted = true;
  const src = vid.dataset.hls;
  const start = () => { const p = vid.play(); if (p && p.catch) p.catch(() => {}); };
  setTimeout(start, 3000);
  if (vid.canPlayType("application/vnd.apple.mpegurl")) {
    vid.src = src;
  } else if (window.Hls && window.Hls.isSupported()) {
    const hls = new window.Hls({ capLevelToPlayerSize: true, startLevel: -1 });
    hls.loadSource(src);
    hls.attachMedia(vid);
  }
}
function v3Layout(inner) {
  return `
  <main class="bd-screen bd-studio" aria-labelledby="bd-id-title">
    <div class="bd-studio__cols">
      <div class="bd-studio__left">
        <header class="bd-studio__head">
          <h1 class="bd-hero__title" id="bd-id-title">See HackerRank<br />in action</h1>
          <p class="bd-studio__sub">Attend a live, personalized demo with one of our product experts to learn how to hire for the agentic era.</p>
        </header>
        <div class="bd-studio__main">${inner}</div>
      </div>
      <aside class="bd-studio__voice">${renderVoice()}</aside>
    </div>
  </main>`;
}

/* v2 centered hero header — shared across identify / loading / book so the
   top stays put and the transition into the calendar feels seamless. */
function v2Header() {
  return `
    <header class="bd-stack__head">
      <h1 class="bd-hero__title" id="bd-id-title">See HackerRank in action</h1>
      <p class="bd-hero__sub">Attend a live, personalized demo with one of our product experts to learn how to hire for the agentic era.</p>
    </header>`;
}

/* v2 centered shell: static hero header on top, screen content below. */
function v2Layout(inner) {
  return `
  <main class="bd-screen bd-identify bd-identify--center" aria-labelledby="bd-id-title">
    <div class="bd-stack">
      ${v2Header()}
      ${inner}
    </div>
  </main>`;
}

/* ---- Screen 1: Identify ---- */
function renderIdentify() {
  const p = state.profile;
  // Personal email is a hard validation error: red field + clear message.
  const emailErrMsg = state.emailError
    || (state.emailPersonal ? "Please use your business email to book a demo." : "");
  // All details in → the final "Schedule a demo" step; otherwise just "Continue".
  const ctaReady = state.validated && state.countryValue;
  const form = `
      <form class="bd-emailform" data-action="email-submit" novalidate>
        <div class="bd-formrow">
          <label class="bd-label" for="bd-email">Business email</label>
          <input class="bd-input ${emailErrMsg ? "bd-input--error" : ""}" type="email"
                 id="bd-email" name="email" placeholder="name@company.com"
                 autocomplete="email" value="${esc(state.email)}"
                 aria-invalid="${emailErrMsg ? "true" : "false"}"
                 ${emailErrMsg ? 'aria-describedby="bd-email-err"' : ""} />
          ${emailErrMsg
            ? `<p class="bd-error" id="bd-email-err" role="alert">${esc(emailErrMsg)}</p>`
            : ""}
          ${state.emailPersonal
            ? `<p class="bd-personal__alt">Are you a developer?
                 <a class="bd-link" href="#" data-action="community">Join our community &rarr;</a></p>`
            : ""}
          ${state.validating
            ? `<p class="bd-validating" role="status"><span class="bd-validating__spin" aria-hidden="true"></span>Looking up your company…</p>`
            : ""}
          ${state.layout === "v1" && !state.validated && !state.validating && !emailErrMsg && !state.emailPersonal
            ? `<p class="bd-field-hint">We'll auto-fill your company details from your email. No long forms.</p>`
            : ""}
        </div>

        ${state.validated ? `
        <div class="bd-reveal">
          <div class="bd-formrow">
            <label class="bd-label" for="bd-company-name">Company name</label>
            <input class="bd-input" type="text" id="bd-company-name" name="company"
                   placeholder="Company name" value="${esc(state.companyValue)}" autocomplete="organization" />
          </div>
          <div class="bd-formrow">
            <label class="bd-label" for="bd-country-trigger">Country</label>
            ${renderCountryCombo()}
            ${state.countryError ? `<p class="bd-error" id="bd-country-err" role="alert">${esc(state.countryError)}</p>` : ""}
            <p class="bd-field-hint">We use this to show demo times in your local timezone.</p>
          </div>
        </div>` : ""}

        <button class="bd-btn bd-btn--primary bd-btn--block" type="submit">${ctaReady ? "Select a slot" : "Find a time &rarr;"}</button>
        <p class="bd-card-dev">Are you a developer? <a class="bd-link" href="#" data-action="community">Join our community &rarr;</a></p>
      </form>`;

  // v3 — title + subline + form (no card wrapper) left, large 9:16 film right.
  if (state.layout === "v3") {
    return v3Layout(form);
  }
  // v2 — centered single column (hero on top, form below).
  if (state.layout === "v2") {
    return v2Layout(`<div class="bd-formcard">${form}</div>`);
  }
  // v1 — split (headline left / form card right, matching the calendar card).
  // A row of the four HackerRank product logos sits at the top of the card for
  // visual interest; the form sits below.
  return stageLayout(`<div class="bd-v1card bd-v1card--identify">${form}</div>`);
}

/* Product switcher — simple text segmented pills (no logos). */
function renderProductTabs() {
  // Visual cards: logo + name + one-line description (styled per layout via CSS).
  return `<div class="bd-prodsel" role="tablist" aria-labelledby="bd-product-label">
    ${PRODUCT_ORDER.map((id) => `
      <button type="button" role="tab" class="bd-prodsel__card ${state.product === id ? "is-on" : ""}"
        aria-selected="${state.product === id}" data-action="product" data-product="${id}">
        <span class="bd-prodsel__icon"><img src="assets/products/${PRODUCT_ICON[id]}" alt="" aria-hidden="true" /></span>
        <span class="bd-prodsel__text">
          <span class="bd-prodsel__name">${esc(PRODUCT_LABEL[id])}</span>
          <span class="bd-prodsel__desc">${esc(PRODUCT_DESC[id])}</span>
        </span>
      </button>`).join("")}
  </div>`;
}

/* Company size — compact dropdown (matches the location field). */
function renderSizeSelect() {
  return `<div class="bd-selectwrap">
    <select class="bd-input" id="bd-size-sel" data-action="size-pick" aria-labelledby="bd-size-label">
      <option value="" ${state.sizeValue ? "" : "selected"} disabled hidden>Select company size</option>
      ${SIZE_OPTIONS.map((o) => `<option ${state.sizeValue === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
    </select>
    ${selectChev}
  </div>`;
}

/* Company location — searchable, keyboard-navigable combobox with flags. */
function filteredCountries() {
  const q = state.countryQuery.trim().toLowerCase();
  if (!q) return COUNTRIES;
  return COUNTRIES.filter(
    (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q || c.region.toLowerCase().includes(q)
  );
}
function countryOptionsHTML() {
  const list = filteredCountries();
  if (!list.length) return `<li class="bd-combo__empty" role="presentation">No matches</li>`;
  return list.map((c, i) => `
    <li id="bd-co-${c.code}" role="option" aria-selected="${state.countryValue === c.code}"
        class="bd-combo__opt ${i === state.countryActive ? "is-active" : ""} ${state.countryValue === c.code ? "is-sel" : ""}"
        data-action="country-pick" data-code="${c.code}">
      <span class="bd-combo__flag" aria-hidden="true">${c.flag}</span>
      <span class="bd-combo__name">${esc(c.name)}</span>
      <span class="bd-combo__meta">${esc(c.region)} · ${esc(c.tz)}</span>
    </li>`).join("");
}
function renderCountryCombo() {
  const sel = countryByCode(state.countryValue);
  const triggerInner = sel
    ? `<span class="bd-combo__flag" aria-hidden="true">${sel.flag}</span><span class="bd-combo__name">${esc(sel.name)}</span>`
    : `<span class="bd-combo__placeholder">Select a country</span>`;
  const active = filteredCountries()[state.countryActive];
  return `<div class="bd-combo ${state.countryOpen ? "is-open" : ""} ${state.countryError ? "has-error" : ""}" data-combo>
    <button type="button" class="bd-combo__trigger" id="bd-country-trigger" data-action="country-toggle"
      role="combobox" aria-haspopup="listbox" aria-expanded="${state.countryOpen}" aria-controls="bd-combo-list"
      ${state.countryError ? 'aria-invalid="true"' : ""}>
      ${triggerInner}
      ${selectChev}
    </button>
    <div class="bd-combo__panel" ${state.countryOpen ? "" : "hidden"}>
      <div class="bd-combo__searchwrap">
        ${searchIcon}
        <input class="bd-combo__search" type="text" id="bd-country-search" placeholder="Search ${COUNTRIES.length}+ countries"
          autocomplete="off" spellcheck="false" aria-controls="bd-combo-list"
          aria-activedescendant="${active ? "bd-co-" + active.code : ""}"
          data-action="country-search" value="${esc(state.countryQuery)}" />
      </div>
      <ul class="bd-combo__list" id="bd-combo-list" role="listbox" aria-label="Countries">${countryOptionsHTML()}</ul>
    </div>
  </div>`;
}

/* Re-render only the option list (keeps the search input focused + caret). */
function updateCountryList() {
  const ul = document.getElementById("bd-combo-list");
  if (!ul) return;
  ul.innerHTML = countryOptionsHTML();
  const active = filteredCountries()[state.countryActive];
  const search = document.getElementById("bd-country-search");
  if (search) search.setAttribute("aria-activedescendant", active ? "bd-co-" + active.code : "");
  const activeEl = active ? document.getElementById("bd-co-" + active.code) : null;
  if (activeEl) activeEl.scrollIntoView({ block: "nearest" });
}

/* ---- Screen 2: Loading ---- */
function renderLoading() {
  const spinner = `
    <div class="bd-loading__inner" aria-live="polite">
      <div class="bd-spinner" aria-hidden="true"></div>
      <p class="bd-loading__text">${esc(state.loadingText)}</p>
    </div>`;
  if (state.layout === "v3") {
    // Slot selection stands on its own (no testimonial) → centered booking view.
    return v2Layout(spinner);
  }
  if (state.layout === "v2") {
    return v2Layout(spinner);
  }
  // Heading to the in-card fork → a single loader card (no calendar ghost prefill),
  // so loader → fork card doesn't shift.
  if (state.pendingFork && forkVariant === "incard") {
    return stageLayout(`<div class="bd-v1card bd-v1card--loading">${spinner}</div>`);
  }
  // v1 — ghost prefill card (reserves space) + the loader card, so the two-card
  // layout matches the calendar screen and loader → calendar doesn't jerk.
  return stageLayout(`<div class="bd-prefillcard bd-prefillcard--ghost" aria-hidden="true"></div><div class="bd-v1card bd-v1card--loading">${spinner}</div>`);
}

/* ---- Screen 2b: Location (only when enrichment can't prefill it) ---- */
function renderLocation() {
  const company = state.profile && state.profile.company;
  const opts = COUNTRIES.map((c) =>
    `<option value="${c.code}" ${state.countryValue === c.code ? "selected" : ""}>${esc(c.name)}</option>`
  ).join("");
  return `
  <main class="bd-screen bd-identify" aria-labelledby="bd-loc-title">
    <div class="bd-stack">
      <header class="bd-stack__head">
        <h1 class="bd-hero__title" id="bd-loc-title">Where's your<br />team based?</h1>
        <ul class="bd-meta">
          <li class="bd-meta__item">${personIcon}<span>So we match you with the right regional expert</span></li>
        </ul>
      </header>

      <form class="bd-emailform" data-action="location-submit" novalidate>
        <label class="bd-label" for="bd-country">${company ? esc(company) + " is based in" : "Company location"}</label>
        <div class="bd-selectwrap">
          <select class="bd-input ${state.countryError ? "bd-input--error" : ""}" id="bd-country"
                  data-action="country" aria-invalid="${state.countryError ? "true" : "false"}"
                  ${state.countryError ? 'aria-describedby="bd-country-err"' : ""}>
            <option value="" ${state.countryValue ? "" : "selected"} disabled hidden>Select a country</option>
            ${opts}
          </select>
          <svg class="bd-selectwrap__chev" width="14" height="9" viewBox="0 0 14 9" aria-hidden="true"><path d="M1 1.5 7 7.5 13 1.5" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
        ${state.countryError
          ? `<p class="bd-error" id="bd-country-err" role="alert">${esc(state.countryError)}</p>`
          : ""}
        <button class="bd-btn bd-btn--primary bd-btn--block" type="submit">Continue</button>
      </form>
    </div>
  </main>`;
}

/* ---- Screen 3b: Intent fork ---- */
function renderFork() {
  return `
  <main class="bd-screen bd-fork" aria-labelledby="bd-fork-title">
    <div class="bd-card bd-fork__card">
      <h1 class="bd-h1" id="bd-fork-title">What brings you to HackerRank?</h1>
      <p class="bd-sub">Pick the one that fits and we'll take you to the right place.</p>
      <div class="bd-fork__options" role="group" aria-labelledby="bd-fork-title">
        <button class="bd-optcard bd-optcard--primary" type="button" data-action="fork" data-path="hiring">
          <span class="bd-optcard__title">I'm hiring engineers</span>
          <span class="bd-optcard__desc">Book a demo with a product expert.</span>
        </button>
        <button class="bd-optcard" type="button" data-action="fork" data-path="practice">
          <span class="bd-optcard__title">I want to practice and prep for interviews</span>
          <span class="bd-optcard__desc">Join the HackerRank community.</span>
        </button>
      </div>

      <form class="bd-company ${state.forkHiring ? "" : "bd-hidden"}" data-action="company-submit" novalidate>
        <label class="bd-label" for="bd-company">What company are you with?</label>
        <input class="bd-input" type="text" id="bd-company" name="company" placeholder="Company name" />
        <button class="bd-btn bd-btn--primary bd-btn--block" type="submit">Continue</button>
      </form>
    </div>
  </main>`;
}

/* ---- Existing-customer fork (e.g. tcs.com) ----
   The company already has a HackerRank for Work account, but many of their
   people arrive wanting to practice. Offer practice up front, and let anyone
   after more hiring solutions message their account team. */
function renderExistingFork() {
  if (state.tcsSent) {
    return `
    <main class="bd-screen bd-fork" aria-labelledby="bd-xf-done">
      <div class="bd-card bd-fork__card">
        <span class="bd-check" aria-hidden="true">✓</span>
        <h1 class="bd-h1" id="bd-xf-done">Thanks — we'll be in touch</h1>
        <p class="bd-sub">Your HackerRank account team will reach out${state.email ? ` to ${esc(state.email)}` : ""} shortly.</p>
        <button class="bd-link bd-back" type="button" data-action="restart">Back to start</button>
      </div>
    </main>`;
  }
  const org = companyHint(state.email);
  // In-card variant: the two choices sit inside the right stage card, where the
  // calendar would appear — reached via ?fork=incard / <body data-fork="incard">.
  if (forkVariant === "incard") {
    // Hiring solutions expands in place into a short message box ("reach out to
    // us"); Prepare & practice stays a plain redirect to the community.
    const hiring = state.tcsHiringOpen
      ? `
          <div class="bd-optcard bd-optcard--primary bd-optcard--open">
            <span class="bd-optcard__title">Hiring solutions</span>
            <span class="bd-optcard__desc">Add seats or products, or reach your account team.</span>
            <form class="bd-forkcard__form" data-action="tcs-submit" novalidate>
              <textarea class="bd-input bd-textarea" id="bd-tcs-msg" rows="3"
                placeholder="What would you like to explore?">${esc(state.tcsMsg)}</textarea>
              ${state.tcsError ? `<p class="bd-error" role="alert">${esc(state.tcsError)}</p>` : ""}
              <button type="submit" class="bd-btn bd-btn--primary">Reach out to us</button>
            </form>
          </div>`
      : `
          <button class="bd-optcard bd-optcard--primary" type="button" data-action="tcs-hiring">
            <span class="bd-optcard__title">Hiring solutions</span>
            <span class="bd-optcard__desc">Add seats or products, or reach your account team.</span>
          </button>`;
    const inner = `
      <div class="bd-forkcard">
        <div class="bd-forkcard__head">
          <h2 class="bd-h2">Your organization${org ? ` (${esc(org)})` : ""} already has an account</h2>
          <p class="bd-sub">What are you here for?</p>
        </div>
        <div class="bd-forkcard__opts">
          ${hiring}
          <button class="bd-optcard" type="button" data-action="fork" data-path="practice">
            <span class="bd-optcard__title">Prepare &amp; practice</span>
            <span class="bd-optcard__desc">Sharpen your skills with the HackerRank community.</span>
          </button>
        </div>
      </div>`;
    return stageLayout(`<div class="bd-v1card bd-v1card--fork">${inner}</div>`);
  }
  return `
  <main class="bd-screen bd-xfork" aria-labelledby="bd-xf-title">
    <header class="bd-xfork__head">
      <h1 class="bd-h1" id="bd-xf-title" style="--i:0">Your organization${org ? ` (${esc(org)})` : ""} already has an account with us</h1>
      <p class="bd-sub" style="--i:1">What are you here for?</p>
    </header>
    <div class="bd-aud">
      <div class="hr1-aud__row">

        <!-- Hiring (companies): open by default -->
        <div class="hr1-aud__card hr1-aud__card--co is-on" data-hr1-aud style="--i:2">
          <div class="hr1-aud__fx hr1-aud__on hr1-aud__e1" aria-hidden="true"><span><img src="assets/aud/aud-ellipse-744.svg" alt="" /></span></div>
          <div class="hr1-aud__fx hr1-aud__on hr1-aud__e2" aria-hidden="true"><img src="assets/aud/aud-ellipse-745.svg" alt="" /></div>
          <img class="hr1-aud__fx hr1-aud__on hr1-aud__grid hr1-aud__grid--1" src="assets/aud/aud-grid1.svg" alt="" aria-hidden="true" />
          <img class="hr1-aud__fx hr1-aud__on hr1-aud__grid hr1-aud__grid--2" src="assets/aud/aud-grid2.svg" alt="" aria-hidden="true" />
          <img class="hr1-aud__fx hr1-aud__off hr1-aud__grid hr1-aud__grid--idle" src="assets/aud/aud-grid-idle.svg" alt="" aria-hidden="true" />
          <span class="hr1-aud__badge hr1-aud__badge--co">
            <img class="hr1-aud__on" src="assets/aud/aud-chat.webp" alt="" />
            <img class="hr1-aud__off" src="assets/aud/aud-chat-idle.webp" alt="" />
          </span>
          <div class="hr1-aud__foot">
            <h3 class="hr1-aud__title">Hiring solutions for ${esc(companyHint(state.email) || "your team")}</h3>
            <form class="hr1-aud__reveal" data-action="tcs-submit" novalidate>
              <p class="hr1-aud__sub">Add seats, new products, or talk to your account team.</p>
              <textarea class="bd-input bd-textarea" id="bd-tcs-msg" rows="3"
                placeholder="What would you like to explore?">${esc(state.tcsMsg)}</textarea>
              ${state.tcsError ? `<p class="bd-error" role="alert">${esc(state.tcsError)}</p>` : ""}
              <button type="submit" class="hr1-btn hr1-btn--dark hr1-btn--sm">
                Reach out to us
                <img src="assets/aud/icon-arrow-right.svg" alt="" width="16" height="16" />
              </button>
            </form>
          </div>
        </div>

        <!-- Practice (builders) -->
        <div class="hr1-aud__card hr1-aud__card--dev" data-hr1-aud style="--i:3">
          <img class="hr1-aud__fx hr1-aud__on hr1-aud__g16" src="assets/aud/aud-grad16.svg" alt="" aria-hidden="true" />
          <span class="hr1-aud__fx hr1-aud__on hr1-aud__dblob" aria-hidden="true"></span>
          <img class="hr1-aud__fx hr1-aud__off hr1-aud__code" src="assets/aud/aud-code.webp" alt="" aria-hidden="true" />
          <img class="hr1-aud__fx hr1-aud__on hr1-aud__code" src="assets/aud/aud-code-on.webp" alt="" aria-hidden="true" />
          <span class="hr1-aud__badge hr1-aud__badge--dev">
            <img class="hr1-aud__off" src="assets/aud/aud-headphones.webp" alt="" />
            <img class="hr1-aud__on" src="assets/aud/aud-phones-on.webp" alt="" />
          </span>
          <div class="hr1-aud__foot">
            <h3 class="hr1-aud__title">Prepare &amp; practice</h3>
            <div class="hr1-aud__reveal">
              <p class="hr1-aud__sub">Sharpen your skills and prep for interviews with millions of developers.</p>
              <button type="button" class="hr1-btn hr1-btn--light hr1-btn--sm" data-action="fork" data-path="practice">Join the community</button>
            </div>
          </div>
        </div>

      </div>
    </div>
  </main>`;
}

/* ---- Community signup (practice path) ---- */
function renderCommunity() {
  return `
  <main class="bd-screen bd-community" aria-labelledby="bd-comm-title">
    <div class="bd-card bd-community__card">
      <h1 class="bd-h1" id="bd-comm-title">Join the HackerRank community</h1>
      <p class="bd-sub">Practice, compete, and prep for interviews with millions of developers.</p>
      <form data-action="community-submit" novalidate>
        <label class="bd-label" for="bd-comm-email">Email</label>
        <input class="bd-input" type="email" id="bd-comm-email" value="${esc(state.email)}" readonly />
        <button class="bd-btn bd-btn--primary bd-btn--block" type="submit">Create your account</button>
      </form>
      <button class="bd-link bd-back" type="button" data-action="restart">Back to start</button>
    </div>
  </main>`;
}

/* ---- Contact us ---- */
/* Contact-us page. A clear "Back" returns to wherever the user came from
   (identify or the calendar), so they never lose their place in booking. */
function renderContact() {
  const backLabel = state.returnScreen === "book" ? "Back to your booking" : "Back to demo";
  const back = `
    <button class="bd-contact__back bd-link" type="button" data-action="contact-back">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      ${backLabel}
    </button>`;
  if (state.contactSent) {
    return `
    <main class="bd-screen bd-contact" aria-labelledby="bd-contact-done">
      <div class="bd-card bd-contact__card">
        ${back}
        <span class="bd-check" aria-hidden="true">✓</span>
        <h2 class="bd-h2" id="bd-contact-done">Thanks — we'll be in touch</h2>
        <p class="bd-sub">We've got your question and will reply${state.email ? ` to ${esc(state.email)}` : ""} shortly.</p>
      </div>
    </main>`;
  }
  return `
  <main class="bd-screen bd-contact" aria-labelledby="bd-contact-title">
    <div class="bd-card bd-contact__card">
      ${back}
      <h2 class="bd-h2" id="bd-contact-title">Have a question?</h2>
      <p class="bd-sub">Tell us what you need and we'll get back to you.</p>
      <form data-action="contact-submit" novalidate>
        <label class="bd-label" for="bd-contact-email">Work email</label>
        <input class="bd-input" type="email" id="bd-contact-email" autocomplete="email"
               placeholder="name@company.com" value="${esc(state.email)}" />

        <div class="bd-formrow">
          <label class="bd-label" for="bd-contact-msg">Your question</label>
          <textarea class="bd-input bd-textarea" id="bd-contact-msg" rows="3"
                    placeholder="What would you like to know?">${esc(state.contactMsg)}</textarea>
        </div>

        ${state.contactError ? `<p class="bd-error" role="alert">${esc(state.contactError)}</p>` : ""}
        <button class="bd-btn bd-btn--primary bd-btn--block" type="submit">Send</button>
      </form>
    </div>
  </main>`;
}

/* ---- Screen 3a: Book ---- */
function renderBook() {
  const p = state.profile;
  const banner = bannerFor(p);
  const bannerHTML = banner ? `<div class="bd-banner" role="status">${esc(banner)}</div>` : "";
  const country = countryByCode(state.countryValue || (p && p.countryCode));
  const tzFlag = country ? `<span class="bd-cal__tzflag" aria-hidden="true">${country.flag}</span>` : "";
  // Prefilled details summary (email, company, size, location) with an Edit
  // control, shown above the calendar so the user can confirm/adjust what we
  // looked up from their email.
  const locTxt = (country && country.name) || (p && p.location) || "";
  const prefillBits = [
    state.email,
    state.companyValue || (p && p.company),
    locTxt,
  ].filter(Boolean);
  // Prefilled details live on their own translucent card, above the calendar card.
  const prefillCard = `
      <div class="bd-prefillcard">
        <p class="bd-prefill__text">${prefillBits.map(esc).join(" &middot; ")}</p>
        <button type="button" class="bd-link bd-prefill__edit" data-action="edit-details">Edit</button>
      </div>`;
  const calPanel = `
      <section class="bd-panel bd-cal" aria-labelledby="bd-cal-h">
        <div class="bd-rep">
          <button class="bd-cal__back" type="button" data-action="back" aria-label="Back">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <span class="bd-avatar bd-avatar--rep bd-avatar--photo" aria-hidden="true"><img src="${state.rep.photo || "assets/avatar-placeholder.svg"}" alt="" /></span>
          <div>
            <div class="bd-rep__name" id="bd-cal-h">${esc(state.rep.name)}</div>
            <div class="bd-rep__meta">${esc(repTitle())} · ${state.rep.minutes} min</div>
          </div>
          <div class="bd-cal__tz">${tzFlag}Times shown in ${esc(p.timezone)}</div>
        </div>
        ${renderDays()}
        <div id="bd-times">${renderTimes()}</div>
        <div id="bd-confirm">${renderConfirmBtn()}</div>
        <p class="bd-consent">By scheduling a demo you confirm that you have read and agree to HackerRank's <a class="bd-link" href="#" data-action="noop">Privacy Policy</a>.</p>
        <p class="bd-cal__foot">
          <button class="bd-link" type="button" data-action="request-time">None of these work? Request a time</button>
        </p>
        <form class="bd-request ${state.requestingTime ? "" : "bd-hidden"}" data-action="request-submit" novalidate>
          <label class="bd-label" for="bd-req">Preferred time</label>
          <input class="bd-input" type="text" id="bd-req" placeholder="e.g. Next Tuesday afternoon" />
          <button class="bd-btn bd-btn--outline" type="submit">Send request</button>
        </form>
      </section>`;

  // v3 — the slot selection shows independently (no testimonial): a centered
  // calendar view, same as v2's booking screen.
  if (state.layout === "v3") {
    return v2Layout(`${bannerHTML}${calPanel}`);
  }
  // v2 — same hero header as the form, calendar opens as a card below (seamless).
  if (state.layout === "v2") {
    return v2Layout(`${bannerHTML}${calPanel}`);
  }
  // v1 — split (static headline left, calendar right) with a book title.
  // v1 — prefilled-details card on top, then the calendar card.
  return stageLayout(`${prefillCard}<div class="bd-v1card">${bannerHTML}${calPanel}</div>`);
}

/* Rich custom dropdown: product logo + name + description, in the trigger and
   in each option. */
function renderProductDropdown() {
  const items = [
    ["chakra", "chakra.svg", "Chakra"],
    ["interview", "interview.svg", "Interview"],
    ["all", "allproducts.svg", "All products"],
  ];
  const row = (id, icon, label) => `
      <span class="bd-cdrop__icon"><img src="assets/products/${icon}" alt="" aria-hidden="true" /></span>
      <span class="bd-cdrop__text">
        <span class="bd-cdrop__name">${esc(label)}</span>
        <span class="bd-cdrop__desc">${esc(PRODUCT_DESC[id])}</span>
      </span>`;
  const cur = items.find(([id]) => id === state.product) || items[2];
  const options = items.map(([id, icon, label]) => `
    <button type="button" class="bd-cdrop__opt ${state.product === id ? "is-on" : ""}" role="option"
      aria-selected="${state.product === id}" data-action="product" data-product="${id}">${row(id, icon, label)}
    </button>`).join("");
  return `<div class="bd-cdrop ${state.dropdownOpen ? "is-open" : ""}">
    <span class="bd-label" id="bd-product-label">What should we show you?</span>
    <button type="button" class="bd-cdrop__trigger" data-action="dropdown-toggle"
      aria-haspopup="listbox" aria-expanded="${state.dropdownOpen}" aria-labelledby="bd-product-label">
      ${row(cur[0], cur[1], cur[2])}
      <svg class="bd-cdrop__chev" width="14" height="9" viewBox="0 0 14 9" aria-hidden="true"><path d="M1 1.5 7 7.5 13 1.5" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <div class="bd-cdrop__panel" role="listbox" aria-labelledby="bd-product-label" ${state.dropdownOpen ? "" : "hidden"}>${options}</div>
  </div>`;
}

function renderDays() {
  const days = state.slots.days;
  return `<fieldset class="bd-days"><legend class="sr-only">Choose a day</legend>
    ${days.map((d) => `
      <label class="bd-day ${state.selectedDayId === d.id ? "is-on" : ""}">
        <input type="radio" name="bd-day" value="${d.id}" ${state.selectedDayId === d.id ? "checked" : ""} />
        <span class="bd-day__dow">${d.dow}</span>
        <span class="bd-day__dom">${d.dom}</span>
        <span class="bd-day__mon">${d.mon}</span>
      </label>`).join("")}
  </fieldset>`;
}

function renderTimes() {
  const day = state.slots.days.find((d) => d.id === state.selectedDayId) || state.slots.days[0];
  // Reserve height for the busiest day so switching days never shifts the
  // Confirm button (tile ~48px + 10px row gap, 3 columns).
  const maxSlots = Math.max(...state.slots.days.map((d) => d.slots.length));
  const rows = Math.ceil(maxSlots / 3);
  const minH = rows * 48 + (rows - 1) * 10;
  return `<fieldset class="bd-times" style="min-height:${minH}px"><legend class="sr-only">Choose a time</legend>
    ${day.slots.map((t) => `
      <label class="bd-time ${state.selectedTime === t ? "is-on" : ""}">
        <input type="radio" name="bd-time" value="${esc(t)}" ${state.selectedTime === t ? "checked" : ""} />
        <span>${esc(t)}</span>
      </label>`).join("")}
  </fieldset>`;
}

function renderConfirmBtn() {
  const day = state.slots.days.find((d) => d.id === state.selectedDayId);
  const ready = !!state.selectedTime;
  const label = ready ? `Schedule a demo · ${day.label} ${state.selectedTime}` : "Select a time";
  // Once a slot is picked, offer an optional note before scheduling.
  const note = ready
    ? `<div class="bd-formrow bd-note">
         <label class="bd-label" for="bd-note">Anything you'd like us to cover? <span class="bd-label__opt">(optional)</span></label>
         <textarea class="bd-input bd-textarea" id="bd-note" rows="3" data-action="note"
           placeholder="Share context, goals, or questions for the call…">${esc(state.bookingNote)}</textarea>
       </div>`
    : "";
  return `${note}<button class="bd-btn bd-btn--primary bd-btn--block" type="button"
    data-action="confirm" ${ready ? "" : "disabled"}>${esc(label)}</button>`;
}

/* ---- Screen 4: Confirmation ---- */
function renderConfirm() {
  const b = state.booking;
  const title = BOOK_TITLE[b.product] || "HackerRank";
  const rep = b.repName || "Your specialist";
  const emailBit = b.email ? ` at <strong>${esc(b.email)}</strong>` : "";

  // "Request a time" → a request was sent, not a confirmed slot.
  if (b.requested) {
    return `
    <main class="bd-screen bd-confirm" aria-labelledby="bd-conf-title">
      <div class="bd-card bd-confirm__card">
        <span class="bd-check" aria-hidden="true">✓</span>
        <h1 class="bd-h1" id="bd-conf-title">Request received</h1>
        <p class="bd-confirm__when">We'll find a time close to "${esc(b.preferred || b.time)}" and confirm by email.</p>
        <ul class="bd-next">
          <li>Watch your inbox${emailBit} — ${esc(rep)} will reply with a proposed time to confirm.</li>
          <li>Once you confirm, you'll get a calendar invite.</li>
          <li>Bring your hiring goals or a role you're filling.</li>
        </ul>
      </div>
    </main>`;
  }

  return `
  <main class="bd-screen bd-confirm" aria-labelledby="bd-conf-title">
    <div class="bd-card bd-confirm__card">
      <span class="bd-check" aria-hidden="true">✓</span>
      <h1 class="bd-h1" id="bd-conf-title">Your ${esc(title)} demo is booked</h1>
      <p class="bd-confirm__when">${esc(b.dayLabel)} · ${esc(b.time)} ${esc(b.timezone)} with ${esc(rep)}</p>

      <div class="bd-confirm__cal">
        <button class="bd-btn bd-btn--outline" type="button" data-action="noop">${googleLogo}Add to Google Calendar</button>
        <button class="bd-btn bd-btn--outline" type="button" data-action="noop">${outlookLogo}Add to Outlook</button>
      </div>

      <div class="bd-next-wrap">
        <p class="bd-next__lead">What happens next</p>
        <ul class="bd-next">
          <li>Check your inbox${emailBit} for the calendar invite.</li>
          <li>${esc(rep)} will send a short prep note before the call.</li>
          <li>Bring your hiring goals or a role you're filling.</li>
        </ul>
      </div>

      <p class="bd-help">Need to move it? Use the reschedule link in your invite.</p>
    </div>
  </main>`;
}

/* ============================================================================
   Prototype toolbar (state switcher)
   ============================================================================ */
function renderProtoBar() {
  let bar = document.getElementById("bd-proto");
  if (!showProto) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "bd-proto";
    document.body.appendChild(bar);
  }
  bar.classList.toggle("is-open", state.protoMenuOpen);
  const current = state.protoState;
  const currentName = current ? esc(PROTO_STATES.find((s) => s.key === current).name) : "Live entry";
  bar.innerHTML = `
    <button class="bd-proto__toggle" data-action="proto-menu-toggle"
      aria-haspopup="true" aria-expanded="${state.protoMenuOpen}" aria-label="Prototype controls">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M2.5 5h13M2.5 9h13M2.5 13h13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      </svg>
    </button>
    <div class="bd-proto__panel" role="menu" ${state.protoMenuOpen ? "" : "hidden"}>
      <div class="bd-proto__panelhead">
        <span class="bd-proto__label">Prototype</span>
        <span class="bd-proto__name">${currentName}</span>
      </div>
      <div class="bd-proto__row">
        <button class="bd-proto__nav" data-action="proto-prev" aria-label="Previous state">‹</button>
        <div class="bd-proto__seg" role="tablist" aria-label="Prototype states">
          ${PROTO_STATES.map((s) => `
            <button class="bd-proto__state ${current === s.key ? "is-on" : ""}"
              data-action="proto-state" data-key="${s.key}" title="${esc(s.name)}">${s.key}</button>`).join("")}
        </div>
        <button class="bd-proto__nav" data-action="proto-next" aria-label="Next state">›</button>
      </div>
      <button class="bd-btn bd-btn--ghost bd-proto__restart" data-action="restart">Restart from identify</button>
    </div>`;
}

/* ============================================================================
   Flow
   ============================================================================ */
function setScreen(screen) {
  state.screen = screen;
  render();
}

/* Loading → full-screen fork: a shared transition. The "Book a demo" context
   column slides off to the left while the audience cards come in, via the View
   Transitions API. The `bd-forktransition` body class scopes the transition
   names to just this swap so no other screen change is affected. Falls back to a
   plain render when unsupported or when the user prefers reduced motion. */
function transitionToExistingFork() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (forkVariant === "fullscreen" && document.startViewTransition && !reduce) {
    document.body.classList.add("bd-forktransition");
    const vt = document.startViewTransition(() => setScreen("existingFork"));
    vt.finished.finally(() => document.body.classList.remove("bd-forktransition"));
  } else {
    setScreen("existingFork");
  }
}

/* Fast "backend" lookup fired when a valid email is entered: enrich, prefill
   size + location, then reveal those fields. */
function startValidation(email) {
  state.email = email;
  state.validatedEmail = email; // claim it now so repeated blurs don't refire
  state.validating = true;
  state.validated = false;
  render();
  enrich(email).then((profile) => {
    if (state.validatedEmail !== email || state.screen !== "identify") return; // stale / navigated
    state.profile = profile;
    state.companyValue = profile.company || "";
    state.sizeValue = profile.size || "";
    state.countryValue = profile.countryCode || "";
    state.sizeError = "";
    state.countryError = "";
    state.validating = false;
    state.validated = true;
    render();
  });
}

/* Re-run enrichment while the details are already revealed (edit mode), updating
   company + location in place without the lookup spinner. */
function reenrichFields(email) {
  state.email = email;
  state.validatedEmail = email;
  enrich(email).then((profile) => {
    if (state.validatedEmail !== email || state.screen !== "identify") return;
    state.profile = profile;
    state.companyValue = profile.company || "";
    state.sizeValue = profile.size || "";
    state.countryValue = profile.countryCode || "";
    render();
  });
}

async function goFromEmail(email, { viaProto = false } = {}) {
  state.email = email;
  const hint = companyHint(email);
  state.loadingText = hint ? `Finding the right person for ${hint}…` : "Getting things ready…";
  setScreen("loading");
  // Reuse the profile from the identify-screen validation when it's the same
  // email (no second lookup); otherwise enrich now.
  let profile;
  // Fake a ~2s "finding the right person" load before the calendar.
  if (!viaProto && state.validated && state.validatedEmail === email && state.profile) {
    profile = state.profile;
    await delay(2000);
  } else {
    [profile] = await Promise.all([enrich(email), delay(2000)]);
  }
  proceed(applyFormData(profile));
}

/* Small teams (self-serve-ish) route to the growth specialist; larger orgs to a
   product/solutions expert. Derived from the size picked on the identify form. */
function tierFromSize(size) {
  return size === "1–50" || size === "51–200" ? "smallteam" : "enterprise";
}

/* Overlay the identify form's size + location onto the enriched profile, so the
   values the user just entered win over anything enrichment guessed. */
function applyFormData(profile) {
  const p = { ...profile };
  if (state.companyValue) { p.company = state.companyValue; p.companyFound = true; }
  if (state.sizeValue) {
    p.size = state.sizeValue;
    p.sizeMissing = false;
    if (!p.isCustomer) p.tier = tierFromSize(state.sizeValue);
  }
  const c = countryByCode(state.countryValue);
  if (c) { p.location = c.name; p.timezone = c.tz; p.region = c.region; }
  return p;
}

/* Decide where to go once we have a profile: fork (no company) →
   location step (company but no location — the hard gate) → book. */
function proceed(profile) {
  state.profile = profile;
  if (profile.isPersonal && !profile.companyFound) {
    state.forkHiring = false;
    setScreen("fork");
  } else if (!profile.location) {
    state.countryValue = "";
    state.countryError = "";
    setScreen("location");
  } else {
    enterBook(profile);
  }
}

async function enterBook(profile) {
  state.profile = profile;
  state.editing = false;
  state.sizeValue = profile.size || "";
  state.sizeError = "";
  state.requestingTime = false;
  state.rep = route(profile, state.product);
  state.slots = await getSlots(state.rep.id);
  state.selectedDayId = state.slots.days[0].id; // preselect first day (→ 3-click booking)
  state.selectedTime = null;
  setScreen("book");
}

async function reRoute() {
  state.rep = route(state.profile, state.product);
  state.slots = await getSlots(state.rep.id);
  state.selectedDayId = state.slots.days[0].id;
  state.selectedTime = null;
  setScreen("book");
}

function doConfirm() {
  const day = state.slots.days.find((d) => d.id === state.selectedDayId);
  const slot = {
    dayLabel: day.label, time: state.selectedTime,
    timezone: state.profile.timezone, repName: state.rep.name, product: state.product,
    note: state.bookingNote.trim(),
  };
  book(slot).then((res) => {
    state.booking = { ...res.confirmation, email: state.email, requested: false };
    setScreen("confirm");
  });
}

/* Load a prototype state, mirroring the real flow for that email. */
function loadProtoState(key) {
  const s = PROTO_STATES.find((x) => x.key === key);
  if (!s) return;
  state.protoState = key;
  state.product = urlProduct || "chakra";
  state.productPreselected = !!urlProduct;
  // Clear form/validation state; enrichment supplies size/location downstream.
  state.sizeValue = "";
  state.countryValue = "";
  state.sizeError = "";
  state.countryError = "";
  state.emailError = "";
  state.countryOpen = false;
  state.countryQuery = "";
  state.countryActive = 0;
  state.validating = false;
  state.validated = false;
  state.validatedEmail = "";
  state.emailPersonal = false;
  state.tcsHiringOpen = false;
  // Personal emails are blocked on identify (business email required), so land
  // there with the prompt shown rather than jumping into the booking flow.
  if (personalEmail(s.email)) {
    state.email = s.email;
    state.emailPersonal = true;
    setScreen("identify");
    return;
  }
  state.email = "";
  goFromEmail(s.email, { viaProto: true });
}

function restart() {
  state.protoState = null;
  state.pendingFork = false;
  state.tcsSent = false; state.tcsMsg = ""; state.tcsError = "";
  state.profile = null;
  state.email = "";
  state.emailError = "";
  state.sizeValue = "";
  state.sizeError = "";
  state.countryValue = "";
  state.countryError = "";
  state.countryOpen = false;
  state.countryQuery = "";
  state.countryActive = 0;
  state.validating = false;
  state.validated = false;
  state.validatedEmail = "";
  state.emailPersonal = false;
  state.contactSent = false;
  state.contactError = "";
  state.contactName = "";
  state.contactMsg = "";
  state.product = urlProduct || "chakra";
  state.productPreselected = !!urlProduct;
  setScreen("identify");
}

/* ============================================================================
   Events (delegated)
   ============================================================================ */
app.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-action]");
  if (!form) return;
  e.preventDefault();
  const action = form.dataset.action;
  if (action === "email-submit") {
    // Once validated the input is replaced by compact text, so fall back to state.
    const input = document.getElementById("bd-email");
    const val = input ? input.value.trim() : state.email.trim();
    state.email = val;
    if (!emailValid(val)) {
      state.emailError = "Enter a valid business email to continue.";
      render();
      document.getElementById("bd-email").focus();
      return;
    }
    state.emailError = "";
    // Personal/consumer email → ask for a business email (+ offer community).
    if (personalEmail(val)) {
      state.emailPersonal = true;
      state.validating = false;
      state.validated = false;
      state.validatedEmail = "";
      render();
      document.getElementById("bd-email").focus();
      return;
    }
    state.emailPersonal = false;
    // Existing HRW customer (e.g. tcs.com) → practice-vs-hiring fork, not booking.
    if (existingCustomerFork(val)) {
      state.email = val;
      state.tcsSent = false; state.tcsMsg = ""; state.tcsError = ""; state.tcsHiringOpen = false;
      state.protoState = null;
      // Same in-card loader as every other email (~2s), then the full-screen fork.
      const hint = companyHint(val);
      state.loadingText = hint ? `Finding the right person for ${hint}…` : "Getting things ready…";
      state.pendingFork = true;
      setScreen("loading");
      delay(2000).then(() => {
        if (state.screen === "loading" && state.pendingFork) {
          state.pendingFork = false;
          transitionToExistingFork();
        }
      });
      return;
    }
    // Default flow: go straight to the calendar; details are enriched and shown
    // (editable) on the booking screen. Internal HackerRank emails keep the
    // step-by-step reveal → confirm → pick-a-slot flow.
    if (!internalEmail(val) && !state.validated) {
      state.protoState = null;
      goFromEmail(val);
      return;
    }
    // Internal / edit flow: look up first (reveals size + location) and confirm.
    if (!state.validated || state.validatedEmail !== val) {
      startValidation(val);
      return;
    }
    state.countryError = state.countryValue ? "" : "Select your company location.";
    if (state.countryError) {
      render();
      const el = document.getElementById("bd-country-trigger");
      if (el) el.focus();
      return;
    }
    state.protoState = null;
    goFromEmail(val);
  } else if (action === "location-submit") {
    const code = document.getElementById("bd-country").value;
    const country = countryByCode(code);
    if (!country) {
      state.countryError = "Select your company location to continue.";
      render();
      document.getElementById("bd-country").focus();
      return;
    }
    state.countryError = "";
    const profile = {
      ...state.profile,
      location: country.name, timezone: country.tz, region: country.region,
    };
    state.loadingText = `Finding the right person for ${profile.company || "you"}…`;
    setScreen("loading");
    enterBook(profile);
  } else if (action === "company-submit") {
    const name = document.getElementById("bd-company").value.trim();
    enrichCompany(name).then((c) => proceed(applyFormData({ ...state.profile, ...c })));
    state.loadingText = name ? `Finding the right person for ${name}…` : "Getting things ready…";
    setScreen("loading");
  } else if (action === "contact-submit") {
    // Persist fields first so an error re-render doesn't wipe them.
    state.email = document.getElementById("bd-contact-email").value.trim();
    state.contactMsg = document.getElementById("bd-contact-msg").value.trim();
    if (!emailValid(state.email)) { state.contactError = "Enter a valid email so we can reply."; render(); return; }
    if (!state.contactMsg) { state.contactError = "Add your question before sending."; render(); return; }
    state.contactError = "";
    state.contactSent = true;
    render();
  } else if (action === "tcs-submit") {
    // Existing-customer hiring-solutions message → confirmation.
    state.tcsMsg = document.getElementById("bd-tcs-msg").value.trim();
    if (!state.tcsMsg) { state.tcsError = "Add a short note so we can route you to the right team."; render(); return; }
    state.tcsError = "";
    state.tcsSent = true;
    render();
  } else if (action === "community-submit") {
    // mock: pretend the community account is created
    alert("Community account created (mock).");
  } else if (action === "request-submit") {
    const t = document.getElementById("bd-req").value.trim();
    if (!t) return;
    state.booking = {
      dayLabel: "Requested", time: t, timezone: state.profile.timezone,
      repName: state.rep.name, product: state.product,
      email: state.email, requested: true, preferred: t,
    };
    setScreen("confirm");
  }
});

app.addEventListener("input", (e) => {
  if (e.target.id === "bd-email") {
    state.email = e.target.value; // keep so a re-render (e.g. product change) doesn't clear it
    if (state.emailError || state.emailPersonal) {
      // Clear the error / business-email prompt as they edit (re-checked on blur).
      state.emailError = "";
      state.emailPersonal = false;
      const err = document.getElementById("bd-email-err");
      if (err) err.remove();
      const alt = app.querySelector(".bd-personal__alt");
      if (alt) alt.remove();
      e.target.classList.remove("bd-input--error");
      e.target.setAttribute("aria-invalid", "false");
    }
  } else if (e.target.id === "bd-country-search") {
    // Filter the list in place so the search input keeps focus + caret.
    state.countryQuery = e.target.value;
    state.countryActive = 0;
    updateCountryList();
  } else if (e.target.id === "bd-company-name") {
    state.companyValue = e.target.value; // keep so a re-render doesn't clear it
  } else if (e.target.id === "bd-tcs-msg") {
    state.tcsMsg = e.target.value;
  } else if (e.target.id === "bd-note") {
    state.bookingNote = e.target.value; // keep so day/time re-render doesn't clear it
  }
});

/* Fire the validation lookup when the email field loses focus with a valid
   value (and auto-hide the revealed fields if the email was cleared/changed). */
app.addEventListener("focusout", (e) => {
  if (e.target.id !== "bd-email") return;
  const val = e.target.value.trim();
  state.email = val; // persist so any re-render keeps what they typed
  if (emailValid(val) && personalEmail(val)) {
    // Personal email → show the business-email prompt + community option.
    if (!state.emailPersonal) {
      state.emailPersonal = true;
      state.validating = false;
      state.validated = false;
      state.validatedEmail = "";
      render();
    }
  } else if (emailValid(val)) {
    if (state.emailPersonal) { state.emailPersonal = false; render(); }
    if (state.validated) {
      // Editing the email with the details already shown → refresh them in place.
      if (state.validatedEmail !== val) reenrichFields(val);
    } else if (internalEmail(val) && !state.validating && state.validatedEmail !== val) {
      // Internal emails reveal the details inline; the default flow reveals them
      // on the calendar instead.
      startValidation(val);
    }
  } else if (state.validated || state.validating || state.emailPersonal) {
    state.validating = false;
    state.validated = false;
    state.validatedEmail = "";
    state.emailPersonal = false;
    render();
  }
});

app.addEventListener("change", (e) => {
  const t = e.target;
  if (t.name === "bd-day") {
    state.selectedDayId = t.value;
    state.selectedTime = null;
    document.getElementById("bd-times").innerHTML = renderTimes();
    document.getElementById("bd-confirm").innerHTML = renderConfirmBtn();
    // reflect selected day styling
    document.querySelectorAll(".bd-day").forEach((el) =>
      el.classList.toggle("is-on", el.querySelector("input").checked));
  } else if (t.name === "bd-time") {
    state.selectedTime = t.value;
    document.getElementById("bd-confirm").innerHTML = renderConfirmBtn();
    document.querySelectorAll(".bd-time").forEach((el) =>
      el.classList.toggle("is-on", el.querySelector("input").checked));
  } else if (t.dataset.action === "product-select") {
    state.product = t.value;
    state.productPreselected = false;
    if (state.screen === "book") reRoute();
    else render();
  } else if (t.dataset.action === "size-pick") {
    state.sizeValue = t.value;
    state.sizeError = "";
    render();
  }
});

app.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === "dropdown-toggle") {
    state.dropdownOpen = !state.dropdownOpen;
    render();
  } else if (action === "product") {
    state.product = btn.dataset.product;
    state.productPreselected = false;
    state.dropdownOpen = false;
    // On identify the product is just chosen; on the book screen it re-routes.
    if (state.screen === "book") reRoute();
    else render();
  } else if (action === "country-toggle") {
    state.countryOpen = !state.countryOpen;
    if (state.countryOpen) { state.countryQuery = ""; state.countryActive = 0; state.countryError = ""; }
    render();
  } else if (action === "country-pick") {
    state.countryValue = btn.dataset.code;
    state.countryOpen = false;
    state.countryError = "";
    render();
    const trigger = document.getElementById("bd-country-trigger");
    if (trigger) trigger.focus();
  } else if (action === "back") {
    // Return to identify with the entered details intact (no reset).
    setScreen("identify");
  } else if (action === "request-time") {
    state.requestingTime = !state.requestingTime;
    render();
    if (state.requestingTime) document.getElementById("bd-req").focus();
  } else if (action === "confirm") {
    doConfirm();
  } else if (action === "fork") {
    if (btn.dataset.path === "hiring") {
      state.forkHiring = true;
      render();
      document.getElementById("bd-company").focus();
    } else {
      setScreen("community");
    }
  } else if (action === "tcs-hiring") {
    // In-card fork: expand the Hiring option into its message box in place.
    state.tcsHiringOpen = true;
    render();
    const ta = document.getElementById("bd-tcs-msg");
    if (ta) ta.focus();
  } else if (action === "invite") {
    const val = document.getElementById("bd-invite").value.trim();
    const note = document.getElementById("bd-invite-note");
    if (emailValid(val)) note.textContent = `Invite sent to ${val}.`;
    else note.textContent = "Enter a valid email to invite a teammate.";
  } else if (action === "restart") {
    restart();
  } else if (action === "contact-back") {
    state.contactSent = false;
    state.contactError = "";
    setScreen(state.returnScreen || "identify");
  } else if (action === "edit-details") {
    // Return to the identify screen with the details editable (email, company
    // name, location), prefilled from what we looked up.
    state.companyValue = state.companyValue || (state.profile && state.profile.company) || "";
    state.countryValue = state.countryValue || (state.profile && state.profile.countryCode) || "";
    state.validated = true;
    state.validatedEmail = state.email;
    state.sizeError = "";
    state.countryError = "";
    setScreen("identify");
  } else if (action === "edit-email") {
    // Unlock the email field and hide the revealed fields until re-validated.
    state.validated = false;
    state.validatedEmail = "";
    state.emailPersonal = false;
    render();
    const el = document.getElementById("bd-email");
    if (el) { el.focus(); const n = el.value.length; el.setSelectionRange(n, n); }
  } else if (action === "community") {
    e.preventDefault();
    setScreen("community");
  } else if (action === "contact") {
    e.preventDefault();
    state.contactSent = false;
    state.contactError = "";
    setScreen("contact");
  } else if (action === "try" || action === "noop") {
    if (btn.getAttribute("href") === "#") e.preventDefault();
  }
});

/* Header V1/V2 layout toggle (outside #bd-app). Switches live + keeps the URL
   shareable via ?layout=. */
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".bd-ltoggle__btn");
  if (!btn || btn.dataset.layout === state.layout) return;
  state.layout = btn.dataset.layout;
  const url = new URL(location.href);
  if (state.layout === "v2") url.searchParams.set("layout", "v2");
  else url.searchParams.delete("layout");
  history.replaceState(null, "", url);
  render();
});

/* Header CTAs ("Contact us") and the footer community link live outside #bd-app. */
document.addEventListener("click", (e) => {
  const contact = e.target.closest(".bd-header [data-action='contact']");
  if (contact) {
    e.preventDefault();
    if (state.screen !== "contact") state.returnScreen = state.screen;
    state.contactSent = false;
    state.contactError = "";
    setScreen("contact");
    return;
  }
  const community = e.target.closest(".bd-header [data-action='community']");
  if (community) {
    e.preventDefault();
    setScreen("community");
    return;
  }
  // "Start a free trial" — placeholder for now (destination TBD).
  const trial = e.target.closest(".bd-header [data-action='trial']");
  if (trial) {
    e.preventDefault();
    return;
  }
  // "Pricing" — placeholder for now (destination TBD).
  const pricing = e.target.closest(".bd-header [data-action='pricing']");
  if (pricing) {
    e.preventDefault();
    return;
  }
});

/* Close the product dropdown on an outside click or Escape. */
document.addEventListener("click", (e) => {
  if (!state.dropdownOpen) return;
  if (e.target.closest(".bd-cdrop")) return; // click inside the dropdown
  state.dropdownOpen = false;
  render();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.dropdownOpen) {
    state.dropdownOpen = false;
    render();
  }
});

/* Close the country combobox on an outside click. */
document.addEventListener("click", (e) => {
  if (!state.countryOpen) return;
  if (e.target.closest("[data-combo]")) return; // inside the combo
  state.countryOpen = false;
  render();
});

/* Country combobox keyboard navigation (search input + trigger). */
app.addEventListener("keydown", (e) => {
  const t = e.target;
  // Open with ArrowDown/Enter when focused on the closed trigger.
  if (t.id === "bd-country-trigger" && !state.countryOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
    e.preventDefault();
    state.countryOpen = true;
    state.countryQuery = "";
    state.countryActive = 0;
    state.countryError = "";
    render();
    return;
  }
  if (t.id !== "bd-country-search" || !state.countryOpen) return;
  const list = filteredCountries();
  if (e.key === "ArrowDown") {
    e.preventDefault();
    state.countryActive = Math.min(state.countryActive + 1, list.length - 1);
    updateCountryList();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    state.countryActive = Math.max(state.countryActive - 1, 0);
    updateCountryList();
  } else if (e.key === "Enter") {
    e.preventDefault(); // don't submit the form
    const pick = list[state.countryActive];
    if (pick) {
      state.countryValue = pick.code;
      state.countryOpen = false;
      state.countryError = "";
      render();
      const trigger = document.getElementById("bd-country-trigger");
      if (trigger) trigger.focus();
    }
  } else if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    state.countryOpen = false;
    render();
    const trigger = document.getElementById("bd-country-trigger");
    if (trigger) trigger.focus();
  }
});

/* Prototype toolbar (delegated on document, since it's outside #bd-app) */
document.addEventListener("click", (e) => {
  const btn = e.target.closest("#bd-proto [data-action]");
  if (!btn) return;
  // A re-render here detaches this node, so keep the outside-click closer
  // (registered on document too) from mistaking it for an outside click.
  e.stopImmediatePropagation();
  const action = btn.dataset.action;
  if (action === "proto-menu-toggle") { state.protoMenuOpen = !state.protoMenuOpen; renderProtoBar(); }
  else if (action === "proto-state") loadProtoState(btn.dataset.key);
  else if (action === "restart") restart();
  else if (action === "proto-prev" || action === "proto-next") {
    const idx = PROTO_STATES.findIndex((s) => s.key === state.protoState);
    const next = action === "proto-next"
      ? (idx + 1) % PROTO_STATES.length
      : (idx - 1 + PROTO_STATES.length) % PROTO_STATES.length;
    loadProtoState(PROTO_STATES[Math.max(0, next)].key);
  }
});

/* Close the prototype menu on an outside click or Escape. */
document.addEventListener("click", (e) => {
  if (!state.protoMenuOpen) return;
  if (e.target.closest("#bd-proto")) return; // click inside the menu or its toggle
  state.protoMenuOpen = false;
  renderProtoBar();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.protoMenuOpen) {
    state.protoMenuOpen = false;
    renderProtoBar();
  }
});

/* Keyboard shortcuts for the prototype: [ prev, ] next */
document.addEventListener("keydown", (e) => {
  if (!showProto) return;
  if (e.target.matches("input, textarea, select")) return;
  if (e.key === "[" || e.key === "]") {
    const idx = PROTO_STATES.findIndex((s) => s.key === state.protoState);
    const start = idx === -1 ? (e.key === "]" ? -1 : 0) : idx;
    const next = e.key === "]"
      ? (start + 1) % PROTO_STATES.length
      : (start - 1 + PROTO_STATES.length) % PROTO_STATES.length;
    loadProtoState(PROTO_STATES[(next + PROTO_STATES.length) % PROTO_STATES.length].key);
  }
});

/* ---- focus management ---- */
/* "For Companies / For Builders" card interaction (ported): hover/focus opens a
   card; leaving settles on the first; cursor-following blob + pattern reveal. */
function initAudCards() {
  const cards = [...app.querySelectorAll("[data-hr1-aud]")];
  if (!cards.length) return;
  const open = (card) => cards.forEach((c) => c.classList.toggle("is-on", c === card));
  let intent = 0;
  const later = (card) => { clearTimeout(intent); intent = window.setTimeout(() => open(card), 80); };
  cards.forEach((card) => {
    card.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") later(card); });
    card.addEventListener("focusin", () => { clearTimeout(intent); open(card); });
  });
  cards[0].parentElement.addEventListener("pointerleave", () => later(cards[0]));
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    cards.forEach((card) => {
      const blobs = [...card.querySelectorAll(".hr1-aud__e1, .hr1-aud__e2, .hr1-aud__dblob")];
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        const x = e.clientX - r.left - card.clientLeft;
        const y = e.clientY - r.top - card.clientTop;
        const homes = blobs.map((b) => ({ x: b.offsetLeft + b.offsetWidth / 2, y: b.offsetTop + b.offsetHeight / 2 }));
        card.style.setProperty("--mx", `${x}px`);
        card.style.setProperty("--my", `${y}px`);
        card.classList.add("is-hover");
        blobs.forEach((b, i) => { b.style.translate = `${(x - homes[i].x) * 0.8}px ${(y - homes[i].y) * 0.8}px`; });
      });
      card.addEventListener("pointerleave", () => {
        card.classList.remove("is-hover");
        blobs.forEach((b) => { b.style.translate = "0 0"; });
      });
    });
  }
}

function afterMount() {
  if (state.layout === "v3") initVoiceVideo();
  if (state.screen === "existingFork") initAudCards();
  const h1 = app.querySelector(".bd-h1");
  if (h1 && state.screen !== "book") h1.setAttribute("tabindex", "-1");
  if (state.countryOpen) {
    const search = document.getElementById("bd-country-search");
    if (search && document.activeElement !== search) {
      search.focus();
      const n = search.value.length;
      search.setSelectionRange(n, n);
    }
  }
}

/* ---- boot ---- */
render();
