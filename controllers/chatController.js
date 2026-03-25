const { v4: uuidv4 } = require('uuid');
const { readFile, appendRecord, findAll } = require('../utils/fileHandler');

// Generate consistent conversationId from two user IDs
function getConversationId(userId1, userId2) {
  return [userId1, userId2].sort().join('_');
}

// GET CHAT HISTORY
exports.getChatHistory = async (req, res) => {
  try {
    const { userId } = req.params;
    const conversationId = getConversationId(req.user.id, userId);
    const messages = await readFile('messages.json');
    const conversation = messages
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    res.json({ success: true, data: conversation });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET ALL CONVERSATIONS FOR USER
exports.getConversations = async (req, res) => {
  try {
    const userId = req.user.id;
    const messages = await readFile('messages.json');
    const users = await readFile('users.json');
    
    // Find all unique conversations this user is in
    const conversationMap = {};
    messages.forEach((m) => {
      if (m.senderId === userId || m.receiverId === userId) {
        if (!conversationMap[m.conversationId] || new Date(m.createdAt) > new Date(conversationMap[m.conversationId].createdAt)) {
          conversationMap[m.conversationId] = m;
        }
      }
    });

    const conversations = Object.values(conversationMap).map((lastMsg) => {
      const otherId = lastMsg.senderId === userId ? lastMsg.receiverId : lastMsg.senderId;
      const otherUser = users.find((u) => u.id === otherId);
      const unread = messages.filter(
        (m) => m.conversationId === lastMsg.conversationId && m.receiverId === userId && m.status !== 'read'
      ).length;
      return {
        conversationId: lastMsg.conversationId,
        otherUser: otherUser
          ? { id: otherUser.id, name: otherUser.name, profileImage: otherUser.profileImage }
          : { id: otherId, name: 'Unknown' },
        lastMessage: lastMsg,
        unreadCount: unread,
      };
    });

    res.json({ success: true, data: conversations.sort((a, b) => new Date(b.lastMessage.createdAt) - new Date(a.lastMessage.createdAt)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// SEND MESSAGE (REST fallback - primary is socket)
exports.sendMessage = async (req, res) => {
  try {
    const { receiverId, content } = req.body;
    if (!receiverId || !content) {
      return res.status(400).json({ success: false, message: 'receiverId and content required' });
    }
    const message = {
      id: uuidv4(),
      conversationId: getConversationId(req.user.id, receiverId),
      senderId: req.user.id,
      receiverId,
      content,
      status: 'sent',
      createdAt: new Date().toISOString(),
    };
    await appendRecord('messages.json', message);
    res.status(201).json({ success: true, data: message });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = { ...exports, getConversationId };
