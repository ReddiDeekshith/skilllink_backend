const jwt = require('jsonwebtoken');
const { findOne } = require('../utils/fileHandler');

const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await findOne('users.json', 'id', decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
};

const workerMiddleware = async (req, res, next) => {
  await authMiddleware(req, res, async () => {
    if (req.user.workerStatus !== 'approved') {
      return res.status(403).json({ success: false, message: 'Worker access required' });
    }
    next();
  });
};

module.exports = { authMiddleware, workerMiddleware };
