// Photo Notes PWA - Main Application

// DOM Elements
const cameraSection = document.getElementById('camera-section');
const cameraPreview = document.getElementById('camera-preview');
const photoCanvas = document.getElementById('photo-canvas');
const capturedPhoto = document.getElementById('captured-photo');
const startCameraBtn = document.getElementById('start-camera-btn');
const captureBtn = document.getElementById('capture-btn');
const clearPhotoBtn = document.getElementById('clear-photo-btn');
const cameraError = document.getElementById('camera-error');
const cameraFallback = document.getElementById('camera-fallback');
const noteForm = document.getElementById('note-form');
const noteText = document.getElementById('note-text');
const saveStatus = document.getElementById('save-status');
const notesContainer = document.getElementById('notes-container');
const onlineStatus = document.getElementById('online-status');
const notificationStatus = document.getElementById('notification-status');
const enableNotificationsBtn = document.getElementById('enable-notifications-btn');
const disableNotificationsBtn = document.getElementById('disable-notifications-btn');
const notificationPermission = document.getElementById('notification-permission');
const installSection = document.getElementById('install-section');
const installBtn = document.getElementById('install-btn');
const swStatus = document.getElementById('sw-status');

// State
let currentStream = null;
let capturedImageData = null;
let deferredPrompt = null;
let pushSubscription = null;

// IndexedDB for offline storage
const DB_NAME = 'PhotoNotesDB';
const DB_VERSION = 1;
const STORE_NAME = 'notes';

let db = null;

// Initialize IndexedDB
function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('synced', 'synced', { unique: false });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
  });
}

// IndexedDB operations
async function saveNoteToIndexedDB(note) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(note);
    request.onsuccess = () => resolve(note);
    request.onerror = () => reject(request.error);
  });
}

async function getAllNotesFromIndexedDB() {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function deleteNoteFromIndexedDB(id) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function getPendingNotes() {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const index = store.index('synced');
    const request = index.getAll(false);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Camera functionality with progressive enhancement
async function initCamera() {
  // Check if camera API is supported
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showCameraFallback('Camera API is not supported in your browser.');
    return;
  }

  startCameraBtn.onclick = function() { startCamera(); };
  captureBtn.onclick = function() { capturePhoto(); };
  clearPhotoBtn.onclick = function() { clearPhoto(); };
}

async function startCamera() {
  try {
    currentStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'environment',
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });

    cameraPreview.srcObject = currentStream;
    cameraPreview.style.display = 'block';
    capturedPhoto.style.display = 'none';
    startCameraBtn.textContent = 'Stop Camera';
    startCameraBtn.onclick = function() { stopCamera(); };
    captureBtn.disabled = false;
    cameraError.style.display = 'none';
  } catch (err) {
    handleCameraError(err);
  }
}

function stopCamera() {
  if (currentStream) {
    currentStream.getTracks().forEach(track => track.stop());
    currentStream = null;
  }
  cameraPreview.srcObject = null;
  cameraPreview.style.display = 'block';
  capturedPhoto.style.display = 'none';
  startCameraBtn.textContent = 'Start Camera';
  startCameraBtn.onclick = function() { startCamera(); };
  captureBtn.disabled = true;
}

function capturePhoto() {
  const context = photoCanvas.getContext('2d');
  photoCanvas.width = cameraPreview.videoWidth;
  photoCanvas.height = cameraPreview.videoHeight;
  context.drawImage(cameraPreview, 0, 0);

  capturedImageData = photoCanvas.toDataURL('image/jpeg', 0.8);
  capturedPhoto.src = capturedImageData;
  capturedPhoto.style.display = 'block';
  cameraPreview.style.display = 'none';
  clearPhotoBtn.style.display = 'inline-block';

  stopCamera();
}

function clearPhoto() {
  capturedImageData = null;
  capturedPhoto.style.display = 'none';
  capturedPhoto.src = '';
  cameraPreview.style.display = 'block';
  clearPhotoBtn.style.display = 'none';
}

function handleCameraError(err) {
  let message = 'Unable to access camera.';

  if (err.name === 'NotAllowedError') {
    message = 'Camera access denied. Please allow camera access in your browser settings.';
  } else if (err.name === 'NotFoundError') {
    message = 'No camera found on this device.';
  } else if (err.name === 'NotReadableError') {
    message = 'Camera is already in use by another application.';
  }

  showCameraFallback(message);
}

function showCameraFallback(message) {
  cameraError.textContent = message;
  cameraError.style.display = 'block';
  cameraFallback.style.display = 'block';
  startCameraBtn.disabled = true;
  captureBtn.disabled = true;
}

// Note management
async function handleNoteSubmit(event) {
  event.preventDefault();

  const text = noteText.value.trim();
  if (!text) return;

  const note = {
    id: Date.now().toString(),
    text: text,
    image: capturedImageData,
    timestamp: new Date().toISOString(),
    synced: false
  };

  // Save to IndexedDB first
  await saveNoteToIndexedDB(note);

  // Clear form
  noteText.value = '';
  clearPhoto();

  // Show status
  showSaveStatus('Note saved locally!', 'success');

  // Refresh notes list
  await renderNotes();

  // Try to sync
  if (navigator.onLine) {
    await syncNote(note);
  } else {
    // Register background sync
    await registerBackgroundSync();
  }
}

async function syncNote(note) {
  try {
    const response = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(note)
    });

    if (response.ok) {
      note.synced = true;
      await saveNoteToIndexedDB(note);
      await renderNotes();
      showSaveStatus('Note synced to server!', 'success');
    }
  } catch (err) {
    showSaveStatus('Will sync when online.', 'info');
    await registerBackgroundSync();
  }
}

async function registerBackgroundSync() {
  if ('serviceWorker' in navigator && 'SyncManager' in window) {
    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.sync.register('sync-notes');
    } catch (err) {
      // Background sync not supported or failed
    }
  }
}

async function deleteNote(id) {
  await deleteNoteFromIndexedDB(id);

  if (navigator.onLine) {
    try {
      await fetch(`/api/notes/${id}`, { method: 'DELETE' });
    } catch (err) {
      // Ignore errors for delete
    }
  }

  await renderNotes();
}

async function renderNotes() {
  const notes = await getAllNotesFromIndexedDB();

  if (notes.length === 0) {
    notesContainer.innerHTML = '<p class="empty-state">No notes yet. Create your first note above!</p>';
    return;
  }

  // Sort by timestamp descending
  notes.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  notesContainer.innerHTML = notes.map(note => `
    <div class="note-item ${note.synced ? '' : 'pending'}">
      ${note.image ? `<img src="${note.image}" alt="Note photo" class="note-image">` : ''}
      <p class="note-text">${escapeHtml(note.text)}</p>
      <div class="note-meta">
        <span>${formatDate(note.timestamp)}</span>
        <span class="note-status ${note.synced ? 'synced' : 'pending'}">
          ${note.synced ? 'Synced' : 'Pending'}
        </span>
        <button class="delete-btn" onclick="deleteNote('${note.id}')" title="Delete note">
          🗑️
        </button>
      </div>
    </div>
  `).join('');
}

function showSaveStatus(message, type) {
  saveStatus.textContent = message;
  saveStatus.className = `status-message ${type}-message`;
  saveStatus.style.display = 'block';
  setTimeout(() => {
    saveStatus.style.display = 'none';
  }, 3000);
}

// Push Notifications
async function initPushNotifications() {
  if (!('Notification' in window) || !('PushManager' in window)) {
    notificationPermission.textContent = 'Push notifications are not supported in your browser.';
    enableNotificationsBtn.disabled = true;
    return;
  }

  updateNotificationUI();

  enableNotificationsBtn.addEventListener('click', subscribeToPush);
  disableNotificationsBtn.addEventListener('click', unsubscribeFromPush);
}

async function subscribeToPush() {
  try {
    const permission = await Notification.requestPermission();

    if (permission !== 'granted') {
      notificationPermission.textContent = 'Notification permission denied.';
      return;
    }

    const registration = await navigator.serviceWorker.ready;

    // Get VAPID public key
    const response = await fetch('/api/vapid-public-key');
    const { publicKey } = await response.json();

    pushSubscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });

    // Send subscription to server
    await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pushSubscription)
    });

    updateNotificationUI();
    notificationPermission.textContent = 'Push notifications enabled!';
  } catch (err) {
    notificationPermission.textContent = 'Failed to enable notifications.';
  }
}

async function unsubscribeFromPush() {
  try {
    if (pushSubscription) {
      await pushSubscription.unsubscribe();

      await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: pushSubscription.endpoint })
      });

      pushSubscription = null;
    }

    updateNotificationUI();
    notificationPermission.textContent = 'Push notifications disabled.';
  } catch (err) {
    notificationPermission.textContent = 'Failed to disable notifications.';
  }
}

async function updateNotificationUI() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    pushSubscription = await registration.pushManager.getSubscription();

    if (pushSubscription) {
      enableNotificationsBtn.style.display = 'none';
      disableNotificationsBtn.style.display = 'inline-block';
      notificationStatus.textContent = 'Notifications On';
      notificationStatus.classList.add('notifications-on');
      notificationStatus.style.display = 'inline-block';
    } else {
      enableNotificationsBtn.style.display = 'inline-block';
      disableNotificationsBtn.style.display = 'none';
      notificationStatus.style.display = 'none';
    }
  } catch (err) {
    // Ignore errors
  }
}

// Install prompt
function initInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installSection.style.display = 'block';
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;

    if (outcome === 'accepted') {
      installSection.style.display = 'none';
    }
    deferredPrompt = null;
  });

  window.addEventListener('appinstalled', () => {
    installSection.style.display = 'none';
    deferredPrompt = null;
  });
}

// Online/Offline status
function initOnlineStatus() {
  updateOnlineStatus();

  window.addEventListener('online', async () => {
    updateOnlineStatus();
    // Try to sync pending notes when coming online
    await syncPendingNotes();
  });

  window.addEventListener('offline', () => {
    updateOnlineStatus();
  });
}

function updateOnlineStatus() {
  if (navigator.onLine) {
    onlineStatus.textContent = 'Online';
    onlineStatus.classList.remove('offline');
    onlineStatus.classList.add('online');
  } else {
    onlineStatus.textContent = 'Offline';
    onlineStatus.classList.remove('online');
    onlineStatus.classList.add('offline');
  }
}

async function syncPendingNotes() {
  try {
    const pendingNotes = await getPendingNotes();

    if (pendingNotes.length === 0) return;

    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: pendingNotes })
    });

    if (response.ok) {
      const { synced } = await response.json();

      for (const note of synced) {
        await saveNoteToIndexedDB({ ...note, synced: true });
      }

      await renderNotes();
    }
  } catch (err) {
    // Will try again later
  }
}

// Service Worker registration
async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      swStatus.textContent = 'Service Worker: Active';

      // Listen for messages from service worker
      navigator.serviceWorker.addEventListener('message', async (event) => {
        if (event.data.type === 'SYNC_COMPLETE') {
          await renderNotes();
        }
      });

      // Check for updates
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            // New version available
            swStatus.textContent = 'Service Worker: Update available - refresh to update';
          }
        });
      });
    } catch (err) {
      swStatus.textContent = 'Service Worker: Registration failed';
    }
  } else {
    swStatus.textContent = 'Service Worker: Not supported';
  }
}

// Utility functions
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(isoString) {
  const date = new Date(isoString);
  return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Make deleteNote available globally for onclick handlers
window.deleteNote = deleteNote;

// Initialize app
async function init() {
  try {
    await initDB();
    await registerServiceWorker();
    initCamera();
    initOnlineStatus();
    initPushNotifications();
    initInstallPrompt();

    noteForm.addEventListener('submit', handleNoteSubmit);

    await renderNotes();
  } catch (err) {
    // App initialization error
  }
}

// Start the app
init();
