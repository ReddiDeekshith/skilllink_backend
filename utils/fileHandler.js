const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Default empty structures for each file
const defaults = {
  'users.json': [],
  'workers.json': [],
  'bookings.json': [],
  'messages.json': [],
  'calls.json': [],
  'ratings.json': [],
  'locationTracking.json': [],
  'aiChats.json': [],
  'workerTokens.json': [],
};

// Initialize all JSON files if they don't exist
Object.entries(defaults).forEach(([file, defaultVal]) => {
  const filePath = path.join(DATA_DIR, file);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultVal, null, 2));
  }
});

// In-memory write locks per file
const locks = {};

function acquireLock(filename) {
  return new Promise((resolve) => {
    const check = () => {
      if (!locks[filename]) {
        locks[filename] = true;
        resolve();
      } else {
        setTimeout(check, 10);
      }
    };
    check();
  });
}

function releaseLock(filename) {
  locks[filename] = false;
}

// Read JSON file
async function readFile(filename) {
  const filePath = path.join(DATA_DIR, filename);
  try {
    if (!fs.existsSync(filePath)) {
      const defaultVal = defaults[filename] || [];
      await writeFile(filename, defaultVal);
      return defaultVal;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed;
  } catch (err) {
    console.error(`Error reading ${filename}:`, err.message);
    return defaults[filename] || [];
  }
}

// Write entire JSON file (safe atomic write)
async function writeFile(filename, data) {
  await acquireLock(filename);
  const filePath = path.join(DATA_DIR, filename);
  const tmpPath = filePath + '.tmp';
  try {
    const json = JSON.stringify(data, null, 2);
    fs.writeFileSync(tmpPath, json, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error(`Error writing ${filename}:`, err.message);
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    throw err;
  } finally {
    releaseLock(filename);
  }
}

// Update a single record by id
async function updateRecord(filename, id, updateData) {
  const data = await readFile(filename);
  const index = data.findIndex((item) => item.id === id);
  if (index === -1) return null;
  data[index] = { ...data[index], ...updateData, updatedAt: new Date().toISOString() };
  await writeFile(filename, data);
  return data[index];
}

// Append a new record
async function appendRecord(filename, record) {
  const data = await readFile(filename);
  data.push(record);
  await writeFile(filename, data);
  return record;
}

// Delete a record by id
async function deleteRecord(filename, id) {
  const data = await readFile(filename);
  const filtered = data.filter((item) => item.id !== id);
  if (filtered.length === data.length) return false;
  await writeFile(filename, filtered);
  return true;
}

// Find one record by field
async function findOne(filename, field, value) {
  const data = await readFile(filename);
  return data.find((item) => item[field] === value) || null;
}

// Find all records matching criteria
async function findAll(filename, criteria = {}) {
  const data = await readFile(filename);
  if (Object.keys(criteria).length === 0) return data;
  return data.filter((item) =>
    Object.entries(criteria).every(([key, val]) => item[key] === val)
  );
}

module.exports = {
  readFile,
  writeFile,
  updateRecord,
  appendRecord,
  deleteRecord,
  findOne,
  findAll,
};
