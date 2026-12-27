// Picture upload for the setup page: the browser shrinks the picture first, the server checks size and content again.
(function () {
  var MAX_BYTES = 1400 * 1024;
  // opts: { maxW, maxH, png: keep transparency (logos) }  cb(error, pictureId)
  function upload(file, opts, cb) {
    opts = opts || {};
    if (!file) return cb('No file');
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return cb('Choose a PNG, JPEG or WebP picture');
    var img = new Image(), url = URL.createObjectURL(file);
    img.onerror = function () { URL.revokeObjectURL(url); cb('The picture could not be read'); };
    img.onload = function () {
      var k = Math.min(1, (opts.maxW || 1600) / img.width, (opts.maxH || 1200) / img.height);
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      var type = opts.png ? 'image/png' : 'image/jpeg', q = 0.85;
      (function attempt() {
        c.toBlob(function (b) {
          if (!b) return cb('The picture could not be converted');
          if (b.size > MAX_BYTES && !opts.png && q > 0.4) { q -= 0.15; return attempt(); }
          if (b.size > MAX_BYTES) return cb('The picture is too large even after shrinking');
          fetch('/api/media', { method: 'POST', headers: { 'Content-Type': b.type }, body: b, credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (r) { if (r && r.success) cb(null, r.id); else cb((r && r.error) || 'Upload failed'); })
            .catch(function (e) { cb(e.message); });
        }, type, q);
      })();
    };
    img.src = url;
  }
  window.EbsMedia = { upload: upload };
})();
