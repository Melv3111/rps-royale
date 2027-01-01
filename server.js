const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const files = { '/': 'index.html', '/index.html': 'index.html', '/game.js': 'game.js', '/peerjs.min.js': 'peerjs.min.js' };

http.createServer((req, res) => {
  const file = files[req.url.split('?')[0]];
  if (!file) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': (file.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8' });
  fs.createReadStream(path.join(__dirname, file)).pipe(res);
}).listen(3000, '0.0.0.0', () => {
  console.log('On this PC:      http://localhost:3000');
  for (const n of Object.values(os.networkInterfaces()).flat())
    if (n.family === 'IPv4' && !n.internal) console.log('Same Wi-Fi:      http://' + n.address + ':3000');
});
