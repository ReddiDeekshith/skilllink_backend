const { v4: uuidv4 } = require('uuid');
const { readFile, writeFile, findOne, findAll, updateRecord, appendRecord } = require('../utils/fileHandler');

// GET ALL WORKERS (with filters)
exports.getWorkers = async (req, res) => {
  try {
    const { skill, category, location, minRating, search } = req.query;
    let workers = await readFile('workers.json');
    const users = await readFile('users.json');

    // Enrich workers with user info
    workers = workers.map((w) => {
      const user = users.find((u) => u.id === w.userId);
      return {
        ...w,
        name: user ? user.name : 'Unknown',
        email: user ? user.email : '',
        profileImage: user ? user.profileImage : '',
        userLocation: user ? user.location : null,
      };
    });

    if (skill) {
      workers = workers.filter((w) =>
        w.skills.some((s) => s.toLowerCase().includes(skill.toLowerCase()))
      );
    }
    if (category) {
      workers = workers.filter((w) =>
        w.category.toLowerCase().includes(category.toLowerCase())
      );
    }
    if (minRating) {
      workers = workers.filter((w) => w.rating >= parseFloat(minRating));
    }
    if (search) {
      const s = search.toLowerCase();
      workers = workers.filter(
        (w) =>
          w.name.toLowerCase().includes(s) ||
          w.skills.some((sk) => sk.toLowerCase().includes(s)) ||
          w.category.toLowerCase().includes(s) ||
          w.description.toLowerCase().includes(s)
      );
    }

    res.json({ success: true, data: workers });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET WORKER BY ID
exports.getWorkerById = async (req, res) => {
  try {
    const worker = await findOne('workers.json', 'id', req.params.id);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker not found' });
    const user = await findOne('users.json', 'id', worker.userId);
    const ratings = await findAll('ratings.json', { workerId: worker.id });
    res.json({
      success: true,
      data: {
        ...worker,
        name: user ? user.name : 'Unknown',
        email: user ? user.email : '',
        profileImage: user ? user.profileImage : '',
        reviews: ratings,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET TOP RATED WORKERS
exports.getTopRatedWorkers = async (req, res) => {
  try {
    const workers = await readFile('workers.json');
    const users = await readFile('users.json');
    const enriched = workers
      .map((w) => {
        const user = users.find((u) => u.id === w.userId);
        return { ...w, name: user ? user.name : 'Unknown', profileImage: user ? user.profileImage : '' };
      })
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 10);
    res.json({ success: true, data: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET RECOMMENDED WORKERS (by user location + rating)
exports.getRecommendedWorkers = async (req, res) => {
  try {
    const user = req.user;
    const workers = await readFile('workers.json');
    const users = await readFile('users.json');

    let enriched = workers
      .filter((w) => w.isAvailable && w.userId !== user.id)
      .map((w) => {
        const workerUser = users.find((u) => u.id === w.userId);
        let distance = 999;
        if (user.location && w.location && user.location.latitude && w.location.latitude) {
          distance = calcDistance(
            user.location.latitude,
            user.location.longitude,
            w.location.latitude,
            w.location.longitude
          );
        }
        return {
          ...w,
          name: workerUser ? workerUser.name : 'Unknown',
          profileImage: workerUser ? workerUser.profileImage : '',
          distance,
        };
      })
      .sort((a, b) => {
        const scoreA = a.rating * 0.6 + (1 / (a.distance + 1)) * 40;
        const scoreB = b.rating * 0.6 + (1 / (b.distance + 1)) * 40;
        return scoreB - scoreA;
      })
      .slice(0, 12);

    res.json({ success: true, data: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

function calcDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// UPDATE WORKER PROFILE
exports.updateWorkerProfile = async (req, res) => {
  try {
    const worker = await findOne('workers.json', 'userId', req.user.id);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker profile not found' });
    const { skills, category, description, hourlyPrice, location, isAvailable, isTransportWorker } = req.body;
    const updateData = {};
    if (skills) updateData.skills = Array.isArray(skills) ? skills : skills.split(',').map((s) => s.trim());
    if (category) updateData.category = category;
    if (description) updateData.description = description;
    if (hourlyPrice !== undefined) updateData.hourlyPrice = parseFloat(hourlyPrice);
    if (location) updateData.location = location;
    if (isAvailable !== undefined) updateData.isAvailable = isAvailable;
    if (isTransportWorker !== undefined) updateData.isTransportWorker = isTransportWorker;
    const updated = await updateRecord('workers.json', worker.id, updateData);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET MY WORKER PROFILE
exports.getMyWorkerProfile = async (req, res) => {
  try {
    const worker = await findOne('workers.json', 'userId', req.user.id);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker profile not found' });
    res.json({ success: true, data: worker });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// SUBMIT RATING
exports.submitRating = async (req, res) => {
  try {
    const { workerId, bookingId, rating, review } = req.body;
    if (!workerId || !rating) {
      return res.status(400).json({ success: false, message: 'workerId and rating required' });
    }
    const worker = await findOne('workers.json', 'id', workerId);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker not found' });

    // Check if already rated this booking
    const existing = await findOne('ratings.json', 'bookingId', bookingId);
    if (existing) return res.status(400).json({ success: false, message: 'Already rated this booking' });

    const ratingRecord = {
      id: uuidv4(),
      workerId,
      userId: req.user.id,
      bookingId,
      rating: Math.min(5, Math.max(1, parseFloat(rating))),
      review: review || '',
      createdAt: new Date().toISOString(),
    };
    await appendRecord('ratings.json', ratingRecord);

    // Recalculate worker rating
    const allRatings = await findAll('ratings.json', { workerId });
    const avgRating = allRatings.reduce((sum, r) => sum + r.rating, 0) / allRatings.length;
    await updateRecord('workers.json', workerId, {
      rating: Math.round(avgRating * 10) / 10,
      totalReviews: allRatings.length,
    });

    res.json({ success: true, data: ratingRecord });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET MY REVIEWS (worker sees own reviews)
exports.getMyReviews = async (req, res) => {
  try {
    const worker = await findOne('workers.json', 'userId', req.user.id);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker profile not found' });
    const ratings = await findAll('ratings.json', { workerId: worker.id });
    const users   = await readFile('users.json');
    const enriched = ratings.map(r => {
      const user = users.find(u => u.id === r.userId);
      return { ...r, userName: user ? user.name : 'User', userImage: user ? user.profileImage : '' };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ success: true, data: enriched, worker: { rating: worker.rating, totalReviews: worker.totalReviews } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
};
