/* global api, DOMParser */
// ODH custom dictionary: Cambridge EN–VI. Personal, on-demand lookup only. Revision 2.
class envi_CambridgeImmersion {
  constructor(options = {}) { this.setOptions(options); }
  async displayName() { return 'Cambridge EN–VI (Immersion)'; }
  setOptions(options = {}) {
    const n = Number(options.maxexample ?? 1);
    this.maxExamples = Number.isFinite(n) ? Math.max(0, Math.min(2, Math.floor(n))) : 1;
  }
  async findTerm(input) {
    const word = String(input ?? '').trim().replace(/\s+/g, ' ');
    if (!word || word.length > 120) return [];
    const url = `https://dictionary.cambridge.org/search/english-vietnamese/direct/?q=${encodeURIComponent(word)}`;
    try {
      const html = await api.fetch(url);
      if (typeof html !== 'string' || !html) {
        console.warn('[Cambridge Immersion EN-VI r2] No response from Cambridge (possible timeout or access restriction).');
        return [];
      }
      const doc = new DOMParser().parseFromString(html, 'text/html');
      if (doc.querySelector('#challenge-form, #cf-challenge-running, #cf-turnstile-wrapper') ||
          /just a moment|security verification|attention required|access denied/i.test(doc.title)) {
        console.warn('[Cambridge Immersion EN-VI r2] Cambridge returned a verification or access-denied page.');
        return [];
      }
      const notes = this.parse(doc, word);
      if (!notes.length) console.warn('[Cambridge Immersion EN-VI r2] No matching entry in Cambridge response.');
      return notes;
    } catch (error) {
      console.warn('[Cambridge Immersion EN-VI r2] Script error:', error?.name || 'Error');
      return [];
    }
  }
  parse(doc, word) {
    const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim();
    const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const audio = (entry, region) => {
      const node = entry.querySelector(`.${region} source[type="audio/mpeg"], .${region} source[src$=".mp3"], .${region} [data-src-mp3]`);
      const src = node?.getAttribute('src') || node?.getAttribute('data-src-mp3');
      if (!src) return '';
      try {
        const u = new URL(src, 'https://dictionary.cambridge.org');
        return u.protocol === 'https:' && u.hostname === 'dictionary.cambridge.org' ? u.href : '';
      } catch (_) { return ''; }
    };
    const entries = [...doc.querySelectorAll('.dictionary .entry-body__el')];
    if (!entries.length) entries.push(...doc.querySelectorAll('.dictionary .di-body'));
    if (!entries.length) entries.push(...doc.querySelectorAll('.dictionary .entry-body, .dictionary .entry'));
    if (!entries.length) return [];
    const result = [], seen = new Set();
    const vi = true;
    for (const entry of entries) {
      // In the bilingual dictionary the headword and IPA are siblings of the definition body.
      const headerScope = entry.matches('.di-body') ? entry.parentElement : entry;
      const expression = text(headerScope.querySelector('.headword, .hw, .dhw, .di-title')) || word;
      const pos = text(headerScope.querySelector('.posgram, .pos.dpos, .dpos'));
      const uk = text(headerScope.querySelector('.uk .ipa, .uk .dipa'));
      const us = text(headerScope.querySelector('.us .ipa, .us .dipa'));
      const ipa = text(headerScope.querySelector('.pron .ipa, .pron, .ipa, .dipa'));
      const reading = [uk && `UK ${uk}`, us && `US ${us}`].filter(Boolean).join(' · ') || ipa;
      const definitions = [];
      const senses = [...entry.querySelectorAll('.def-block, .ddef_block')];
      if (!senses.length) senses.push(...entry.querySelectorAll('.sense, .sense-block, .dsense'));
      for (const sense of senses) {
        const en = text(sense.querySelector('.def-head .def, .ddef_h .ddef_d, .def.ddef_d, .def, .ddef_d'));
        const translations = [...sense.querySelectorAll('.trans, .dtrans')]
          .filter(node => !node.closest('.examp, .dexamp, .example, .eg'))
          .map(text).filter(Boolean);
        const tr = [...new Set(translations)].join('; ');
        if (vi ? !tr : !en) continue;
        const key = `${expression}|${pos}|${en}|${vi ? tr : ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const definition = vi ? `<strong>${esc(tr)}</strong>${en ? `<div>${esc(en)}</div>` : ''}` : esc(en);
        const examples = [...sense.querySelectorAll('.examp .eg, .dexamp .deg, .example .eg')]
          .map(text).filter(Boolean).slice(0, this.maxExamples);
        definitions.push(`${pos ? `<span class="imm-pos">${esc(pos)}</span> ` : ''}${definition}${examples.length ? `<ul class="imm-eg">${examples.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`);
        if (definitions.length === 5) break;
      }
      if (!definitions.length) continue;
      const audios = [audio(headerScope, 'uk'), audio(headerScope, 'us')];
      result.push({
        css: '<style>.imm-pos{font-size:.85em;font-weight:bold;color:#475569}.imm-eg{margin:4px 0 6px;padding-left:20px;font-size:.9em}</style>',
        expression, reading, extrainfo: pos, definitions,
        ...(audios.some(Boolean) ? {audios} : {})
      });
      if (result.length === 3) break;
    }
    return result;
  }
}
