(() => {
  const base = new URL(".", document.currentScript.src);
  const indexUrl = new URL("question-index.json", base).href;
  const chatUrl = new URL("chat.html", base).href;
  const fullPage = document.body.dataset.pyqChatPage === "true";
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = new URL("chat.css", base).href;
  document.head.appendChild(style);

  const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let cache, embedderPromise, indexedVectors;
  function load() {
    if (!cache) cache = fetch(indexUrl).then(r => {
      if (!r.ok) throw new Error("The PYQ question index is not available yet.");
      return r.json();
    }).then(data => data.questions || []);
    return cache;
  }
  async function getEmbedder() {
    if (!embedderPromise) embedderPromise = import(
      "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2"
    ).then(({ pipeline, env }) => {
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      return pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
    });
    return embedderPromise;
  }
  async function vector(text, embedder) {
    const output = await embedder(text, { pooling: "mean", normalize: true });
    return output.data;
  }
  function cosine(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
  }
  async function search(query, questions, status) {
    if (!questions.length) return [];
    status.textContent = "Loading the small local language model (first use only)…";
    const embedder = await getEmbedder();
    if (!indexedVectors) {
      indexedVectors = [];
      for (let i = 0; i < questions.length; i++) {
        indexedVectors.push(await vector(questions[i].text, embedder));
        if (i % 25 === 0) status.textContent = "Preparing question search: " + (i + 1) + "/" + questions.length;
      }
    }
    status.textContent = "Finding questions related to your topic…";
    const queryVector = await vector(query, embedder);
    return questions.map((question, i) => ({
      question, score: cosine(queryVector, indexedVectors[i])
    })).filter(item => item.score >= 0.25)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
  }
  function render(items) {
    if (!items.length) return '<p class="pyq-empty">No sufficiently related question was found in the searchable PDFs. Try another topic or subject. Scanned image-only pages are not searchable yet.</p>';
    return '<p class="pyq-count">Found '+items.length+' related question(s) from the original OU papers.</p>' +
      items.map(({question}) => {
        const href = new URL(question.file,base); href.hash = "page="+question.page;
        return '<article class="pyq-result"><div class="pyq-result-title">'+
          esc(question.subject+" · "+question.year+" · "+question.exam_type.toUpperCase())+
          '</div><div class="pyq-result-meta">'+esc(question.branch+" · Semester "+question.semester+" · PDF page "+question.page)+
          '</div><p>'+esc(question.text)+'</p><a href="'+esc(href.href)+
          '" target="_blank" rel="noopener">Open source PDF ↗</a></article>';
      }).join("");
  }
  function mount(node, floating) {
    node.classList.add("pyq-chat");
    const inputId = floating ? "pyq-floating-input" : "pyq-page-input";
    node.innerHTML =
      '<div class="pyq-chat-head"><div><strong>OU PYQ Assistant</strong><small>Find actual questions by topic</small></div>'+
      (floating ? '<button type="button" class="pyq-close" aria-label="Close chat">×</button>' :
       '<a class="pyq-full-link" href="'+esc(chatUrl)+'">Chat page ↗</a>')+'</div>'+
      '<div class="pyq-chat-body" aria-live="polite"><div class="pyq-welcome"><strong>Find previous-year questions by topic.</strong>'+
      '<p>Try “deadlock prevention”, “normalization in DBMS”, or “binary search trees”. Only questions from original papers are shown.</p></div></div>'+
      '<form class="pyq-chat-form"><label class="pyq-sr-only" for="'+inputId+'">Search previous-year questions by topic</label>'+
      '<input id="'+inputId+'" name="query" placeholder="Enter a topic…" autocomplete="off" required>'+
      '<button type="submit">Find questions</button></form><div class="pyq-chat-foot">Topic similarity · Actual PYQs only · English</div>';
    const body = node.querySelector(".pyq-chat-body");
    const form = node.querySelector("form"), input = form.elements.query;
    async function ask(query) {
      body.insertAdjacentHTML("beforeend",'<div class="pyq-user-query">'+esc(query)+'</div><div class="pyq-response">Searching actual questions…</div>');
      const response = body.lastElementChild;
      input.disabled = true; form.querySelector("button").disabled = true;
      try { response.innerHTML = render(await search(query, await load(), response)); }
      catch (error) { response.textContent = "Topic search could not load: " + error.message + ". Check your internet connection for the first model download, then retry."; }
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
