require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

const app = express();
app.use(cors({
  origin: (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()),
  credentials: true
}));
app.use(express.json());

let tiempos = []; // memoria: [{id,linea,estado,motivo,tsAbierto,tsCerrado,abiertoPor,cerradoPor}]

app.get('/', (_, res) => res.send('TM realtime OK'));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()),
    credentials: true
  }
});

function nowIso(){ return new Date().toISOString(); }
function uid(){ return Math.random().toString(36).slice(2,10); }

io.on('connection', (socket) => {
  const { token, linea = 'ELF-16', usuario = 'anon' } = socket.handshake.auth || {};
  if (!token || token !== process.env.AUTH_TOKEN) {
    socket.emit('tm:error', { message: 'No autorizado' });
    return socket.disconnect(true);
  }

  socket.join(linea);

  const recientes = tiempos
    .filter(t => t.linea === linea)
    .sort((a,b) => (b.tsAbierto || '').localeCompare(a.tsAbierto || ''))
    .slice(0,100);
  const abiertos = recientes.filter(t => t.estado === 'abierto');
  socket.emit('tm:init', { recientes, abiertos });

  socket.on('tm:abrir', (payload = {}) => {
    const t = {
      id: uid(),
      linea,
      estado: 'abierto',
      motivo: payload.motivo || 'Manual',
      tsAbierto: nowIso(),
      tsCerrado: null,
      abiertoPor: usuario,
      cerradoPor: null
    };
    tiempos.unshift(t);
    io.to(linea).emit('tm:actualizado', { item: t });
  });

  socket.on('tm:cerrar', () => {
    const idx = tiempos.findIndex(x => x.linea === linea && x.estado === 'abierto');
    if (idx === -1) return socket.emit('tm:error', { message: 'No hay TM abiertos' });
    const t = tiempos[idx];
    t.estado = 'cerrado';
    t.tsCerrado = nowIso();
    t.cerradoPor = usuario;
    io.to(linea).emit('tm:actualizado', { item: t });
  });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => console.log(`Socket.IO escuchando en :${PORT}`));
