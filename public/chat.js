(() => {
  const base = new URL(".", document.currentScript.src);
  const indexUrl = new URL("question-index.json", base).href;
  const chatUrl = new URL("chat.html", base).href;
  const fullPage = document.body.dataset.pyqChatPage === "true";
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = new URL("chat.css", base).href;
  document.head.appendChild(style);

  const esc = (s) => String(s).replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let cache;
  function load() {
    if (!cache) cache = fetch(indexUrl).then(r => {
      if (!r.ok) throw new Error("The PYQ search index is not available yet.");
      return r.json();
    }).then(data => data.pages || []);
    return cache;
  }
  function search(query, pages) {
    const terms = norm(query).split(/\s+/).filter(t => t.length > 1);
    if (!terms.length) return [];
    return pages.map(page => {
      const heading = norm([page.subject,page.name,page.branch,page.semester,page.year,page.exam_type].join(" "));
      const body = norm(page.text);
      let score = 0, hits = 0;
      for (const term of terms) {
        const found = heading.includes(term) || body.includes(term);
        if (found) hits++;
        if (heading.includes(term)) score += 5;
        if (body.includes(term)) score += 2;
      }
      return {page,score,hits};
    }).filter(x => x.hits).sort((a,b) => b.hits-a.hits || b.score-a.score || b.page.year-a.page.year).slice(0,8);
  }
  function excerpt(text, query) {
    const plain = text.replace(/\s+/g," ").trim();
    const terms = norm(query).split(/\s+/).filter(t => t.length > 1);
    const lower = plain.toLowerCase();
    let at = -1;
    for (const term of terms) { at = lower.indexOf(term); if (at >= 0) break; }
    if (at < 0) return plain.slice(0,320) + (plain.length > 320 ? "…" : "");
    const start = Math.max(0,at-90);
    return (start ? "…" : "") + plain.slice(start,start+330) + (start+330<plain.length ? "…" : "");
  }
  function render(items, query) {
    if (!items.length) return '<p class="pyq-empty">No matching extracted text was found. Try a subject code (such as DBMS), a shorter keyword, or browse the portal. Scanned image-only PDFs are not searchable yet.</p>';
    return '<p class="pyq-count">Found '+items.length+' matching paper page(s). Text below is extracted from the original PDFs.</p>' +
      items.map(({page}) => {
        const href = new URL(page.file,base); href.hash = "page="+page.page;
        return '<article class="pyq-result"><div class="pyq-result-title">'+
          esc(page.subject+" · "+page.year+" · "+page.exam_type.toUpperCase())+
          '</div><div class="pyq-result-meta">'+esc(page.branch+" · Semester "+page.semester+" · PDF page "+page.page)+
          '</div><p>'+esc(excerpt(page.text,query))+'</p><a href="'+esc(href.href)+
          '" target="_blank" rel="noopener">Open source PDF ↗</a></article>';
      }).join("");
  }
  function mount(node, floating) {
    node.classList.add("pyq-chat");
    const inputId = floating ? "pyq-floating-input" : "pyq-page-input";
    node.innerHTML =
      '<div class="pyq-chat-head"><div><strong>OU PYQ Assistant</strong><small>Search uploaded question papers</small></div>'+
      (floating ? '<button type="button" class="pyq-close" aria-label="Close chat">×</button>' :
       '<a class="pyq-full-link" href="'+esc(chatUrl)+'">Chat page ↗</a>')+'</div>'+
      '<div class="pyq-chat-body" aria-live="polite"><div class="pyq-welcome"><strong>Ask about previous-year questions.</strong>'+
      '<p>Try “DBMS normalization”, “CSE semester 5 operating systems”, or “2024 DAA”. Results link to the original PDF pages.</p></div></div>'+
      '<form class="pyq-chat-form"><label class="pyq-sr-only" for="'+inputId+'">Search previous-year questions</label>'+
      '<input id="'+inputId+'" name="query" placeholder="Search a subject or question topic…" autocomplete="off" required>'+
      '<button type="submit">Search</button></form><div class="pyq-chat-foot">Free search · English · Source-linked results</div>';
    const body = node.querySelector(".pyq-chat-body");
    const form = node.querySelector("form"), input = form.elements.query;
    async function ask(query) {
      body.insertAdjacentHTML("beforeend",'<div class="pyq-user-query">'+esc(query)+'</div><div class="pyq-response">Searching paper text…</div>');
      const response = body.lastElementChild;
      input.disabled = true; form.querySelector("button").disabled = true;
      try { response.innerHTML = render(search(query,await load()),query); }
      catch (error) { response.textContent = error.message+" It is generated during the GitHub Pages build."; }
      finally { input.disabled = false; form.querySelector("button").disabled = false; input.focus(); body.scrollTop = body.scrollHeight; }
    }
    form.addEventListener("submit",event => {
      event.preventDefault(); const q=input.value.trim(); if (!q) return; input.value=""; ask(q);
    });
    const close=node.querySelector(".pyq-close");
    if (close) close.addEventListener("click",()=>{node.hidden=true; launcher.hidden=false;});
  }
  if (fullPage) { mount(document.getElementById("pyq-chat-page"),false); return; }
  const launcher=document.createElement("button");
  launcher.type="button"; launcher.className="pyq-launcher"; launcher.textContent="Ask OU PYQs";
  launcher.setAttribute("aria-label","Open OU PYQ Assistant");
  const panel=document.createElement("section"); panel.className="pyq-panel"; panel.hidden=true;
  document.body.append(launcher,panel); mount(panel,true);
  launcher.addEventListener("click",()=>{panel.hidden=false;launcher.hidden=true;panel.querySelector("input").focus();});
})();
