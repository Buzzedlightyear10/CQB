const { packager } = require('@electron/packager');
(async () => {
  const [platform, arch] = [process.argv[2] || 'win32', process.argv[3] || 'x64'];
  const opts = { dir: '.', out: 'dist', overwrite: true, asar: false, prune: true, appVersion: '1.1.0', name: 'CQB Training', platform, arch,
    ignore: [/^\/dist/, /^\/pack\.js/, /^\/set-icon\.js/, /^\/icon\.(ico|icns)$/], electronVersion: require('electron/package.json').version };
  try { console.log('built', await packager(opts)); } catch (e) { console.log('FAIL', e.message.split('\n')[0]); }
})();
