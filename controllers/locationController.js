const { v4: uuidv4 } = require('uuid');
const { readFile, writeFile, findOne, appendRecord } = require('../utils/fileHandler');

// UPDATE WORKER LOCATION (called by socket, but REST fallback available)
exports.updateLocation = async (req, res) => {
  try {
    const { bookingId, latitude, longitude } = req.body;
    if (!bookingId || !latitude || !longitude) {
      return res.status(400).json({ success: false, message: 'bookingId, latitude, longitude required' });
    }
    const booking = await findOne('bookings.json', 'id', bookingId);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    const worker = await findOne('workers.json', 'userId', req.user.id);
    if (!worker || booking.workerId !== worker.id) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const locationRecord = {
      id: uuidv4(),
      bookingId,
      workerId: worker.id,
      latitude: parseFloat(latitude),
      longitude: parseFloat(longitude),
      timestamp: new Date().toISOString(),
    };

    // Keep only last 100 locations per booking (rolling window)
    const allLocations = await readFile('locationTracking.json');
    const bookingLocations = allLocations.filter((l) => l.bookingId === bookingId);
    const otherLocations = allLocations.filter((l) => l.bookingId !== bookingId);
    const updatedBookingLocations = [...bookingLocations.slice(-99), locationRecord];
    await writeFile('locationTracking.json', [...otherLocations, ...updatedBookingLocations]);

    res.json({ success: true, data: locationRecord });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET CURRENT WORKER LOCATION FOR BOOKING
exports.getWorkerLocation = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const allLocations   = await readFile('locationTracking.json');
    const bookingLocs    = allLocations.filter((l) => l.bookingId === bookingId);
    // Sort newest first, skip any invalid 0,0 coords
    const valid = bookingLocs
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .find(l =>
        l.latitude  && l.longitude &&
        !(l.latitude === 0 && l.longitude === 0) &&
        Math.abs(l.latitude)  <= 90  &&
        Math.abs(l.longitude) <= 180
      );
    res.json({ success: true, data: valid || null });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};