const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');

const ROOT = path.join(__dirname, '..');
const PAPERS_DIR = path.join(ROOT, 'public', 'papers');
const OUTPUT = path.join(ROOT, 'public', 'questions.json');

const QUESTION_VERBS = /\b(explain|define|describe|discuss|mention|list|state|write|compare|differentiate|derive|prove|show|draw|sketch|calculate|determine|analyze|justify|illustrate|give|enumerate|outline|formulate|solve|identify|what|which|why|how|when|where|who)\b/i;

function cleanText(text) {
  let t = text.replace(/\s+/g, ' ').trim();
  // Strip leading junk: marks, numbers, single letters, PART labels
  let prev;
  do {
    prev = t;
    t = t.replace(/^\s*[\d\.\)\;,\|_\-%#]+\s*/g, '');
    t = t.replace(/^\s*[a-z]\s+/gi, '');
    t = t.replace(/^\s*PART\s+[A-Z]?\s+/i, '');
    t = t.replace(/^\s*\(\s*\d+\s*M\s*\)\s*/i, '');
    t = t.replace(/^\s*Q\s*\.?\s*\d+\s*[\.\:\)]?\s*/i, '');
  } while (t !== prev);
  return t.trim();
}

function looksLikeQuestion(text) {
  const t = text.trim();
  if (t.length < 20 || t.length > 320) return false;
  if (/^\s*PART\b/i.test(t)) return false;
  if (/^\s*DEPARTMENT\b/i.test(t)) return false;
  const words = t.split(/\s+/).filter(w => /[a-zA-Z]{2,}/.test(w));
  if (words.length < 4) return false;
  if (t.endsWith('?')) return true;
  if (QUESTION_VERBS.test(t)) return true;
  return false;
}

function splitIntoQuestions(pageText) {
  // Collapse all whitespace to single spaces (OCR breaks each word to its own line)
  const s = pageText.replace(/\s+/g, ' ').trim();
  // Split on sentence terminators — keep the terminator
  const sentences = s.match(/[^.!?]+[.!?]+/g) || [];
  return sentences.map(cleanText).filter(looksLikeQuestion);
}

async function parsePdf(filePath) {
  const data = fs.readFileSync(filePath);
  const pageTexts = [];
  const parsed = await pdfParse(data, {
    pagerender: (pageData) =>
      pageData.getTextContent({ normalizeWhitespace: true, disableCombineTextItems: false })
        .then(tc => {
          const text = tc.items.map(i => i.str).join(' ');
          pageTexts.push(text);
          return text;
        })
  });
  if (!pageTexts.length && parsed.text) pageTexts.push(parsed.text);
  return { pageTexts, numPages: parsed.numpages };
}

function extractMeta(filePath) {
  const rel = path.relative(path.join(ROOT, 'public'), filePath);
  const parts = rel.split(path.sep);
  const subject = parts.length > 2 ? parts[1] : (parts.length > 1 ? parts[0] : 'General');
  const name = path.basename(filePath, '.pdf');
  const yearMatch = (name + ' ' + rel).match(/(20\d{2}|19\d{2})/);
  const semMatch = (name + ' ' + rel).match(/(?:sem|semester)[\s_\-]*(\d+|[ivxlc]+)/i);
  return {
    subject: subject.replace(/[-_]/g, ' '),
    year: yearMatch ? yearMatch[1] : null,
    semester: semMatch ? semMatch[1] : null,
  };
}

async function main() {
  if (!fs.existsSync(PAPERS_DIR)) {
    console.error(`Papers directory not found: ${PAPERS_DIR}`);
    process.exit(1);
  }
  const pdfs = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.toLowerCase().endsWith('.pdf')) pdfs.push(full);
    }
  })(PAPERS_DIR);
  console.log(`Found ${pdfs.length} PDFs\n`);
  const allQuestions = [];
  let failed = 0;
  for (let i = 0; i < pdfs.length; i++) {
    const f = pdfs[i];
    const rel = path.relative(ROOT, f);
    process.stdout.write(`[${i + 1}/${pdfs.length}] ${rel} ... `);
    try {
      const { pageTexts } = await parsePdf(f);
      const meta = extractMeta(f);
      let count = 0;
      pageTexts.forEach((text, pageIdx) => {
        splitIntoQuestions(text).forEach((q, qi) => {
          allQuestions.push({
            id: `${rel}#${pageIdx}#${qi}`,
            question: q,
            subject: meta.subject,
            year: meta.year,
            semester: meta.semester,
            source: path.relative(path.join(ROOT, 'public'), f),
            page: pageIdx + 1,
          });
          count++;
        });
      });
      console.log(`${count} questions`);
    } catch (err) {
      failed++;
      console.log(`FAILED: ${err.message}`);
    }
  }
  fs.writeFileSync(OUTPUT, JSON.stringify(allQuestions, null, 2));
  console.log(`\nTotal: ${allQuestions.length} questions from ${pdfs.length - failed}/${pdfs.length} PDFs`);
  console.log(`Written to ${OUTPUT}`);
}
main().catch(e => { console.error(e); process.exit(1); });
