const https = require('https');

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 8000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => body += c);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error('Parse error')); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
  });
}

exports.translate = async (req, res) => {
  const { text, targetLanguage, sourceLanguage = 'auto' } = req.body;
  if (!text?.trim() || !targetLanguage) {
    return res.json({ success: true, translatedText: text || '' });
  }
  const t = text.trim();
  const tgt = targetLanguage.split(/[-_]/)[0].toLowerCase();
  const src = sourceLanguage === 'auto' ? 'auto' : sourceLanguage.split(/[-_]/)[0].toLowerCase();

  if (src === tgt) return res.json({ success: true, translatedText: t });

  // Try Google Translate
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src}&tl=${tgt}&dt=t&q=${encodeURIComponent(t)}`;
    const data = await httpGet(url);
    const out  = (data[0] || []).map(s => s?.[0] ?? '').join('').trim();
    if (out && out.toLowerCase() !== t.toLowerCase()) {
      return res.json({ success: true, translatedText: out });
    }
  } catch (e) { console.warn('Google translate failed:', e.message); }

  // Fallback: MyMemory
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(t)}&langpair=${src}|${tgt}`;
    const data = await httpGet(url);
    const out  = (data?.responseData?.translatedText || '').trim();
    if (out && out !== 'NULL' && !out.startsWith('MYMEMORY WARNING')) {
      return res.json({ success: true, translatedText: out });
    }
  } catch (e) { console.warn('MyMemory failed:', e.message); }

  res.json({ success: true, translatedText: t });
};