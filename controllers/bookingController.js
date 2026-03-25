const { v4: uuidv4 } = require('uuid');
const { readFile, findOne, findAll, appendRecord, updateRecord } = require('../utils/fileHandler');

// Check for date overlap
function hasOverlap(existingStart, existingEnd, newStart, newEnd) {
  return new Date(newStart) < new Date(existingEnd) && new Date(newEnd) > new Date(existingStart);
}

// CREATE BOOKING
exports.createBooking = async (req, res) => {
  try {
    const { workerId, startDate, endDate, notes } = req.body;
    if (!workerId || !startDate || !endDate) {
      return res.status(400).json({ success: false, message: 'workerId, startDate, endDate required' });
    }
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (isNaN(start) || isNaN(end)) {
      return res.status(400).json({ success: false, message: 'Invalid dates' });
    }
    if (start >= end) {
      return res.status(400).json({ success: false, message: 'endDate must be after startDate' });
    }
    if (start < new Date()) {
      return res.status(400).json({ success: false, message: 'Cannot book in the past' });
    }

    const worker = await findOne('workers.json', 'id', workerId);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker not found' });
    if (!worker.isAvailable) {
      return res.status(400).json({ success: false, message: 'Worker is not available' });
    }

    // Check booking overlap for this worker
    const allBookings = await readFile('bookings.json');
    const workerBookings = allBookings.filter(
      (b) => b.workerId === workerId && ['accepted', 'ongoing'].includes(b.status)
    );
    const conflicting = workerBookings.find((b) => hasOverlap(b.startDate, b.endDate, startDate, endDate));
    if (conflicting) {
      return res.status(400).json({ success: false, message: 'Worker is already booked for this period' });
    }

    const booking = {
      id: uuidv4(),
      userId: req.user.id,
      workerId,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      status: 'pending',
      notes: notes || '',
      totalAmount: worker.hourlyPrice * Math.ceil((end - start) / (1000 * 60 * 60)),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await appendRecord('bookings.json', booking);
    res.status(201).json({ success: true, data: booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET USER BOOKINGS
exports.getUserBookings = async (req, res) => {
  try {
    const bookings  = await findAll('bookings.json', { userId: req.user.id });
    const workers   = await readFile('workers.json');
    const users     = await readFile('users.json');
    const enriched  = bookings.map((b) => {
      const worker     = workers.find((w) => w.id === b.workerId);
      const workerUser = worker ? users.find((u) => u.id === worker.userId) : null;
      // Include all worker fields so Flutter gets isTransportWorker, category etc.
      const workerData = worker ? {
        id:               worker.id,
        userId:           worker.userId,
        name:             workerUser ? workerUser.name : 'Unknown',
        category:         worker.category      || '',
        skills:           worker.skills        || [],
        hourlyPrice:      worker.hourlyPrice   || 0,
        rating:           worker.rating        || 0,
        totalReviews:     worker.totalReviews  || 0,
        isTransportWorker: worker.isTransportWorker || false,
        isAvailable:      worker.isAvailable   !== false,
        profileImage:     workerUser ? workerUser.profileImage : '',
      } : null;
      return { ...b, worker: workerData };
    });
    res.json({ success: true, data: enriched.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET WORKER BOOKINGS
exports.getWorkerBookings = async (req, res) => {
  try {
    const worker = await findOne('workers.json', 'userId', req.user.id);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker profile not found' });
    const bookings = await findAll('bookings.json', { workerId: worker.id });
    const users = await readFile('users.json');
    const enriched = bookings.map((b) => {
      const user = users.find((u) => u.id === b.userId);
      return { ...b, user: user ? { id: user.id, name: user.name, email: user.email, phone: user.phone, profileImage: user.profileImage } : null };
    });
    res.json({ success: true, data: enriched.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET BOOKING BY ID
exports.getBookingById = async (req, res) => {
  try {
    const booking = await findOne('bookings.json', 'id', req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (booking.userId !== req.user.id) {
      const worker = await findOne('workers.json', 'userId', req.user.id);
      if (!worker || booking.workerId !== worker.id) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }
    }
    res.json({ success: true, data: booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// UPDATE BOOKING STATUS (worker accepts/rejects)
exports.updateBookingStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['accepted', 'rejected', 'ongoing', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    const booking = await findOne('bookings.json', 'id', req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    const worker = await findOne('workers.json', 'userId', req.user.id);
    const isWorker = worker && booking.workerId === worker.id;
    const isUser = booking.userId === req.user.id;

    if (!isWorker && !isUser) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    // Workers can: accepted, rejected, ongoing, completed
    // Users can: cancelled
    if (isUser && !['cancelled'].includes(status)) {
      return res.status(403).json({ success: false, message: 'Users can only cancel bookings' });
    }
    if (isWorker && !['accepted', 'rejected', 'ongoing', 'completed'].includes(status)) {
      return res.status(403).json({ success: false, message: 'Invalid status for worker' });
    }

    // If accepting, check for overlap one more time
    if (status === 'accepted') {
      const allBookings = await readFile('bookings.json');
      const conflicting = allBookings.find(
        (b) =>
          b.id !== booking.id &&
          b.workerId === booking.workerId &&
          ['accepted', 'ongoing'].includes(b.status) &&
          hasOverlap(b.startDate, b.endDate, booking.startDate, booking.endDate)
      );
      if (conflicting) {
        return res.status(400).json({ success: false, message: 'Conflicts with another accepted booking' });
      }
    }

    const updated = await updateRecord('bookings.json', booking.id, { status });
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET WORKER DASHBOARD STATS
exports.getWorkerStats = async (req, res) => {
  try {
    const worker = await findOne('workers.json', 'userId', req.user.id);
    if (!worker) return res.status(404).json({ success: false, message: 'Worker not found' });
    const bookings = await findAll('bookings.json', { workerId: worker.id });
    const stats = {
      total: bookings.length,
      pending: bookings.filter((b) => b.status === 'pending').length,
      accepted: bookings.filter((b) => b.status === 'accepted').length,
      ongoing: bookings.filter((b) => b.status === 'ongoing').length,
      completed: bookings.filter((b) => b.status === 'completed').length,
      rejected: bookings.filter((b) => b.status === 'rejected').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
      totalEarnings: bookings
        .filter((b) => b.status === 'completed')
        .reduce((sum, b) => sum + (b.totalAmount || 0), 0),
    };
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};