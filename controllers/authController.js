const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { readFile, writeFile, findOne, appendRecord, updateRecord } = require('../utils/fileHandler');

const genToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const safe = (u) => { const { password: _, ...rest } = u; return rest; };

// ─── REGISTER ─────────────────────────────────────────────────────────────────
exports.register = async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    if (!name || !email || !phone || !password)
      return res.status(400).json({ success: false, message: 'All fields required' });
    if (await findOne('users.json', 'email', email.toLowerCase()))
      return res.status(400).json({ success: false, message: 'Email already registered' });
    const user = {
      id: uuidv4(), name,
      email: email.toLowerCase(), phone,
      password: await bcrypt.hash(password, 12),
      profileImage: '',
      location: { latitude: 0, longitude: 0, address: '' },
      role: 'user', workerStatus: 'not_applied',
      createdAt: new Date().toISOString(),
    };
    await appendRecord('users.json', user);
    res.status(201).json({ success: true, data: { user: safe(user), token: genToken(user.id) } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

// ─── LOGIN ────────────────────────────────────────────────────────────────────
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ success: false, message: 'Email and password required' });
    const user = await findOne('users.json', 'email', email.toLowerCase());
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    res.json({ success: true, data: { user: safe(user), token: genToken(user.id) } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

// ─── GET PROFILE ──────────────────────────────────────────────────────────────
exports.getProfile = async (req, res) => {
  try {
    const fresh = await findOne('users.json', 'id', req.user.id);
    if (!fresh) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true, data: safe(fresh) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

// ─── UPDATE PROFILE ───────────────────────────────────────────────────────────
exports.updateProfile = async (req, res) => {
  try {
    const { name, phone, profileImage } = req.body;
    const upd = {};
    if (name)         upd.name         = name;
    if (phone)        upd.phone        = phone;
    if (profileImage) upd.profileImage = profileImage;
    const updated = await updateRecord('users.json', req.user.id, upd);
    res.json({ success: true, data: safe(updated) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

// ─── UPDATE LOCATION ──────────────────────────────────────────────────────────
exports.updateLocation = async (req, res) => {
  try {
    const { latitude, longitude, address } = req.body;
    const updated = await updateRecord('users.json', req.user.id, {
      location: { latitude, longitude, address: address || '' },
    });
    res.json({ success: true, data: safe(updated) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};

// ─── APPLY AS WORKER (NO EMAIL — instant approval) ────────────────────────────
exports.applyAsWorker = async (req, res) => {
  try {
    const user = await findOne('users.json', 'id', req.user.id);
    if (user.workerStatus === 'approved')
      return res.status(400).json({ success: false, message: 'You are already an approved worker.' });

    const { skills, category, experience, description, hourlyPrice, location, isTransportWorker } = req.body;
    if (!skills || !category || !description || !hourlyPrice)
      return res.status(400).json({ success: false, message: 'skills, category, description and hourlyPrice are required.' });

    const workerData = {
      id: uuidv4(),
      userId: user.id,
      phone: user.phone,
      skills: Array.isArray(skills)
        ? skills
        : skills.split(',').map(s => s.trim()).filter(Boolean),
      category,
      experience: experience || '',
      description,
      hourlyPrice: parseFloat(hourlyPrice),
      location: location || user.location,
      isTransportWorker: isTransportWorker === true || isTransportWorker === 'true',
      rating: 0, totalReviews: 0, isAvailable: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Upsert worker record
    const workers = await readFile('workers.json');
    const existing = workers.find(w => w.userId === user.id);
    if (existing) {
      await updateRecord('workers.json', existing.id, workerData);
    } else {
      await appendRecord('workers.json', workerData);
    }

    // Instantly approve user
    await updateRecord('users.json', user.id, { workerStatus: 'approved', role: 'worker' });

    // Return updated user
    const updatedUser = await findOne('users.json', 'id', user.id);
    console.log(`Worker approved instantly: ${user.email}`);

    res.json({
      success: true,
      message: '🎉 Congratulations! You are now a verified SkillLink Worker.',
      data: { user: safe(updatedUser), worker: workerData },
    });
  } catch (e) {
    console.error('applyAsWorker error:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
};
