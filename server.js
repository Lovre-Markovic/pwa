const express = require('express');
const webpush = require('web-push');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// VAPID keys for push notifications
const VAPID_PUBLIC_KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const VAPID_PRIVATE_KEY = 'UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls';

webpush.setVapidDetails(
  'mailto:admin@photonotes.app',
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Store subscriptions in memory (in production, use a database)
let subscriptions = [];

// Store notes (in production, use a database)
let notes = [];

// Get VAPID public key
app.get('/api/vapid-public-key', (req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

// Subscribe to push notifications
app.post('/api/subscribe', (req, res) => {
  const subscription = req.body;

  // Check if subscription already exists
  const exists = subscriptions.some(
    sub => sub.endpoint === subscription.endpoint
  );

  if (!exists) {
    subscriptions.push(subscription);
  }

  res.status(201).json({ message: 'Subscription added' });
});

// Unsubscribe from push notifications
app.post('/api/unsubscribe', (req, res) => {
  const { endpoint } = req.body;
  subscriptions = subscriptions.filter(sub => sub.endpoint !== endpoint);
  res.json({ message: 'Subscription removed' });
});

// Get all notes
app.get('/api/notes', (req, res) => {
  res.json(notes);
});

// Add a new note (also used by background sync)
app.post('/api/notes', async (req, res) => {
  const note = {
    id: Date.now().toString(),
    text: req.body.text,
    image: req.body.image || null,
    timestamp: new Date().toISOString(),
    synced: true
  };

  notes.push(note);

  // Send push notification to all subscribers
  const payload = JSON.stringify({
    title: 'Note Synced!',
    body: `Your note "${note.text.substring(0, 30)}${note.text.length > 30 ? '...' : ''}" has been saved.`,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-72.png',
    data: { noteId: note.id }
  });

  // Send notification to all subscribed clients
  const sendPromises = subscriptions.map(subscription => {
    return webpush.sendNotification(subscription, payload)
      .catch(err => {
        if (err.statusCode === 404 || err.statusCode === 410) {
          // Subscription expired or invalid, remove it
          subscriptions = subscriptions.filter(
            sub => sub.endpoint !== subscription.endpoint
          );
        }
      });
  });

  await Promise.all(sendPromises);

  res.status(201).json(note);
});

// Delete a note
app.delete('/api/notes/:id', (req, res) => {
  const { id } = req.params;
  notes = notes.filter(note => note.id !== id);
  res.json({ message: 'Note deleted' });
});

// Sync endpoint for background sync
app.post('/api/sync', async (req, res) => {
  const { notes: syncNotes } = req.body;

  if (!syncNotes || !Array.isArray(syncNotes)) {
    return res.status(400).json({ error: 'Invalid sync data' });
  }

  const syncedNotes = [];

  for (const note of syncNotes) {
    const newNote = {
      id: note.id || Date.now().toString(),
      text: note.text,
      image: note.image || null,
      timestamp: note.timestamp || new Date().toISOString(),
      synced: true
    };

    // Check if note already exists
    const existingIndex = notes.findIndex(n => n.id === newNote.id);
    if (existingIndex === -1) {
      notes.push(newNote);
    } else {
      notes[existingIndex] = newNote;
    }

    syncedNotes.push(newNote);
  }

  // Send push notification about sync completion
  if (syncedNotes.length > 0) {
    const payload = JSON.stringify({
      title: 'Sync Complete!',
      body: `${syncedNotes.length} note(s) have been synchronized.`,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-72.png',
      tag: 'sync-notification'
    });

    const sendPromises = subscriptions.map(subscription => {
      return webpush.sendNotification(subscription, payload)
        .catch(err => {
          if (err.statusCode === 404 || err.statusCode === 410) {
            subscriptions = subscriptions.filter(
              sub => sub.endpoint !== subscription.endpoint
            );
          }
        });
    });

    await Promise.all(sendPromises);
  }

  res.json({ synced: syncedNotes });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
