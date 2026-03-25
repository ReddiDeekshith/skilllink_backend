require('dotenv').config();
const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const cors    = require('cors');
const routes  = require('./routes/index');
const setupSocket = require('./socket/socketHandler');
const axios = require('axios'); 
const app    = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: false,
  },
  // Allow both polling and websocket — browser needs polling to upgrade
  transports: ['polling', 'websocket'],
  pingTimeout:    60000,
  pingInterval:   25000,
  connectTimeout: 45000,
  maxHttpBufferSize: 5e6,
});

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/health', (_, res) =>
  res.json({ status: 'ok', service: 'SkillLink API', timestamp: new Date().toISOString() })
);

app.use('/api', routes);

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error' });
});

app.use((req, res) =>
  res.status(404).json({ success: false, message: 'Route not found' })
);

setupSocket(io);

const PORT = process.env.PORT || 3000;


server.listen(PORT, '0.0.0.0', () => {
  console.log(`
  ╔══════════════════════════════════════════════╗
  ║   SkillLink Backend running on port ${PORT}  ║
  ║   Open on all interfaces (0.0.0.0)           ║
  ║   Transports: polling + websocket            ║
  ╚══════════════════════════════════════════════╝
  `);

  // Call API every 5 minutes
  setInterval(async () => {
    try {
      const response = await axios.get('https://your-api-url.com/endpoint');

      console.log('API called successfully:', new Date().toLocaleTimeString());
      // console.log(response.data); // optional

    } catch (error) {
      console.error('Error calling API:', error.message);
    }
  }, 5 * 60 * 1000); // 5 minutes in milliseconds
});

module.exports = { app, server, io };