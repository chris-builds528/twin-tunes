"use strict";
const CHOICES = [
  ["L", "Love it", "Keep it on, even if others don't like it"],
  ["K", "Like it", "Happy to hear it, but will skip it if someone hates it"],
  ["F", "Fine if it's on", "Wouldn't pick it, but will listen"],
  ["O", "Only if you like it", "Don't like it, but will leave it on for someone who does"],
  ["S", "Skip it", "Skip it, even if others like it"],
  ["D", "Don't know it", "Not rated yet, can come back later"],
];
const NAME = Object.fromEntries(CHOICES.map(c => [c[0], c[1]]));
const MOOD = 1, COMPANY = 2;
const KEY = "family-music";

/* ---------- Saved on this phone ---------- */
let S = { me: null, send: {}, people: {}, pending: null, last: null };
try { S = Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* start fresh */ }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
  catch (e) { alert("This phone could not save your answer. Its storage may be full."); return false; }
}
// Ratings: r[id] = [choice, ticks, time, time last sent].  Suggestions: a[id] = [answer, time, sent].
// Wishes: w[id] = { text, t, s, gone }.  some[band] = going through the band song by song.
function box(person = S.me) {
  return S.people[person] || (S.people[person] = { r: {}, a: {}, w: {}, some: {} });
}
const now = old => Math.max(Date.now(), (old || 0) + 1);

function rate(id, choice, ticks, person = S.me) {
  const r = box(person).r, old = r[id];
  r[id] = [choice, ticks, now(old && old[2]), old ? old[3] : 0];
}

/* ---------- Songs ---------- */
let CONFIG, SONGS = [], BY_ID = {}, BANDS = [], BAND = {}, BEST = {}, SUGGEST = [];
const plain = s => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9 ]/g, "");
const sortKey = s => plain(s).replace(/^the /, "").trim();
const artistOf = s => s.artist || s.band;
const familyOf = p => CONFIG.people.find(x => x.id === p).family;
const nameOf = p => CONFIG.people.find(x => x.id === p).name;
const familyPeople = () => CONFIG.people.filter(p => p.family === familyOf(S.me));
const sendTo = () => CONFIG.families[familyOf(S.me)].sendTo;
const sendInfo = () => S.send[familyOf(S.me)] || (S.send[familyOf(S.me)] = { email: "", phone: "" });

async function getJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(path + " " + res.status);
  return res.json();
}
async function loadSongs() {
  const f = familyOf(S.me);
  const [lib, sug] = await Promise.all([getJSON("data/songs-" + f + ".json"), getJSON("data/suggestions-" + f + ".json")]);
  SONGS = lib.songs; BEST = lib.best || {}; BY_ID = {}; BAND = {};
  for (const s of SONGS) { BY_ID[s.id] = s; (BAND[s.band] || (BAND[s.band] = [])).push(s); }
  BANDS = Object.keys(BAND).sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
  SUGGEST = sug.items.filter(s => !BY_ID[s.id]);
}
const choiceOf = (id, p = S.me) => (box(p).r[id] || [])[0];
const isRated = id => { const c = choiceOf(id); return !!c && c !== "D"; };
const ratedCount = () => SONGS.filter(s => isRated(s.id)).length;
function bestOf(band, n) {
  const known = (BEST[band] || []).map(id => BY_ID[id]).filter(Boolean);
  return known.concat(BAND[band].filter(s => !known.includes(s))).slice(0, n);
}

/* ---------- Drawing screens ---------- */
const app = document.getElementById("app");
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "onclick" || k === "oninput" || k === "onsubmit") el[k] = v;
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
const btn = (label, onclick, cls = "", about) =>
  h("button", { type: "button", class: cls, onclick }, h("strong", {}, label), about && h("span", { class: "about" }, about));
const title = text => h("h1", { tabindex: "-1" }, text);
const homeBar = (label = "‹ Home") => h("div", { class: "top" }, h("button", { type: "button", onclick: () => go("home") }, label));
const listen = s => h("a", { class: "listen", target: "_blank", rel: "noopener",
  href: "https://www.youtube.com/results?search_query=" + encodeURIComponent(artistOf(s) + " " + s.title) }, "▶ Listen on YouTube");
const songLine = s => artistOf(s) + (s.year ? ", " + s.year : "");
const many = (n, word) => n + " " + word + (n === 1 ? "" : word.endsWith("sh") ? "es" : "s");

let toastTimer;
function toast(text) {
  const t = document.getElementById("toast");
  t.textContent = text; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

const SCREENS = {};
let here = { view: "home", p: {} };
function show(view, p) {
  here = { view, p };
  app.replaceChildren(...[SCREENS[view](p || {})].flat(Infinity).filter(Boolean));
  scrollTo(0, 0);
  const head = app.querySelector("h1");
  if (head) head.focus({ preventScroll: true });
}
function go(view, p = {}) { history.pushState({ view, p }, ""); show(view, p); }
function swap(view, p = {}) { history.replaceState({ view, p }, ""); show(view, p); }
addEventListener("popstate", e => {
  vote = null;
  const s = e.state || { view: "home", p: {} };
  show(s.view === "vote" ? "votePick" : s.view, s.p);
});

/* ---------- Who and home ---------- */
SCREENS.who = () => [
  title("Who's using this?"),
  CONFIG.people.map(p => btn(p.name, async () => {
    S.me = p.id; box(); save();
    await loadSongs(); go("home");
  }, S.me === p.id ? "on center" : "center")),
];

SCREENS.home = () => {
  const done = ratedCount(), n = unsent().length;
  const waiting = SUGGEST.filter(s => s.for.includes(S.me) && !(box().a[s.id] && box().a[s.id][0] !== "M")).length;
  const wishes = Object.values(box().w).filter(w => !w.gone).length;
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const isPhone = /iPhone|iPad|Android/.test(navigator.userAgent);
  return [
    h("div", { class: "top" },
      h("button", { type: "button", onclick: () => go("who") }, nameOf(S.me) + " (switch person)"),
      h("button", { type: "button", onclick: () => go("settings") }, "Settings")),
    title("Family Music"),
    isPhone && !standalone && h("div", { class: "card warn" },
      h("p", {}, "Please open this from its home screen icon. Answers saved here in the browser may not show up there.")),
    S.pending && sentCard(),
    h("h2", {}, "RATING"),
    btn(done ? "Continue rating" : "Start rating", continueRating, "main", done + " of " + SONGS.length + " songs done"),
    h("div", { class: "bar", role: "img", "aria-label": done + " of " + SONGS.length + " songs done" },
      h("div", { style: "width:" + (SONGS.length ? 100 * done / SONGS.length : 0) + "%" })),
    btn("Search for a song to rate", () => go("search")),
    btn("Choose a band", () => go("bands")),
    btn("Secret vote", () => go("votePick"), "", "Two people rate the same song, then see both answers"),
    h("h2", {}, "NEW SONGS TO ADD"),
    btn("Suggestions for you", () => go("suggest"), "", waiting ? waiting + " to look at" : "Nothing new right now"),
    btn("Add a song to the wish list", () => go("wish"), "", wishes ? many(wishes, "wish") + " so far" : "A rough description is fine"),
    h("h2", {}, "MY RATINGS"),
    btn("See or change my ratings", () => go("mine", { f: "L" })),
    h("div", { style: "margin-top:26px" },
      btn("Send to " + sendTo() + (n ? " (" + n + " new)" : ""), () => go("send"), n ? "alert" : "center")),
  ];
};

/* ---------- Rating ---------- */
let trail = []; // songs just rated, for "Previous song"
let lastBulk = null;
const passed = new Set(); // bands left as "Don't know it" this time round

function continueRating() {
  const touched = id => box().r[id];
  let band = BANDS.find(b => BAND[b].some(s => !touched(s.id)));
  if (!band) band = BANDS.find(b => BAND[b].some(s => !isRated(s.id)) && !passed.has(b));
  if (!band) { passed.clear(); return go("allDone"); }
  openBand(band, true);
}
function openBand(band, flow) {
  if (BAND[band].length === 1) return go("song", { id: BAND[band][0].id, flow: flow ? "all" : "band", band });
  const left = BAND[band].filter(s => !box().r[s.id]);
  if (flow && box().some[band] && left.length) return go("song", { id: left[0].id, flow: "all", band });
  go("band", { band, flow });
}

SCREENS.allDone = () => {
  const left = SONGS.length - ratedCount();
  return [homeBar(), title(left ? "That's everything for now" : "All done!"),
    h("p", {}, left ? many(left, "song") + " still marked Don't know it. You can find them in My ratings." : "You've rated every song."),
    unsent().length > 0 && btn("Send to " + sendTo(), () => go("send"), "alert"), btn("Home", () => go("home"), "center")];
};

SCREENS.bands = () => {
  const list = h("ul", { class: "list" });
  const fill = q => list.replaceChildren(...BANDS.filter(b => plain(b).includes(plain(q).trim())).map(b => {
    const done = BAND[b].filter(s => isRated(s.id)).length;
    return h("li", {}, btn(b, () => openBand(b, false), "", done === BAND[b].length ? "Done, " + many(done, "song") : done + " of " + BAND[b].length + " done"));
  }));
  fill("");
  return [homeBar(), title("Choose a band"), h("label", { for: "q" }, "Find a band"),
    h("input", { id: "q", type: "search", autocomplete: "off", oninput: e => fill(e.target.value) }), list];
};

SCREENS.band = p => {
  const songs = BAND[p.band], already = songs.filter(s => isRated(s.id)).length;
  let redo = false;
  const targets = () => songs.filter(s => redo || !isRated(s.id));
  const bulk = (choice, list) => {
    lastBulk = { person: S.me, band: p.band, old: {} };
    for (const s of list) { lastBulk.old[s.id] = box().r[s.id] || null; rate(s.id, choice, (box().r[s.id] || [])[1] || 0); }
  };
  const all = choice => { const list = targets(); bulk(choice, list); delete box().some[p.band]; save(); go("bulkDone", { band: p.band, flow: p.flow, choice, n: list.length }); };
  const some = () => {
    const list = targets(); if (!list.length) return toast("These are all rated already");
    box().some[p.band] = 1; save();
    go("song", { id: list[0].id, flow: p.flow ? "all" : "band", band: p.band, ids: list.map(s => s.id) });
  };
  const few = () => {
    const best = bestOf(p.band, songs.length > 6 ? 8 : 6).filter(s => targets().includes(s));
    const rest = targets().filter(s => !best.includes(s));
    bulk("S", rest); box().some[p.band] = 1; save();
    if (!best.length) return go("bulkDone", { band: p.band, flow: p.flow, choice: "S", n: rest.length });
    toast(rest.length ? many(rest.length, "song") + " marked Skip it. Now the best-known ones." : "Here are their songs");
    go("song", { id: best[0].id, flow: p.flow ? "all" : "band", band: p.band, ids: best.map(s => s.id) });
  };
  const redoBtn = already > 0 && already < songs.length && h("button", { type: "button", "aria-pressed": "false", onclick: e => {
    redo = !redo; redoBtn.classList.toggle("on", redo); redoBtn.setAttribute("aria-pressed", redo);
  } }, "Also change the " + already + " I already rated");
  if (already === songs.length) redo = true;
  return [homeBar(p.flow ? "‹ I'm done for now" : "‹ Home"), title(p.band),
    h("p", { class: "soft" }, many(songs.length, "song") + (already ? ", " + already + " already rated" : "")),
    p.listen && h("div", { class: "card" }, h("p", {}, "Listen to a song or two, then choose below."),
      bestOf(p.band, 2).map(s => h("div", {}, h("strong", {}, s.title), h("br"), listen(s)))),
    already === songs.length && h("p", {}, "You've rated all of these. Choosing below changes them."),
    redoBtn,
    h("div", { class: "choices" },
      btn("Like them all", () => all("K"), "", "Marks every song Like it. You can bump up favourites next."),
      btn("Like some", some, "", "Go through the songs one at a time"),
      btn("Mostly no, but a few are OK", few, "", "Rate their best-known songs. The rest become Skip it."),
      btn("Can't stand them", () => all("S"), "", "Marks every song Skip it"),
      !p.listen && btn("Don't know them", () => swap("band", { ...p, listen: true }), "", "Listen to a song or two, then choose"),
      p.listen && btn("Still not sure", () => {
        for (const s of songs) if (!isRated(s.id)) rate(s.id, "D", 0);
        save(); passed.add(p.band); toast("You can come back to " + p.band + " later"); p.flow ? continueRating() : go("bands");
      }, "", "Leave these unrated and come back later")),
    h("details", {}, h("summary", { class: "listen" }, "See the songs"),
      h("ul", { class: "list" }, songs.map(s => h("li", {}, btn(s.title, () => go("song", { id: s.id, flow: "one" }), "", NAME[choiceOf(s.id)] || "Not rated yet")))))];
};

SCREENS.bulkDone = p => [
  homeBar("‹ I'm done for now"), title(p.band),
  h("p", {}, many(p.n, "song") + " marked " + NAME[p.choice] + "."),
  p.choice === "K" && btn("Bump up my favourites", () => go("bump", p), "", "Tap the ones you love"),
  btn(p.flow ? "Next band" : "Choose another band", () => p.flow ? continueRating() : go("bands"), "main center"),
  lastBulk && lastBulk.band === p.band && lastBulk.person === S.me && btn("Undo that", () => {
    for (const [id, old] of Object.entries(lastBulk.old)) {
      if (old) rate(id, old[0], old[1]); else delete box().r[id];
    }
    lastBulk = null; save(); toast("Undone"); go("band", { band: p.band, flow: p.flow });
  }, "center"),
];

SCREENS.bump = p => [
  homeBar("‹ I'm done for now"), title("Which do you love?"),
  h("p", { class: "soft" }, "Tap a song to change it to Love it. Tap again to change it back."),
  h("ul", { class: "list" }, BAND[p.band].map(s => {
    const mark = b => { const on = choiceOf(s.id) === "L"; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.lastChild.textContent = NAME[choiceOf(s.id)] || "Not rated yet"; };
    const b = btn(s.title, () => { rate(s.id, choiceOf(s.id) === "L" ? "K" : "L", (box().r[s.id] || [])[1] || 0); save(); mark(b); }, "", " ");
    mark(b); return h("li", {}, b);
  })),
  btn(p.flow ? "Next band" : "Choose another band", () => p.flow ? continueRating() : go("bands"), "main center"),
];

function tickRow(get, set) {
  return h("div", { class: "ticks" }, [[MOOD, "Only in the mood"], [COMPANY, "Good for company"]].map(([bit, label]) => {
    const b = h("button", { type: "button", onclick: () => { set(get() ^ bit); draw(); } });
    const draw = () => { const on = !!(get() & bit); b.textContent = (on ? "✓ " : "") + label; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); };
    draw(); return b;
  }));
}

// flow: "all" = continue rating, "band" = one band, "one" = a single song then back
SCREENS.song = p => {
  const s = BY_ID[p.id];
  if (!s) return SCREENS.home();
  const entry = box().r[s.id];
  let ticks = entry ? entry[1] : 0;
  const ids = p.ids || BAND[s.band].map(x => x.id);
  const next = () => {
    if (p.flow === "one") return history.back();
    trail.push(p); if (trail.length > 50) trail.shift();
    const pos = ids.indexOf(s.id);
    const id = p.ids ? ids[pos + 1] : ids.slice(pos + 1).concat(ids.slice(0, pos)).find(x => !box().r[x]);
    if (id) return swap("song", { ...p, id });
    delete box().some[s.band]; save(); passed.add(s.band);
    if (ids.length > 1) toast("Finished " + s.band);
    p.flow === "all" ? continueRating() : go("bands");
  };
  return [
    h("div", { class: "top" },
      h("button", { type: "button", onclick: () => p.flow === "one" ? history.back() : go("home") }, p.flow === "one" ? "‹ Back" : "‹ I'm done for now"),
      p.flow !== "one" && trail.length > 0 && h("button", { type: "button", onclick: () => swap("song", trail.pop()) }, "Previous song")),
    ids.length > 1 && p.flow !== "one" && h("p", { class: "soft small" }, s.band + ", song " + (ids.indexOf(s.id) + 1) + " of " + ids.length),
    title(s.title), h("p", { class: "soft" }, songLine(s)), listen(s),
    tickRow(() => ticks, v => {
      ticks = v;
      if (box().r[s.id]) { rate(s.id, choiceOf(s.id), ticks); save(); toast("Saved"); }
    }),
    h("div", { class: "choices" }, CHOICES.map(([code, label, about]) => btn(label, () => {
      rate(s.id, code, ticks);
      if (save()) { if (p.flow === "one") toast("Saved: " + label); next(); }
    }, entry && entry[0] === code ? "on" : "", about))),
    p.flow !== "one" && ids.length > 1 && btn("Back to the choices for " + s.band, () => { delete box().some[s.band]; save(); go("band", { band: s.band, flow: p.flow === "all" }); }, "plain"),
  ];
};

function songSearch(onpick, about) {
  const list = h("ul", { class: "list", hidden: true }), info = h("p", { class: "soft", role: "status" });
  const input = h("input", { id: "q", type: "search", autocomplete: "off", oninput: () => {
    const words = plain(input.value).split(" ").filter(Boolean);
    const hits = words.length ? SONGS.filter(s => { const t = plain(s.title + " " + artistOf(s) + " " + s.band); return words.every(w => t.includes(w)); }) : [];
    list.hidden = !hits.length;
    info.textContent = !words.length ? "" : !hits.length ? "No song found. Try fewer letters, or add it to the wish list." : hits.length > 40 ? "Showing 40 of " + hits.length : "";
    list.replaceChildren(...hits.slice(0, 40).map(s => h("li", {}, btn(s.title, () => onpick(s), "", artistOf(s) + about(s)))));
  } });
  return [h("label", { for: "q" }, "Song or band"), input, info, list];
}
SCREENS.search = () => [homeBar(), title("Search for a song"),
  songSearch(s => go("song", { id: s.id, flow: "one" }), s => " · " + (NAME[choiceOf(s.id)] || "Not rated yet"))];

/* ---------- My ratings ---------- */
SCREENS.mine = p => {
  const r = box().r, tests = {
    ...Object.fromEntries(CHOICES.map(c => [c[0], id => c[0] === "D" ? !isRated(id) : choiceOf(id) === c[0]])),
    mood: id => r[id] && r[id][1] & MOOD, company: id => r[id] && r[id][1] & COMPANY,
  };
  const labels = { ...NAME, D: "Not rated yet", mood: "Only in the mood", company: "Good for company" };
  const hits = SONGS.filter(s => tests[p.f](s.id)).sort((a, b) => sortKey(a.band) < sortKey(b.band) ? -1 : sortKey(a.band) > sortKey(b.band) ? 1 : 0);
  return [homeBar(), title("My ratings"),
    h("div", { class: "chips" }, Object.keys(tests).map(f => h("button", { type: "button", class: f === p.f ? "on" : "", "aria-pressed": f === p.f, onclick: () => swap("mine", { f }) },
      labels[f] + " " + SONGS.filter(s => tests[f](s.id)).length))),
    hits.length ? h("ul", { class: "list" }, hits.map(s => h("li", {}, btn(s.title, () => go("song", { id: s.id, flow: "one" }), "", artistOf(s)))))
      : h("p", {}, "No songs here yet.")];
};

/* ---------- New songs ---------- */
const ANSWERS = [["Y", "Yes, I'd like it", "Goes on the shopping list"], ["N", "No thanks", "Don't buy it for me"], ["M", "Not sure yet", "Ask me again later"]];
SCREENS.suggest = p => {
  const mine = SUGGEST.filter(s => s.for.includes(S.me)), a = box().a;
  const answer = (s, code) => { a[s.id] = [code, now(a[s.id] && a[s.id][1]), a[s.id] ? a[s.id][2] : 0]; return save(); };
  const passed = p.passed || [];
  const s = p.id ? mine.find(x => x.id === p.id)
    : mine.find(x => !a[x.id]) || mine.find(x => a[x.id][0] === "M" && !passed.includes(x.id));
  const left = mine.filter(x => !a[x.id]).length, answered = mine.filter(x => a[x.id]);
  return [homeBar(), title(s ? s.title : "No more suggestions"),
    s ? [h("p", { class: "soft" }, songLine(s)), s.note && h("p", {}, s.note), listen(s), h("p", {}, "We don't have this one. Would you like it?"),
      h("div", { class: "choices" }, ANSWERS.map(([code, label, about]) => btn(label, () => {
        if (answer(s, code)) swap("suggest", { passed: code === "M" ? passed.concat(s.id) : passed });
      }, a[s.id] && a[s.id][0] === code ? "on" : "", about))),
      left > 0 && h("p", { class: "soft small" }, many(left, "song") + " left to look at")].flat()
      : [h("p", {}, "You can still add your own ideas to the wish list."), btn("Add a song to the wish list", () => go("wish"), "main center")],
    answered.length > 0 && h("details", {}, h("summary", { class: "listen" }, "Change an answer"),
      h("ul", { class: "list" }, answered.map(x => h("li", {}, btn(x.title, () => swap("suggest", { id: x.id, passed }), "", x.artist + " · " + ANSWERS.find(c => c[0] === a[x.id][0])[1])))))].flat();
};

SCREENS.wish = () => {
  const w = box().w;
  const text = h("textarea", { id: "wish", maxlength: "300", placeholder: "For example: that 80s song with the saxophone, from the movie about…" });
  const shown = Object.entries(w).filter(([, x]) => !x.gone).sort((a, b) => b[1].t - a[1].t);
  return [homeBar(), title("Wish list"),
    h("form", { onsubmit: e => {
      e.preventDefault();
      const t = text.value.trim().replace(/\s+/g, " ");
      if (!t) { text.focus(); return toast("Type a song first"); }
      const time = now(); w[time.toString(36)] = { text: t, t: time, s: 0 };
      if (save()) { swap("wish"); toast("Added to your wish list"); }
    } }, h("label", { for: "wish" }, "What song would you like?"), text,
      h("p", { class: "soft small" }, "A rough description is fine."), h("button", { type: "submit", class: "main center" }, "Add it")),
    shown.length > 0 && h("h2", {}, "YOUR WISHES"),
    shown.length > 0 && h("ul", { class: "list" }, shown.map(([id, x]) => h("li", { class: "row" }, h("span", {}, x.text),
      h("button", { type: "button", "aria-label": "Remove " + x.text, onclick: () => {
        if (x.s) { x.gone = true; x.t = now(x.t); } else delete w[id];
        save(); swap("wish"); toast("Removed");
      } }, "Remove"))))];
};

/* ---------- Secret vote ---------- */
let vote = null;
SCREENS.votePick = p => {
  const people = familyPeople();
  if (people.length < 2) return [homeBar(), title("Secret vote"), h("p", {}, "This needs two people.")];
  const other = p.other || (people.length === 2 ? people.find(x => x.id !== S.me).id : null);
  if (!other) return [homeBar(), title("Who's voting with you?"), people.filter(x => x.id !== S.me).map(x => btn(x.name, () => swap("votePick", { other: x.id }), "center"))];
  const start = s => { vote = { id: s.id, people: [S.me, other], answers: [], stage: "ready" }; go("vote"); };
  return [homeBar(), title("Secret vote"),
    h("p", {}, nameOf(S.me) + " and " + nameOf(other) + " rate the same song on this phone, then see both answers."),
    btn("Pick a song for us", () => {
      const fresh = SONGS.filter(s => !choiceOf(s.id) && !choiceOf(s.id, other)), from = fresh.length ? fresh : SONGS;
      start(from[Math.floor(Math.random() * from.length)]);
    }, "main center"),
    songSearch(start, () => "")].flat();
};
SCREENS.vote = () => {
  if (!vote) return SCREENS.votePick({});
  const s = BY_ID[vote.id], i = vote.answers.length, who = vote.people[i], wait = vote.people[1 - i];
  const quit = h("div", { class: "top" }, h("button", { type: "button", onclick: () => { vote = null; go("home"); } }, "‹ I'm done for now"));
  if (i === 2) {
    const [a, b] = vote.answers.map(x => x[0]);
    const line = a === "L" && b === "L" ? "You both love it!" : a === b ? "Same answer!" : "LK".includes(a) && "LK".includes(b) ? "You both like it." : "You don't quite agree on this one.";
    return [quit, title(line), h("p", { class: "soft" }, s.title + ", " + artistOf(s)),
      vote.people.map((p, n) => h("div", { class: "card" }, h("p", { class: "soft" }, nameOf(p)), h("p", { class: "address" }, NAME[vote.answers[n][0]]))),
      h("p", { class: "soft small" }, "Both answers are saved."),
      btn("Another song", () => { const other = vote.people[1]; vote = null; go("votePick", { other }); }, "main center")].flat();
  }
  if (vote.stage === "ready") return [quit, title(i ? "Pass the phone to " + nameOf(who) : nameOf(who) + " goes first"),
    h("p", {}, nameOf(wait) + ", no peeking!"), h("p", { class: "address" }, s.title), h("p", { class: "soft" }, songLine(s)),
    btn("I'm " + nameOf(who) + ", I'm ready", () => { vote.stage = "choose"; show("vote"); }, "main center")];
  let ticks = 0;
  return [quit, title(s.title), h("p", { class: "soft" }, nameOf(who) + "'s answer. " + songLine(s)), listen(s), tickRow(() => ticks, v => { ticks = v; }),
    h("div", { class: "choices" }, CHOICES.map(([code, label, about]) => btn(label, () => {
      vote.answers.push([code, ticks]); vote.stage = "ready";
      if (vote.answers.length === 2) { vote.people.forEach((p, n) => rate(s.id, vote.answers[n][0], vote.answers[n][1], p)); save(); }
      show("vote");
    }, "", about)))];
};

/* ---------- Sending ---------- */
// Everything not yet sent, from everyone in this family who used this phone.
function unsent(everything) {
  const out = [];
  for (const { id: person } of familyPeople()) {
    const b = S.people[person]; if (!b) continue;
    for (const [id, [c, m, t, s]] of Object.entries(b.r))
      if ((everything || t !== s) && (c !== "D" || s)) out.push({ person, kind: "r", id, t, code: c + m });
    for (const [id, [c, t, s]] of Object.entries(b.a)) if (everything || t !== s) out.push({ person, kind: "a", id, t, code: c });
    for (const [id, x] of Object.entries(b.w)) if (everything || x.t !== x.s) out.push({ person, kind: "w", id, t: x.t, code: x.gone ? "X" : "W", text: x.text });
  }
  return out;
}
function buildMessages(items) {
  const people = [...new Set(items.map(i => i.person))], sent = Date.now();
  const wishes = items.filter(i => i.code === "W");
  const intro = "Family Music: " + items.length + " new from " + people.map(nameOf).join(" and ") + "\n" +
    (wishes.length ? "Wishes:\n" + wishes.slice(0, 5).map(w => "- " + (w.text.length > 80 ? w.text.slice(0, 80) + "…" : w.text)).join("\n") + "\n" +
      (wishes.length > 5 ? "- and " + (wishes.length - 5) + " more\n" : "") : "") +
    "Please leave the code below as it is.\n";
  return Message.pack(intro, people.flatMap(p => Message.blocks(p, items.filter(i => i.person === p), sent)));
}
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent);
const mailLink = (to, subject, body) => "mailto:" + encodeURIComponent(to).replace("%40", "@") +
  "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body.replace(/\n/g, "\r\n"));
const textLink = (to, body) => "sms:" + to.replace(/[^\d+]/g, "") + (isApple ? "&" : "?") + "body=" + encodeURIComponent(body);

function sentCard() {
  const many = S.pending.messages.length > 1;
  return h("div", { class: "card warn" }, h("p", {}, h("strong", {}, many ? "Did all " + S.pending.messages.length + " messages get sent?" : "Did your message get sent?")),
    btn(many ? "Yes, all sent" : "Yes, it's sent", () => {
      for (const [person, kind, id, t] of S.pending.items) {
        const x = S.people[person] && S.people[person][kind][id];
        if (!x) continue;
        if (kind === "r") { if (x[2] === t) x[3] = t; else if (!x[3]) x[3] = 1; }
        else if (kind === "a") { if (x[1] === t) x[2] = t; }
        else if (x.t === t) { x.s = t; if (x.gone) delete S.people[person].w[id]; } else if (!x.s) x.s = 1;
      }
      S.last = S.pending.messages; S.pending = null; save(); toast("Thanks! Marked as sent."); go("home");
    }, "main center"),
    btn("No, not yet", () => { S.pending = null; save(); show(here.view, here.p); toast("Kept. You can send it again."); }, "center"));
}

SCREENS.send = p => {
  const info = sendInfo();
  if (!info.email) return SCREENS.address({ next: "send" });
  const items = p.again ? null : unsent(p.all);
  const messages = p.again ? S.last || [] : items.length ? buildMessages(items) : [];
  const status = h("div");
  const opened = () => {
    if (!items) return;
    S.pending = { items: items.map(i => [i.person, i.kind, i.id, i.t]), messages }; save();
    status.replaceChildren(sentCard());
  };
  const names = items ? [...new Set(items.map(i => i.person))].map(x => nameOf(x) + ": " + items.filter(i => i.person === x).length) : [];
  return [homeBar(), title("Send to " + sendTo()),
    !messages.length ? [h("p", {}, "Nothing new to send. Everything has been sent."),
      S.last && btn("Send the last message again", () => swap("send", { again: true })),
      btn("Send everything again", () => swap("send", { all: true }), "", "Use this if " + sendTo() + " didn't get something")]
      : [h("p", {}, p.again ? "This is the last message again." : (p.all ? "Everything so far. " : "New since last time. ") + names.join(", ")),
        h("div", { class: "card" }, h("p", { class: "soft small" }, "Goes to"), h("p", { class: "address" }, info.email),
          btn("Change this", () => go("address", { next: "send" }), "plain")),
        status,
        messages.map((m, n) => {
          const part = messages.length > 1 ? " " + (n + 1) + " of " + messages.length : "";
          return [btn("Send by email" + part, () => { opened(); location.href = mailLink(info.email, "Family Music" + part, m); }, "alert"),
            h("details", {}, h("summary", { class: "listen" }, "Other ways to send" + part),
              info.phone && btn("Text message", () => { opened(); location.href = textLink(info.phone, m); }),
              btn("Copy", async () => { try { await navigator.clipboard.writeText(m); opened(); toast("Copied. Paste it into a message."); } catch (e) { toast("Copy didn't work on this phone"); } }),
              navigator.share && btn("Share", async () => { try { await navigator.share({ text: m }); opened(); } catch (e) { if (e.name !== "AbortError") toast("Share didn't work on this phone"); } }))];
        }).flat(),
        h("p", { class: "soft small" }, "Your email app will open. Tap its Send button, then come back here.")]].flat(2);
};

SCREENS.address = p => {
  const info = sendInfo();
  const email = h("input", { id: "email", type: "email", autocomplete: "off", autocapitalize: "none", spellcheck: "false", value: info.email });
  const phone = h("input", { id: "phone", type: "tel", autocomplete: "off", value: info.phone });
  const again = h("p", { class: "address", role: "status" }, info.email);
  email.oninput = () => { again.textContent = email.value.trim(); };
  return [homeBar(), title("Where should it go?"),
    h("form", { novalidate: true, onsubmit: e => {
      e.preventDefault();
      const v = email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { email.focus(); return toast("That email address doesn't look right"); }
      info.email = v; info.phone = phone.value.trim();
      if (save()) { toast("Saved"); p.next ? swap(p.next) : swap("settings"); }
    } }, h("label", { for: "email" }, sendTo() + "'s email address"), email,
      h("p", { class: "soft small" }, "Please check it carefully:"), again,
      h("label", { for: "phone" }, sendTo() + "'s phone number (optional, for texting)"), phone,
      h("p", { class: "soft small" }, "These stay on this phone."), h("button", { type: "submit", class: "main center" }, "Save"))];
};

/* ---------- Settings ---------- */
function restore(text) {
  const { blocks, bad } = Message.read(text);
  let n = 0;
  for (const b of blocks) {
    if (!CONFIG.people.some(x => x.id === b.person)) continue;
    const to = box(b.person);
    for (const e of b.entries) {
      if ("YNM".includes(e.code)) { if (!to.a[e.id] || to.a[e.id][1] < e.t) { to.a[e.id] = [e.code, e.t, e.t]; n++; } }
      else if (e.code === "W") { if (!to.w[e.id] || to.w[e.id].t < e.t) { to.w[e.id] = { text: e.text, t: e.t, s: e.t }; n++; } }
      else if (e.code === "X") { if (to.w[e.id] && to.w[e.id].t < e.t) { delete to.w[e.id]; n++; } }
      else if (!to.r[e.id] || to.r[e.id][2] < e.t) { to.r[e.id] = [e.code[0], +e.code[1] || 0, e.t, e.t]; n++; }
    }
  }
  save();
  return { n, bad, found: blocks.length };
}
SCREENS.settings = () => {
  const info = sendInfo();
  return [homeBar(), title("Settings"),
    h("h2", {}, "WHERE RATINGS GO"),
    h("div", { class: "card" }, h("p", { class: "address" }, info.email || "No email address yet"), info.phone && h("p", {}, info.phone)),
    btn(info.email ? "Change the address" : "Add the address", () => go("address")),
    info.email && btn("Send a test email", () => { location.href = mailLink(info.email, "Family Music test", "This is only a test. If you can read this, the address is right."); }),
    h("h2", {}, "IF SOMETHING GOES MISSING"),
    btn("Restore my ratings", () => go("restore"), "", "Paste a message with your ratings in it"),
    S.last && btn("Send the last message again", () => go("send", { again: true })),
    btn("Send everything again", () => go("send", { all: true })),
    h("h2", {}, "START OVER"),
    btn("Clear " + nameOf(S.me) + "'s answers on this phone", () => {
      if (!confirm("Clear all of " + nameOf(S.me) + "'s ratings and wishes on this phone? This can't be undone.")) return;
      delete S.people[S.me]; S.pending = null; S.last = null; trail = []; lastBulk = null; box(); save(); toast("Cleared"); go("home");
    }, "bad")];
};
SCREENS.restore = () => {
  const text = h("textarea", { id: "code", autocapitalize: "none", spellcheck: "false" }), result = h("p", { role: "status" });
  return [homeBar(), title("Restore my ratings"), h("label", { for: "code" }, "Paste the whole message here"), text,
    btn("Restore", () => {
      const { n, bad, found } = restore(text.value);
      result.textContent = !found ? "No complete ratings message found. Please copy the whole message and try again."
        : many(n, "answer") + " restored." + (bad > 0 ? " Part of the message was damaged or cut off, so something may be missing." : "") + (n ? "" : " This phone already had them all.");
    }, "main center"), result, h("p", { class: "soft small" }, "Newer answers already on this phone are kept.")];
};

/* ---------- Start ---------- */
(async () => {
  try {
    CONFIG = await getJSON("data/people.json");
    if (S.me && !CONFIG.people.some(p => p.id === S.me)) S.me = null;
    if (S.me) await loadSongs();
    swap(S.me ? "home" : "who");
  } catch (e) {
    console.error(e);
    app.replaceChildren(title("The song list didn't load"), h("p", {}, "Check your internet and try again. Your ratings are safe."), btn("Try again", () => location.reload(), "main center"));
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
