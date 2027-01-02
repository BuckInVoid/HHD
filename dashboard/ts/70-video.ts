// Speler weghalen bij dichtklappen: zo stopt het geluid. loading=lazy: pas iets bij Google ophalen als je naar beneden scrolt.
let VIDEOS: Video[] = [];
function drawVideos() {
  const c = $('vcard');
  c.hidden = !VIDEOS.length;
  $('videos').replaceChildren(
    ...(c.open ? VIDEOS : []).map((v) => {
      const u = `https://drive.google.com/file/d/${v.id}/`;
      return el(
        'div',
        {},
        el('p', {}, v.title),
        el('iframe', { loading: 'lazy', src: u + 'preview', title: v.title, allow: 'autoplay; fullscreen', allowFullscreen: true }),
        el('a', { href: u + 'view', target: '_blank', rel: 'noopener noreferrer' }, 'Speelt hij niet af? Open in Google Drive'),
      );
    }),
  );
}
// Alleen opnieuw tekenen als de lijst echt anders is, anders stopt een lopende video bij elke verversing.
function setVideos(list: Video[]) {
  if (JSON.stringify(list) === JSON.stringify(VIDEOS)) return;
  VIDEOS = list;
  drawVideos();
}
$('vcard').addEventListener('toggle', () => {
  if ($('vcard').open !== !!$('videos').firstChild) drawVideos();
});
