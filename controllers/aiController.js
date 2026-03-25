const { v4: uuidv4 } = require('uuid');
const { readFile, appendRecord, findAll, findOne } = require('../utils/fileHandler');
const axios = require('axios');

// Built-in AI knowledge base for SkillLink
const knowledgeBase = {
  booking: `To book a worker on SkillLink:
1. Go to the Home screen and search or browse workers
2. Tap on a worker's profile to view their details, skills, and ratings
3. Tap "Book Worker" and select your start and end dates
4. Add any special notes or requirements
5. Submit the booking request
6. The worker will accept or reject your booking
7. Once accepted, the booking status changes to "Accepted"
8. The worker will update status to "Ongoing" when they start work
9. After completion, you can rate and review the worker`,

  tracking: `Live tracking on SkillLink works for Transport Workers:
1. When a transport worker accepts your booking, live tracking automatically activates
2. Open your booking and tap "Track Worker" to see their location on the map
3. The map uses OpenStreetMap and shows the worker's real-time GPS position
4. Location updates happen every few seconds via real-time connection
5. Tracking stops automatically when the booking is completed or cancelled`,

  chat: `Chat system in SkillLink:
1. Tap the chat icon on any worker's profile to start a conversation
2. Messages are delivered in real-time via WebSocket
3. You can see typing indicators when the other person is typing
4. Full message history is stored and accessible anytime
5. Access all your conversations from the Chat tab`,

  call: `Call system with translation:
1. Open a conversation and tap the call button
2. Both you and the worker select your preferred language
3. During the call, your speech is captured and converted to text
4. The text is translated to the other person's language
5. The translation is converted to speech for the other person to hear
6. Translated text also appears on screen`,

  worker: `Becoming a worker on SkillLink:
1. Go to Profile and tap "Become a Worker"
2. Fill in your skills, category, experience, hourly rate, and location
3. Indicate if you are a transport worker (for delivery/transport services)
4. Submit your application
5. A confirmation email will be sent to your registered email
6. Click the confirmation link in the email to activate your worker account
7. Your Worker Dashboard will become accessible`,

  rating: `Rating system:
1. After a booking is completed, you can rate the worker
2. Ratings are on a scale of 1-5 stars
3. You can also leave a text review
4. Worker ratings affect their visibility in recommendations
5. Top-rated workers appear prominently on the home screen`,

  payment: `Pricing on SkillLink:
1. Workers set their own hourly rate when creating their profile
2. Total cost is calculated as: Hourly Rate × Number of Hours booked
3. Payment details are shown when creating a booking`,
};

function buildContextualResponse(message, workers, bookings, userId) {
  const msg = message.toLowerCase();

  // Greeting
  if (msg.match(/^(hi|hello|hey|good morning|good evening|good afternoon)/)) {
    return `Hello! 👋 Welcome to SkillLink! I'm your AI assistant. I can help you:
• 🔍 Find and book skilled workers
• 📋 Understand how bookings work
• 🗺️ Learn about live tracking
• 💬 Use the chat and call features
• ⭐ Rate and review workers

What would you like help with today?`;
  }

  // How to book
  if (msg.includes('book') || msg.includes('hire') || msg.includes('booking')) {
    return knowledgeBase.booking;
  }

  // Tracking
  if (msg.includes('track') || msg.includes('location') || msg.includes('map') || msg.includes('gps')) {
    return knowledgeBase.tracking;
  }

  // Chat
  if (msg.includes('chat') || msg.includes('message') || msg.includes('talk')) {
    return knowledgeBase.chat;
  }

  // Call/translation
  if (msg.includes('call') || msg.includes('translat') || msg.includes('language') || msg.includes('voice')) {
    return knowledgeBase.call;
  }

  // Become worker
  if (msg.includes('become worker') || msg.includes('join as worker') || msg.includes('register as worker') || msg.includes('apply')) {
    return knowledgeBase.worker;
  }

  // Rating/review
  if (msg.includes('rat') || msg.includes('review') || msg.includes('feedback')) {
    return knowledgeBase.rating;
  }

  // Price/payment
  if (msg.includes('price') || msg.includes('cost') || msg.includes('payment') || msg.includes('pay') || msg.includes('fee')) {
    return knowledgeBase.payment;
  }

  // Best workers near me
  if (msg.includes('best worker') || msg.includes('near me') || msg.includes('recommend') || msg.includes('suggest')) {
    if (workers.length === 0) {
      return `Currently there are no workers registered. Be the first to join as a worker! 🚀\n\nTo find recommended workers, make sure your location is set on the Home screen. Workers near you with high ratings will appear in the "Recommended" section.`;
    }
    const topWorkers = workers
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 5)
      .map((w, i) => `${i + 1}. ${w.name || 'Worker'} - ${w.category} (⭐ ${w.rating || 0}/5) - ₹${w.hourlyPrice}/hr`)
      .join('\n');
    return `Here are some of our top-rated workers:\n\n${topWorkers}\n\n💡 Tip: Enable location on the Home screen to see workers closest to you in the "Recommended" section!`;
  }

  // How does SkillLink work
  if (msg.includes('how does') || msg.includes('what is skilllink') || msg.includes('how it works') || msg.includes('explain')) {
    return `SkillLink is a worker hiring platform that connects users with skilled professionals. Here's how it works:

🏠 **For Users:**
1. Register and set your location
2. Browse or search for skilled workers
3. Book a worker for specific dates
4. Chat and call workers with real-time translation
5. Track transport workers live on the map
6. Rate and review after completion

👷 **For Workers:**
1. Apply to become a worker from your profile
2. Set your skills, category, hourly rate, and availability
3. Accept or reject booking requests
4. Manage your jobs from the Worker Dashboard
5. Enable live tracking for transport work

What would you like to know more about?`;
  }

  // My bookings
  if (msg.includes('my booking') || msg.includes('booking status') || msg.includes('pending booking')) {
    const userBookings = bookings.filter((b) => b.userId === userId);
    if (userBookings.length === 0) {
      return `You don't have any bookings yet! 📋\n\nTo book your first worker:\n1. Go to Home screen\n2. Browse or search workers\n3. Tap on a worker and select "Book Worker"\n4. Choose your dates and submit`;
    }
    const statusCounts = userBookings.reduce((acc, b) => {
      acc[b.status] = (acc[b.status] || 0) + 1;
      return acc;
    }, {});
    const summary = Object.entries(statusCounts)
      .map(([s, c]) => `• ${s.charAt(0).toUpperCase() + s.slice(1)}: ${c}`)
      .join('\n');
    return `Here's your booking summary:\n\n${summary}\n\nYou can view all booking details in the "My Bookings" section. Need help with anything specific?`;
  }

  // Cancel booking
  if (msg.includes('cancel')) {
    return `To cancel a booking on SkillLink:
1. Go to "My Bookings" from the home screen
2. Tap on the booking you want to cancel
3. Tap the "Cancel Booking" button
4. Confirm the cancellation

⚠️ Note: You can only cancel bookings that are in "Pending" or "Accepted" status. Once a booking is "Ongoing" or "Completed", it cannot be cancelled.`;
  }

  // Default
  return `I'm here to help with SkillLink! Here are some things I can assist with:

🔍 **Finding Workers** - "Show me best workers near me"
📅 **Booking** - "How do I book a worker?"
🗺️ **Tracking** - "How does live tracking work?"
💬 **Chat & Calls** - "How do I call a worker?"
👷 **Become Worker** - "How do I become a worker?"
⭐ **Ratings** - "How does the rating system work?"
💰 **Pricing** - "How is pricing calculated?"

Just type your question and I'll help! 😊`;
}

// CHAT WITH AI
exports.chatWithAI = async (req, res) => {
  try {
    const { message, sessionId } = req.body;
    if (!message) {
      return res.status(400).json({ success: false, message: 'Message required' });
    }

    const sid = sessionId || uuidv4();
    const userId = req.user.id;

    // Load context
    const workers = await readFile('workers.json');
    const usersData = await readFile('users.json');
    const bookings = await readFile('bookings.json');

    // Enrich workers with names
    const enrichedWorkers = workers.map((w) => {
      const u = usersData.find((u) => u.id === w.userId);
      return { ...w, name: u ? u.name : 'Unknown' };
    });

    let aiResponse = '';

    // Try OpenAI if configured
    if (process.env.OPENAI_API_KEY) {
      try {
        const history = await findAll('aiChats.json', { sessionId: sid });
        const msgs = history.slice(-10).map((h) => [
          { role: 'user', content: h.message },
          { role: 'assistant', content: h.response },
        ]).flat();

        const systemPrompt = `You are SkillLink AI Assistant, an intelligent helper for the SkillLink worker hiring platform. 
You help users with: booking workers, tracking transport workers on map, using chat/call features, becoming a worker, ratings & reviews.
Current platform data:
- Total workers: ${workers.length}
- Top categories: ${[...new Set(workers.map((w) => w.category))].join(', ')}
- User's bookings: ${bookings.filter((b) => b.userId === userId).length}
Be helpful, concise, and always guide users to use the app features.`;

        const response = await axios.post(
          'https://api.openai.com/v1/chat/completions',
          {
            model: 'gpt-3.5-turbo',
            messages: [{ role: 'system', content: systemPrompt }, ...msgs, { role: 'user', content: message }],
            max_tokens: 500,
          },
          { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` } }
        );
        aiResponse = response.data.choices[0].message.content;
      } catch (err) {
        console.log('OpenAI error, using built-in:', err.message);
        aiResponse = buildContextualResponse(message, enrichedWorkers, bookings, userId);
      }
    } else {
      aiResponse = buildContextualResponse(message, enrichedWorkers, bookings, userId);
    }

    // Store conversation
    const chatRecord = {
      id: uuidv4(),
      sessionId: sid,
      userId,
      message,
      response: aiResponse,
      createdAt: new Date().toISOString(),
    };
    await appendRecord('aiChats.json', chatRecord);

    res.json({ success: true, data: { response: aiResponse, sessionId: sid } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET AI CHAT HISTORY
exports.getAIChatHistory = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const history = await findAll('aiChats.json', { sessionId });
    res.json({ success: true, data: history.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
