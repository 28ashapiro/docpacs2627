const path = require('path');
const sqlite3 = require('sqlite3')

const db = new sqlite3.Database(path.join(__dirname, 'data', 'forum.db'), (err) => {
    if(err) {
        console.error("Error opening database: ", err.message);
    }
});

//Create users table
db.run(`
    CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY key AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_HASH TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
`, (err) => {
    if (err) console.error('Error creating users table:', err.message);
});

//Create threads table
db.run(`
    CREATE TABLE IF NOT EXISTS threads (
    id INTEGER PRIMARY key AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
    )
`, (err) => {
    if (err) console.error('Error creating threads table:', err.message);
});
    
db.run(`
    CREATE TABLE IF NOT EXISTS replies (
    id INTEGER PRIMARY key AUTOINCREMENT,
    thread_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (thread_id) REFERENCES threads(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
    )
`, (err) => {
    if (err) console.error('Error creating replies table:', err.message);
});

module.exports = db;