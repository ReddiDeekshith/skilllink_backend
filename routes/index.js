const express = require('express');
const router  = express.Router();
const authCtrl     = require('../controllers/authController');
const workerCtrl   = require('../controllers/workerController');
const bookingCtrl  = require('../controllers/bookingController');
const chatCtrl     = require('../controllers/chatController');
const aiCtrl       = require('../controllers/aiController');
const locationCtrl = require('../controllers/locationController');
const { translate } = require('../controllers/Translatecontroller');
const { authMiddleware, workerMiddleware } = require('../middlewares/auth');

// AUTH
router.post('/auth/register',      authCtrl.register);
router.post('/auth/login',         authCtrl.login);
router.get ('/auth/profile',       authMiddleware, authCtrl.getProfile);
router.put ('/auth/profile',       authMiddleware, authCtrl.updateProfile);
router.put ('/auth/location',      authMiddleware, authCtrl.updateLocation);
router.post('/auth/apply-worker',  authMiddleware, authCtrl.applyAsWorker);

// WORKERS
router.get ('/workers',                 workerCtrl.getWorkers);
router.get ('/workers/top-rated',       workerCtrl.getTopRatedWorkers);
router.get ('/workers/recommended',     authMiddleware, workerCtrl.getRecommendedWorkers);
router.get ('/workers/my-reviews', workerMiddleware, workerCtrl.getMyReviews);
router.get ('/workers/my-profile',      workerMiddleware, workerCtrl.getMyWorkerProfile);
router.put ('/workers/my-profile',      workerMiddleware, workerCtrl.updateWorkerProfile);
router.get ('/workers/:id',             workerCtrl.getWorkerById);
router.post('/workers/rating',          authMiddleware, workerCtrl.submitRating);

// BOOKINGS
router.post('/bookings',                authMiddleware, bookingCtrl.createBooking);
router.get ('/bookings/my',             authMiddleware, bookingCtrl.getUserBookings);
router.get ('/bookings/worker',         workerMiddleware, bookingCtrl.getWorkerBookings);
router.get ('/bookings/stats',          workerMiddleware, bookingCtrl.getWorkerStats);
router.get ('/bookings/:id',            authMiddleware, bookingCtrl.getBookingById);
router.put ('/bookings/:id/status',     authMiddleware, bookingCtrl.updateBookingStatus);

// CHAT
router.get ('/chat/conversations',      authMiddleware, chatCtrl.getConversations);
router.get ('/chat/history/:userId',    authMiddleware, chatCtrl.getChatHistory);
router.post('/chat/send',               authMiddleware, chatCtrl.sendMessage);

// AI
router.post('/ai/chat',                 authMiddleware, aiCtrl.chatWithAI);
router.get ('/ai/history/:sessionId',   authMiddleware, aiCtrl.getAIChatHistory);

// LOCATION
router.post('/location/update',         workerMiddleware, locationCtrl.updateLocation);
router.get ('/location/:bookingId',     authMiddleware, locationCtrl.getWorkerLocation);

// Translation
router.post('/translate', translate);

module.exports = router;