// Balanceador mínimo para ejecutar las pruebas SIN Docker (equivalente al Nginx del despliegue):
// envía HTTP y WebSocket a la primera instancia disponible y conmuta a la siguiente si falla.
// Uso: node balanceador-local.mjs 8080 http://localhost:3001 http://localhost:3002
import http from 'node:http';
import net from 'node:net';
import httpProxy from 'http-proxy';

const [puerto = '8080', ...destinos] = process.argv.slice(2);
const proxy = httpProxy.createProxyServer({ ws: true });
proxy.on('error', () => {});

function disponible(destino) {
  const u = new URL(destino);
  return new Promise((res) => {
    const s = net.connect(Number(u.port), u.hostname, () => { s.end(); res(true); });
    s.on('error', () => res(false));
  });
}
async function elegir() {
  for (const d of destinos) if (await disponible(d)) return d;
  return null;
}

const servidor = http.createServer(async (req, res) => {
  const d = await elegir();
  if (!d) { res.writeHead(502); return res.end('Sin instancias disponibles'); }
  proxy.web(req, res, { target: d });
});
servidor.on('upgrade', async (req, socket, head) => {
  const d = await elegir();
  if (!d) return socket.destroy();
  proxy.ws(req, socket, head, { target: d });
});
servidor.listen(Number(puerto), () => console.log(`Balanceador local en :${puerto} → ${destinos.join(', ')}`));
