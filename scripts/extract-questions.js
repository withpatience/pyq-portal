const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');

const ROOT = path.join(__dirname, '..');
const PAPERS_DIR = path.join(ROOT, 'public', 'papers');
const OUTPUT = path.join(ROOT, 'public', 'questions.json');

const QUESTION_STARTERS = /^(what|define|explain|describe|discuss|derive|find|prove|show|write|state|list|compare|differentiate|draw|sketch|calculate|determine|analyze|apply|justify|illustrate|give|mention|how|why|when|where|which|who|is|are|can|do|does|identify|outline|enumerate|formulate|solve)/i;

function cleanText(text) {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^\s*(\d+|[ivxlc]+|[a-z])\s*[\.\)]\s*/i, '')
    .replace(/^\s*\(\s*(\d+|[a-z]|[ivxlc]+)\s*\)\s*/i, '')
    .replace(/^\s*Q\s*\.?\s*\d+\s*[\.\:\)]?\s*/i, '')
    .replace(/^\s*[-•*]\s*/, '')
    .trim();
}

function looksLikeQuestion(text) {
  const t = text.trim();
  if (t.length < 15 || t.length > 600) return false;
  if (t.split(' ').length < 3) return false;
  return t.endsWith('?') || QUESTION_STARTERS.test(t);
}

function splitIntoQuestions(pageText) {
  const lines = pageText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';

  for (const line of lines) {
    const isMarker = /^(\d+|[ivxlc]+|[a-z])\s*[\.\)]\s+/i.test(line)
      || /^Q\s*\.?\s*\d+/i.test(line)
      || /^\(\s*\d+\s*\)/.test(line)
      || /^\(\s*[a-z]\s*\)/i.test(line);

    if (isMarker && buf) { chunks.push(buf); buf = line; }
    else { buf = buf ? buf + ' ' + line : line; }
  }
  if (buf) chunks.push(buf);

  return chunks.map(cleanText).filter(looksLikeQuestion);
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

  if (allQuestions.length < pdfs.length * 3) {
    console.log(`\n⚠️  Low question count. Some PDFs may be scanned images needing OCR.`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
