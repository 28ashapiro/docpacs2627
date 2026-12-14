const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dataPath = path.join(__dirname, 'data');

// Create the data folder if it doesn't exist.
if (!fs.existsSync(dataPath)) {
    fs.mkdirSync(dataPath, { recursive: true });
}

// Connect to the chat database.
const dbPath = path.join(dataPath, 'chat.db');

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('DATABASE ERROR: Could not open the database.', err.message);
        return;
    }

    console.log('Database connection ready.');
});

// Display database setup errors.
function reportSetupError(err) {
    if (err) {
        console.error('DATABASE SETUP ERROR:', err.message);
    }
}

// Create the required users table.
db.serialize(() => {
    db.run('PRAGMA foreign_keys = ON', reportSetupError);

    db.run(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, reportSetupError);
});

module.exports = db;