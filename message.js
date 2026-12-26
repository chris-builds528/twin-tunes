// Turns ratings and wishes into a message, and reads such a message back.
//
// One block looks like:  FM1:diane:<sent>:1/2:<payload>:<check>:END
//   payload is a series of   <code>@<hour>=<data>;
//   ratings:     L K F O S D followed by 0-3 for the ticks; data is 5-letter song IDs in a row
//   suggestions: Y N M; data is song IDs in a row
//   wishes:      W; data is <wish id>,<encoded text>      X; data is a removed wish id
// Spaces, line breaks and ">" marks inside a block are ignored, so email can't break it.
"use strict";
const Message = (() => {
  const START = Date.UTC(2026, 0, 1), HOUR = 3600000;
  const MAX_PAYLOAD = 2800, MAX_MESSAGE = 3800;

  function check(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(36);
  }
  const hourOf = t => Math.max(0, Math.floor((t - START) / HOUR)).toString(36);
  const encode = s => encodeURIComponent(s).replace(/[!'()*~]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());

  // entries: [{ code, t, id }] or [{ code: "W", t, id, text }]
  function blocks(person, entries, sent) {
    const groups = new Map();
    const parts = [""];
    const add = piece => {
      if (parts[parts.length - 1].length + piece.length > MAX_PAYLOAD) parts.push("");
      parts[parts.length - 1] += piece;
    };
    for (const e of entries) {
      const head = e.code + "@" + hourOf(e.t) + "=";
      if (e.code === "W") add(head + e.id + "," + encode(e.text) + ";");
      else if (e.code === "X") add(head + e.id + ";");
      else (groups.get(head) || groups.set(head, []).get(head)).push(e.id);
    }
    for (const [head, ids] of groups)
      for (let i = 0; i < ids.length; i += 100) add(head + ids.slice(i, i + 100).join("") + ";");
    return parts.map((payload, i) => {
      const core = [person, sent.toString(36), (i + 1) + "/" + parts.length, payload].join(":");
      return ("FM1:" + core + ":" + check(core) + ":END").replace(/.{60}/g, "$&\n");
    });
  }

  // Puts blocks into as few messages as fit.
  function pack(intro, allBlocks) {
    const bodies = [];
    for (const b of allBlocks) {
      const last = bodies.length - 1;
      if (last >= 0 && intro.length + bodies[last].length + b.length + 40 <= MAX_MESSAGE) bodies[last] += "\n\n" + b;
      else bodies.push(b);
    }
    return bodies.map((b, i) => intro + (bodies.length > 1 ? "Message " + (i + 1) + " of " + bodies.length + "\n" : "") + "\n" + b + "\n");
  }

  // Returns { blocks: [{ person, sent, part, parts, entries }], bad: number }
  function read(text) {
    const out = { blocks: [], bad: 0 };
    const starts = (text.match(/FM1:/g) || []).length;
    for (const m of text.matchAll(/FM1:((?:(?!FM1:)[\s\S])*?):\s*E\s*N\s*D/g)) {
      const fields = m[1].replace(/[\s>\u00a0\u00ad\u200b-\u200d\ufeff]/g, "").split(":");
      if (fields.length !== 5 || check(fields.slice(0, 4).join(":")) !== fields[4]) continue;
      const [person, sentText, part, payload] = fields;
      const sent = parseInt(sentText, 36), entries = [];
      for (const token of payload.split(";").filter(Boolean)) {
        const [, code, hour, data] = token.match(/^([A-Z][0-3]?)@([0-9a-z]+)=(.*)$/) || [];
        if (!code) continue;
        // Never later than the moment it was sent, so a newer message always wins.
        const t = Math.min(START + parseInt(hour, 36) * HOUR + HOUR - 1, sent);
        if (code === "W") {
          const comma = data.indexOf(",");
          entries.push({ code, t, id: data.slice(0, comma), text: decodeURIComponent(data.slice(comma + 1)) });
        } else if (code === "X") entries.push({ code, t, id: data });
        else for (const id of data.match(/.{5}/g) || []) entries.push({ code, t, id });
      }
      out.blocks.push({ person, sent, part: +part.split("/")[0], parts: +part.split("/")[1], entries });
    }
    out.bad = starts - out.blocks.length;
    out.blocks.sort((a, b) => a.sent - b.sent || a.part - b.part);
    return out;
  }
  return { blocks, pack, read };
})();
