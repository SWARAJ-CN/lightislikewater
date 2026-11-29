import {languages,translate} from './src/i18n/text.js';

// Inline only the loading caption so even the single-file edition paints in
// the right language while its embedded assets and application are parsing.
export function localizeFirstPaint(html) {
  const captions=Object.fromEntries(Object.values(languages).map(code=>[code,translate(code,'Opening the apartment…')]));
  return html.replace('<!--initial-language-->',()=>`<script>
    (() => {
      const names=${JSON.stringify(languages)}, captions=${JSON.stringify(captions)};
      let saved;
      try { saved=JSON.parse(localStorage.getItem('lumen.settings'))?.language; } catch {}
      const preferred=(navigator.languages?.length ? navigator.languages : [navigator.language || 'en']).map(tag=>tag.toLowerCase().split('-')[0]);
      const code=Object.hasOwn(names,saved)?names[saved]:preferred.find(tag=>Object.hasOwn(captions,tag)) || 'en';
      document.documentElement.lang=code;
      document.getElementById('initial-caption').textContent=captions[code];
    })();
  </script>`);
}
