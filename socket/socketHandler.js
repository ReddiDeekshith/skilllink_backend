const { v4: uuidv4 } = require('uuid');
const jwt    = require('jsonwebtoken');
const https  = require('https');
const http   = require('http');
const { appendRecord, updateRecord, readFile, writeFile, findOne } = require('../utils/fileHandler');

const connectedUsers = new Map();
function convId(a, b) { return [a, b].sort().join('_'); }

// ── Normalise language code: "en-US" / "en_US" / "en" → "en" ────────────────
function normLang(code) {
  return (code || 'en').split(/[-_]/)[0].toLowerCase();
}

// ── HTTP/HTTPS GET helper (no axios needed) ──────────────────────────────────
function httpGet(url, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const lib     = url.startsWith('https') ? https : http;
    const req     = lib.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => body += c);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error('JSON parse failed: ' + body.slice(0, 100))); }
      });
    });
    req.on('error',   reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timeout')); });
  });
}

// ── TRANSLATE ────────────────────────────────────────────────────────────────
// Primary:  Google Translate unofficial (client=gtx) — free, no key, accurate
// Fallback: MyMemory free API
async function translate(text, srcCode, tgtCode) {
  const t = (text || '').trim();
  if (!t) return '';
  const s = normLang(srcCode);
  const d = normLang(tgtCode);
  if (s === d) return t;

  console.log(`🌐 [${s}→${d}] "${t.slice(0, 60)}"`);

  // ── Try Google Translate ─────────────────────────────────────────────────
  try {
    const url  = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${s}&tl=${d}&dt=t&q=${encodeURIComponent(t)}`;
    const data = await httpGet(url, 7000);
    // Response: [ [ ["translated","source",...], ... ], ... ]
    const out  = (data[0] || []).map(seg => seg?.[0] ?? '').join('').trim();
    if (out && out.toLowerCase() !== t.toLowerCase()) {
      console.log(`✅ Google [${s}→${d}]: "${out.slice(0, 80)}"`);
      return out;
    }
  } catch (e) {
    console.warn(`⚠️ Google failed: ${e.message}`);
  }

  // ── Fallback: MyMemory ───────────────────────────────────────────────────
  try {
    const url  = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(t)}&langpair=${s}|${d}`;
    const data = await httpGet(url, 7000);
    const out  = (data?.responseData?.translatedText || '').trim();
    if (out && out !== 'NULL' && !out.startsWith('MYMEMORY WARNING')) {
      console.log(`✅ MyMemory [${s}→${d}]: "${out.slice(0, 80)}"`);
      return out;
    }
  } catch (e) {
    console.warn(`⚠️ MyMemory failed: ${e.message}`);
  }

  console.warn(`❌ All translation failed — returning original`);
  return t;
}

// ── SOCKET SETUP ─────────────────────────────────────────────────────────────
module.exports = function setupSocket(io) {

  io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth.token || socket.handshake.query.token;
    console.log('🔑 Received token:', token ? `${token.substring(0, 20)}...` : 'NO TOKEN');
    if (!token) return next(new Error('No token'));

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    console.log('✅ Token verified, user:', decoded.id);
    const user = await findOne('users.json', 'id', decoded.id);
    if (!user) return next(new Error('User not found'));

    socket.userId = user.id;
    socket.userName = user.name;
    next();
  } catch (e) {
    console.error('❌ Auth failed:', e.message);
    next(new Error('Auth failed: ' + e.message));
  }
});

  io.on('connection', (socket) => {
    const userId = socket.userId;
    connectedUsers.set(userId, socket.id);
    socket.join(`user_${userId}`);
    io.emit('users_online', Array.from(connectedUsers.keys()));
    console.log(`✅ ${socket.userName} connected`);

    // ── CHAT ─────────────────────────────────────────────────────────────
    socket.on('join_conversation', ({ otherUserId }) => {
      socket.join(convId(userId, otherUserId));
    });

    socket.on('send_message', async ({ receiverId, content, tempId }) => {
      try {
        if (!receiverId || !content?.trim()) return;
        const cid = convId(userId, receiverId);
        const msg = { id: uuidv4(), conversationId: cid, senderId: userId, receiverId,
          content: content.trim(), status: 'sent', createdAt: new Date().toISOString() };
        await appendRecord('messages.json', msg);
        io.to(cid).emit('receive_message', { ...msg, tempId });
        io.to(`user_${receiverId}`).emit('receive_message', { ...msg, tempId });
        if (connectedUsers.has(receiverId)) {
          await updateRecord('messages.json', msg.id, { status: 'delivered' });
          io.to(`user_${userId}`).emit('message_status', { messageId: msg.id, status: 'delivered' });
        }
      } catch (e) { console.error('send_message:', e.message); }
    });

    socket.on('typing', ({ receiverId, isTyping }) =>
      socket.to(convId(userId, receiverId)).emit('user_typing', { userId, isTyping })
    );

    socket.on('mark_read', async ({ conversationId }) => {
      try {
        const msgs = await readFile('messages.json');
        const upd  = msgs.filter(m => m.conversationId === conversationId && m.receiverId === userId && m.status !== 'read');
        if (!upd.length) return;
        await writeFile('messages.json', msgs.map(m =>
          (m.conversationId === conversationId && m.receiverId === userId) ? { ...m, status: 'read' } : m
        ));
        upd.forEach(m => io.to(`user_${m.senderId}`).emit('message_status', { messageId: m.id, status: 'read' }));
      } catch (e) { console.error('mark_read:', e.message); }
    });

    // ── CALLS ─────────────────────────────────────────────────────────────
    socket.on('call_request', async ({ receiverId, callerLanguage = 'en', receiverLanguage = 'en' }) => {
      try {
        const callId = uuidv4();
        await appendRecord('calls.json', {
          id: callId, callerId: userId, callerName: socket.userName,
          receiverId, status: 'ringing', callerLanguage, receiverLanguage,
          createdAt: new Date().toISOString(),
        });
        io.to(`user_${receiverId}`).emit('incoming_call', {
          callId, callerId: userId, callerName: socket.userName,
          callerLanguage, receiverLanguage,
        });
        socket.emit('call_initiated', { callId });
        console.log(`📞 ${socket.userName}→${receiverId} [${callerLanguage}↔${receiverLanguage}]`);
      } catch (e) { console.error('call_request:', e.message); }
    });

    socket.on('call_accept', async ({ callId, receiverLanguage }) => {
      try {
        const call = await findOne('calls.json', 'id', callId);
        if (!call) return;
        const recvLang = receiverLanguage || call.receiverLanguage || 'en';
        await updateRecord('calls.json', callId, { status: 'active', startTime: new Date().toISOString(), receiverLanguage: recvLang });
        const room = `call_${callId}`;
        socket.join(room);
        // Caller: I speak callerLanguage, they speak recvLang
        io.to(`user_${call.callerId}`).emit('call_accepted', {
          callId, room, myLanguage: call.callerLanguage, theirLanguage: recvLang,
        });
        // Receiver: I speak recvLang, they speak callerLanguage
        socket.emit('join_call_room', {
          callId, room, myLanguage: recvLang, theirLanguage: call.callerLanguage,
        });
        console.log(`✅ Call active: caller=${call.callerLanguage} receiver=${recvLang}`);
      } catch (e) { console.error('call_accept:', e.message); }
    });

    socket.on('join_call', async ({ callId }) => {
      try {
        const room = `call_${callId}`;
        socket.join(room);
        socket.to(room).emit('peer_joined', { userId, userName: socket.userName });
        const call = await findOne('calls.json', 'id', callId);
        socket.emit('join_call_room', {
          callId, room,
          myLanguage:    call?.callerLanguage   || 'en',
          theirLanguage: call?.receiverLanguage || 'en',
        });
      } catch (e) {
        socket.emit('join_call_room', { callId, room: `call_${callId}`, myLanguage: 'en', theirLanguage: 'en' });
      }
    });

    socket.on('call_reject', async ({ callId }) => {
      try {
        const call = await findOne('calls.json', 'id', callId);
        if (!call) return;
        await updateRecord('calls.json', callId, { status: 'rejected', endTime: new Date().toISOString() });
        io.to(`user_${call.callerId}`).emit('call_rejected', { callId });
      } catch (e) { console.error('call_reject:', e.message); }
    });

    socket.on('call_end', async ({ callId }) => {
      try {
        await updateRecord('calls.json', callId, { status: 'ended', endTime: new Date().toISOString() });
        io.to(`call_${callId}`).emit('call_ended', { callId });
      } catch (e) { console.error('call_end:', e.message); }
    });

    // ── WebRTC signalling (for real voice call) ────────────────────────────
    // Offer: caller sends SDP offer to receiver
    socket.on('webrtc_offer', ({ callId, sdp }) => {
      console.log(`WebRTC offer from ${socket.userName} for call ${callId}`);
      socket.to(`call_${callId}`).emit('webrtc_offer', { callId, sdp, fromUserId: userId });
    });

    // Answer: receiver sends SDP answer back to caller
    socket.on('webrtc_answer', ({ callId, sdp }) => {
      console.log(`WebRTC answer from ${socket.userName} for call ${callId}`);
      socket.to(`call_${callId}`).emit('webrtc_answer', { callId, sdp, fromUserId: userId });
    });

    // ICE candidates — both sides exchange these
    socket.on('webrtc_ice', ({ callId, candidate }) => {
      socket.to(`call_${callId}`).emit('webrtc_ice', { callId, candidate, fromUserId: userId });
    });

    // ── SPEECH TRANSLATION ────────────────────────────────────────────────
    // Flutter sends: { callId, text, sourceLanguage, targetLanguage, targetUserId }
    socket.on('speech_text', async ({ callId, text, sourceLanguage, targetLanguage, targetUserId }) => {
      try {
        const t = (text || '').trim();
        if (!t) { console.warn('speech_text: empty text'); return; }
        if (!targetUserId) { console.warn('speech_text: missing targetUserId'); return; }

        const src = normLang(sourceLanguage || 'en');
        const tgt = normLang(targetLanguage || 'en');

        console.log(`🎙 "${t}" [${src}→${tgt}] to ${targetUserId}`);

        const translated = await translate(t, src, tgt);

        const payload = {
          callId,
          originalText:    t,
          translatedText:  translated,
          // ✅ speakInLanguage = targetLanguage (what the receiver speaks)
          speakInLanguage: tgt,
          fromUserId:      userId,
          fromUserName:    socket.userName,
          sourceLanguage:  src,
          targetLanguage:  tgt,
        };

        // Send to the other person
        io.to(`user_${targetUserId}`).emit('translated_speech', payload);
        // Echo to sender (so they see their bubble)
        socket.emit('my_speech_sent', payload);

        console.log(`📨 sent to ${targetUserId}: "${translated}"`);
      } catch (e) { console.error('speech_text error:', e.message); }
    });

    // ── LOCATION TRACKING ─────────────────────────────────────────────────
    socket.on('location_update', async ({ bookingId, latitude, longitude }) => {
      try {
        const booking = await findOne('bookings.json', 'id', bookingId);
        if (!booking) return;
        const worker = await findOne('workers.json', 'userId', userId);
        if (!worker || booking.workerId !== worker.id) return;
        const rec = { id: uuidv4(), bookingId, workerId: worker.id,
          latitude: parseFloat(latitude), longitude: parseFloat(longitude),
          timestamp: new Date().toISOString() };
        const all = await readFile('locationTracking.json');
        await writeFile('locationTracking.json', [
          ...all.filter(l => l.bookingId !== bookingId),
          ...all.filter(l => l.bookingId === bookingId).slice(-199), rec,
        ]);
        io.to(`user_${booking.userId}`).emit('worker_location', {
          bookingId, workerId: worker.id,
          latitude: rec.latitude, longitude: rec.longitude, timestamp: rec.timestamp,
        });
      } catch (e) { console.error('location_update:', e.message); }
    });

    socket.on('start_tracking', ({ bookingId }) => socket.join(`tracking_${bookingId}`));
    socket.on('stop_tracking', ({ bookingId }) => {
      socket.leave(`tracking_${bookingId}`);
      io.to(`tracking_${bookingId}`).emit('tracking_stopped', { bookingId });
    });

    socket.on('disconnect', (reason) => {
      connectedUsers.delete(userId);
      io.emit('users_online', Array.from(connectedUsers.keys()));
      console.log(`❌ ${socket.userName} — ${reason}`);
    });
  });
};