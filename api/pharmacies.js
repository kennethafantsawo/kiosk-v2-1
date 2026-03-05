// ============================================================
// api/pharmacies.js — Vercel Serverless Function
// Scrape inam.tg/pharmacies-de-garde côté serveur
// Pas de CORS, pas de proxy
// ============================================================

const fetch   = require('node-fetch');
const cheerio = require('cheerio');

const SOURCE = 'https://www.inam.tg/pharmacies-de-garde/';

function clean(s) {
  return (s || '').replace(/\s+/g, ' ').trim();
}

function splitList(s) {
  return (s || '')
    .split(/[,;\/]|–|—/)
    .map(x => clean(x))
    .filter(x => x.length > 1 && !/❌|pas|non|aucune/i.test(x));
}

function extractBlock(text) {
  if (!text || text.length < 30) return null;

  // Nom de la pharmacie
  const nm = text.match(/PHARMACIE\s+([A-ZÉÈÊÀÙÇ''\-\s0-9]+?)(?:\n|\r|Quartier|Emplacement)/i);
  if (!nm) return null;
  const nom = clean(nm[1]);
  if (nom.length < 2) return null;

  // Quartier (tolère "Quartier a :" typo du site)
  const qrtM = text.match(/Quartier\s*[a-z]?\s*:?\s*(.+?)(?:\n|\r|Emplacement)/i);
  const quartier = clean((qrtM || [])[1] || '');

  // Emplacement
  const locM = text.match(/Emplacement\s*:?\s*(.+?)(?:\n|\r|Assurance|Tel|☎|Paiement)/is);
  const emplacement = clean((locM || [])[1] || '');

  // Téléphone
  const telM = text.match(/(?:☎|Tél?|Tel)\s*:?\s*([\d\s]{7,15})/i);
  const tel = clean((telM || [])[1] || '');

  // Assurances
  const insM = text.match(/Assurance[s]?\s*:?\s*(.+?)(?:\n|\r|Paiement|☎)/is);
  const assurances = splitList((insM || [])[1] || '');

  // Paiement
  const payM = text.match(/Paiement\s*:?\s*(.+?)(?:\n|\r|☎|Itinéraire|Itinénaire|$)/is);
  const paiement = splitList((payM || [])[1] || 'Espèces');

  return {
    nom,
    quartier,
    emplacement,
    tel,
    assurances,
    paiement: paiement.length ? paiement : ['Espèces'],
  };
}

function parseHTML(html) {
  const $    = cheerio.load(html);
  const body = $('body').text();

  // Semaine
  const wm   = body.match(/[Ss]emaine\s+du\s+[\w\d\s]+(?:au|à|–|—)\s+[\w\d\s]+\d{4}/i);
  const week = wm ? clean(wm[0]) : '';

  // Découper le texte brut sur le mot PHARMACIE
  const chunks = body.split(/(?=PHARMACIE\s+[A-ZÉÈÊÀÙÇ])/i);
  const pharmacies = [];
  const seen = new Set();

  for (const chunk of chunks) {
    if (!/PHARMACIE\s+[A-ZÉÈÊÀÙÇ]/i.test(chunk)) continue;
    const p = extractBlock(chunk);
    if (p && !seen.has(p.nom)) {
      seen.add(p.nom);
      pharmacies.push(p);
    }
  }

  return { week, pharmacies };
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).end();
  }

  try {
    const response = await fetch(SOURCE, {
      headers: {
        'User-Agent':      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        'Accept':          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.5',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection':      'keep-alive',
        'Upgrade-Insecure-Requests': '1',
      },
      timeout: 20000,
    });

    if (!response.ok) {
      return res.status(502).json({ ok: false, error: `inam.tg a répondu HTTP ${response.status}` });
    }

    const html   = await response.text();
    const result = parseHTML(html);

    if (!result.pharmacies.length) {
      return res.status(502).json({
        ok: false,
        error: 'Aucune pharmacie trouvée — structure HTML peut-être différente',
        html_length: html.length,
        html_preview: html.substring(0, 500),
      });
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    return res.status(200).json({
      ok:         true,
      week:       result.week,
      source:     SOURCE,
      scraped_at: new Date().toISOString(),
      count:      result.pharmacies.length,
      pharmacies: result.pharmacies,
    });

  } catch (err) {
    return res.status(503).json({ ok: false, error: err.message });
  }
};
