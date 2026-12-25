(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const scenarios = $("#cases");
  if (scenarios) scenarios.onchange = () => location.assign(scenarios.value);
  const all = s => Array.from(document.querySelectorAll(s));
  const {result, logs, sha256} = JSON.parse($("#data").content.textContent);
  const {events, scope, claim, coverage, query} = result;
  const rows = all("tbody tr");
  const map = $("#map");
  let toastTimer;
  function toast(text) {
    clearTimeout(toastTimer);
    const el = $("#toast");
    ($("dialog[open]") || document.body).append(el);
    el.textContent = text;
    toastTimer = setTimeout(() => el.textContent = "", 2400);
  }
  function button(label, attr, value) {
    const el = document.createElement("button");
    el.className = "outline";
    el.textContent = label;
    el.dataset[attr] = value;
    return el;
  }
  function record(label, value, open = false) {
    const el = document.createElement("details");
    const heading = document.createElement("summary");
    const pre = document.createElement("pre");
    el.open = open;
    heading.textContent = label;
    pre.textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    el.append(heading, pre);
    return el;
  }
  function inspect(index) {
    const i = index - 1;
    const event = events[i];
    const role = rows[i].querySelector(".role").textContent;
    const heading = document.createElement("h3");
    heading.textContent = "E" + index + "  /  " + role;
    const text = document.createElement("p");
    text.textContent = {
      "On path": "This positive transfer supports the recorded path in chronological order.",
      "Off path": "Eligible transfer outside the selected witness. An alternative path may still use it.",
      "Other token": "The query selected another contract. Events from different tokens are never joined.",
      "Mint / burn": "A zero address ends traversal. It cannot connect two transfers.",
      "Zero value": "The event records zero raw units. It cannot extend a positive-value path."
    }[role];
    $("#inspector").replaceChildren(heading, text, button("Copy sender", "copy", event.from),
      button("Copy recipient", "copy", event.to), button("Copy tx hash", "copy", event.source.split("/")[2]),
      record("Decoded event", event, true), record("Original receipt log", logs[i]));
    $("#event").showModal();
  }
  document.addEventListener("click", async e => {
    const el = e.target.closest("button, tr[data-event]");
    if (!el?.matches("#export")) menu(false);
    if (e.target.matches("dialog")) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }
    if (!el) return;
    const data = el.dataset;
    if (data.dialog) $("#" + data.dialog).showModal();
    if (data.close !== undefined) el.closest("dialog").close();
    if (el.closest("[data-event]")) inspect(Number(el.closest("[data-event]").dataset.event));
    if (data.copy) {
      try {
        await navigator.clipboard.writeText(data.copy);
        toast("Copied to clipboard");
      } catch {
        window.prompt("Copy this value", data.copy);
      }
    }
  });
  const steps = all(".graph > *");
  let timer, current = 0;
  function stop() {
    clearInterval(timer);
    timer = null;
    current = 0;
    map.classList.remove("playing");
    steps.forEach(el => el.classList.remove("lit"));
    $("#play").lastChild.textContent = "Replay";
    $("#progress").textContent = "";
  }
  function advance() {
    if (current === steps.length) return stop();
    steps[current].classList.add("lit");
    if (current) {
      const link = steps[current-1];
      link.classList.add("lit");
      $("#progress").textContent = "Hop " + current/2 + " / " + claim.event_ids.length + " · E" + link.dataset.step;
    } else $("#progress").textContent = "Start at source";
    current += 2;
    if (current > steps.length) current = steps.length;
  }
  $("#play").onclick = () => {
    if (timer) return stop();
    map.classList.add("playing");
    $("#play").lastChild.textContent = "Stop";
    advance();
    timer = setInterval(advance, 1450);
  };
  $("#expand").onclick = () => {
    const on = map.classList.toggle("expanded");
    $("#expand").setAttribute("aria-pressed", String(on));
    $("#expand").setAttribute("aria-label", (on ? "Collapse" : "Expand") + " transfer map");
    $("main").querySelectorAll(":scope > :not(#map)").forEach(el => el.inert = on);
    $("header").inert = on;
  };
  let filter = "all", page = 0, matches = [];
  const pageSize = 30;
  const keys = events.map((e, i) => [
    "E" + (i+1), e.id, e.contract, e.from, e.to, e.amount_raw, ...e.order, rows[i].querySelector(".role").textContent
  ].join(" ").toLowerCase());
  function render(printAll = false) {
    rows.forEach(el => el.hidden = true);
    const visible = printAll ? matches : matches.slice(page * pageSize, (page+1)*pageSize);
    visible.forEach(i => rows[i].hidden = false);
    $("#count").textContent = matches.length;
    $("#empty").hidden = Boolean(matches.length);
    $(".pages").hidden = matches.length <= pageSize;
    $(".pages span").textContent = (page+1) + " / " + Math.ceil(matches.length / pageSize);
    $("#prev").disabled = !page;
    $("#next").disabled = (page+1)*pageSize >= matches.length;
    $("#csv").disabled = !matches.length;
  }
  function apply() {
    page = 0;
    const term = $("#search").value.trim().toLowerCase().replaceAll(",", "");
    matches = rows.map((_, i) => i).filter(i =>
      (filter === "all" || filter === rows[i].dataset.role) && keys[i].includes(term));
    render();
  }
  all("[data-filter]").forEach(el => el.onclick = () => {
    filter = el.dataset.filter;
    all("[data-filter]").forEach(b => b.setAttribute("aria-pressed", String(b === el)));
    apply();
  });
  $("#search").oninput = apply;
  $("#prev").onclick = () => { page--; render(); $("#ledger").scrollIntoView(); };
  $("#next").onclick = () => { page++; render(); $("#ledger").scrollIntoView(); };
  apply();
  function menu(open) {
    $("#menu").hidden = !open;
    $("#export").setAttribute("aria-expanded", String(open));
  }
  $("#export").onclick = () => menu($("#menu").hidden);
  function download(name, data, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], {type}));
    a.download = "tracecheck-" + sha256.slice(0, 10) + name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  $("#json").onclick = () => download(".json", JSON.stringify({packet_sha256: sha256, ...result}, null, 2), "application/json");
  $("#csv").onclick = () => {
    // Only typed fields and fixed labels enter the CSV. Prefix uint256 values
    // so spreadsheets do not round the raw amount to a floating-point number.
    const header = ["event","role","block","tx_index","log_index","from","to","contract","raw_units_text",
      "source_pointer","event_id","packet_sha256","chain","first","last","acquisition","normalization",
      "assurance","finding","truncated","filter","filtered_count","total_events","query_from","query_to",
      "query_contract","max_hops","max_edges","search_active"];
    const output = matches.map(i => {
      const e = events[i];
      return ["E" + (i+1), rows[i].querySelector(".role").textContent, ...e.order, e.from, e.to, e.contract,
        "raw:" + e.amount_raw, e.source, e.id, sha256, scope.chain_id, scope.first, scope.last, coverage.acquisition,
        coverage.normalization, scope.source, claim.finding, claim.truncated, filter, matches.length, events.length,
        query.from, query.to, query.contract, query.max_hops, query.max_edges, !!$("#search").value.trim()];
    });
    download(".csv", [header, ...output].map(row => row.join(",")).join("\r\n"), "text/csv");
  };
  window.addEventListener("beforeprint", () => { stop(); render(true); });
  window.addEventListener("afterprint", () => render());
  $("#print").onclick = () => window.print();
  let checkId = 0;
  $("#file").onchange = async e => {
    const file = e.target.files[0], id = ++checkId, verdict = $("#verdict");
    verdict.textContent = "";
    verdict.className = "amber";
    if (!file) return;
    if (file.size > 16*1024*1024) {
      verdict.textContent = "File exceeds the 16 MiB packet limit.";
      return;
    }
    try {
      const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      if (id !== checkId) return;
      const value = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
      verdict.textContent = value === sha256 ? "Match · This is the packet used for the report." : "Mismatch · Different packet bytes.";
      if (value === sha256) verdict.className = "green";
    } catch {
      if (id === checkId) verdict.textContent = "File check unavailable in this browser. Run tracecheck verify with --sha256.";
    }
  };
  window.addEventListener("keydown", e => {
    if ($("dialog[open]")) return;
    if (e.key === "Escape") {
      menu(false);
      if (map.classList.contains("expanded")) $("#expand").click();
      else if (timer) stop();
    }
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches("input") && !map.classList.contains("expanded")) {
      e.preventDefault();
      $("#ledger").scrollIntoView();
      $("#search").focus({preventScroll:true});
    }
  });
  function activeNav() {
    const end = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 3;
    const target = (end && location.hash !== "#ledger") || $("#stress").getBoundingClientRect().top < 160 ? "#stress"
      : $("#ledger").getBoundingClientRect().top < 160 ? "#ledger" : "#overview";
    all("nav a").forEach(a => a.classList.toggle("active", a.hash === target));
  }
  window.addEventListener("scroll", activeNav, {passive:true});
  window.addEventListener("hashchange", activeNav);
  activeNav();
})();
