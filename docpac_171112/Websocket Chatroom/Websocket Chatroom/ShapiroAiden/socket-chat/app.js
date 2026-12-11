const express = require('express');
const session = require('express-session');
const dotenv = require('dotenv');
const path = require('path');
const db = require('./database');
const bcrypt = require('bcrypt');

const http = require('http');
const { Server } = require('socket.io');

dotenv.config({ quiet: true });

const app = express();
const PORT = process.env.PORT || 3000;

const server = http.createServer(app);
const io = new Server(server);

// View engine and static public folder
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

// Middleware
const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET || 'local-development-secret-change-before-deployment',
    resave: false,
    saveUninitialized: false
});

app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);

// Make the logged-in user available to EJS pages.
app.use((req, res, next) => {
    res.locals.currentUser = req.session.userId
        ? { id: req.session.userId, username: req.session.username }
        : null;

    res.locals.message = null;

    next();
});

// Protect pages that require a logged-in user.
function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.redirect('/login');
    }

    next();
}

// Reject unauthenticated Socket.IO connections.
io.use((socket, next) => {
    const userSession = socket.request.session;

    if (!userSession || !userSession.userId || !userSession.username) {
        return next(new Error('Unauthorized'));
    }

    socket.userId = userSession.userId;
    socket.username = userSession.username;

    next();
});

// Allowed chatrooms.
const allowedRooms = ['general', 'games', 'help'];

// Track active socket connections in each room.
const roomUsers = {
    general: new Map(),
    games: new Map(),
    help: new Map()
};

// Update the user list for one room.
function updateRoomUsers(roomName) {
    const users = Array.from(roomUsers[roomName].values());

    io.to(roomName).emit('roomUserList', users);
}

// Home page
app.get('/', (req, res) => {
    if (!req.session.userId) {
        return res.redirect('/register');
    }

    res.render('index', {
        title: 'Home',
        username: req.session.username
    });
});

// Login page
app.get('/login', (req, res) => {
    res.render('login', {
        title: 'Login'
    });
});

// Process login
app.post('/login', (req, res) => {
    const { username, password } = req.body;

    if (!username || username.trim() === '' || !password) {
        return res.render('login', {
            title: 'Login',
            message: 'Username and password are required.'
        });
    }

    const cleanUsername = username.trim();

    db.get(
        'SELECT * FROM users WHERE username = ?',
        [cleanUsername],
        (err, row) => {
            if (err) {
                console.error('Database error:', err);

                return res.render('login', {
                    title: 'Login',
                    message: 'An error occurred. Please try again.'
                });
            }

            if (!row) {
                return res.render('login', {
                    title: 'Login',
                    message: 'Invalid username or password.'
                });
            }

            bcrypt.compare(password, row.password_hash, (compareErr, match) => {
                if (compareErr || !match) {
                    return res.render('login', {
                        title: 'Login',
                        message: 'Invalid username or password.'
                    });
                }

                // Create a fresh session after successful login.
                req.session.regenerate((sessionErr) => {
                    if (sessionErr) {
                        console.error('Session error:', sessionErr);

                        return res.render('login', {
                            title: 'Login',
                            message: 'Could not start your session.'
                        });
                    }

                    req.session.userId = row.id;
                    req.session.username = row.username;

                    res.redirect('/chat');
                });
            });
        }
    );
});

// Registration page
app.get('/register', (req, res) => {
    res.render('register', {
        title: 'Register'
    });
});

// Process registration
app.post('/register', (req, res) => {
    const { username, password } = req.body;

    if (!username || username.trim() === '' || !password) {
        return res.render('register', {
            title: 'Register',
            message: 'Username and password are required.'
        });
    }

    const cleanUsername = username.trim();

    if (cleanUsername.length > 30) {
        return res.render('register', {
            title: 'Register',
            message: 'Username must be 30 characters or fewer.'
        });
    }

    if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
        return res.render('register', {
            title: 'Register',
            message: 'Password must be at least 8 characters and no more than 72 bytes.'
        });
    }

    db.get(
        'SELECT * FROM users WHERE username = ?',
        [cleanUsername],
        (err, row) => {
            if (err) {
                console.error('Database error:', err);

                return res.render('register', {
                    title: 'Register',
                    message: 'An error occurred. Please try again.'
                });
            }

            if (row) {
                return res.render('register', {
                    title: 'Register',
                    message: 'Username already exists. Please choose another.'
                });
            }

            bcrypt.hash(password, 10, (hashErr, passwordHash) => {
                if (hashErr) {
                    console.error('Password hashing error:', hashErr);

                    return res.render('register', {
                        title: 'Register',
                        message: 'Something went wrong.'
                    });
                }

                db.run(
                    'INSERT INTO users (username, password_hash) VALUES (?, ?)',
                    [cleanUsername, passwordHash],
                    function (insertErr) {
                        if (insertErr) {
                            console.error('Registration error:', insertErr);

                            return res.render('register', {
                                title: 'Register',
                                message: 'Could not create account.'
                            });
                        }

                        // Create a session for the newly registered user.
                        req.session.regenerate((sessionErr) => {
                            if (sessionErr) {
                                console.error('Session error:', sessionErr);

                                return res.redirect('/login');
                            }

                            req.session.userId = this.lastID;
                            req.session.username = cleanUsername;

                            res.redirect('/chat');
                        });
                    }
                );
            });
        }
    );
});

// Protected chat page
app.get('/chat', requireAuth, (req, res) => {
    res.render('chat', {
        title: 'Chat Room',
        username: req.session.username
    });
});

// Logout
app.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('Error destroying session:', err);
            return res.redirect('/chat');
        }
        res.clearCookie('connect.sid');
        res.redirect('/');
    });
});

// Socket.IO connection handler
io.on('connection', (socket) => {
    console.log(`${socket.username} connected (Socket ID: ${socket.id})`);
    socket.on('joinRoom', async (roomName) => {
        if (typeof roomName !== 'string' || !allowedRooms.includes(roomName)) {
            socket.emit('chatError', 'Invalid room.');
            return;
        }

        const previousRoom = socket.currentRoom;
        if (previousRoom === roomName) {
            socket.emit('roomJoined', roomName);
            return;
        }

        if (previousRoom) {
            await socket.leave(previousRoom);
            roomUsers[previousRoom].delete(socket.id);
            updateRoomUsers(previousRoom);
        }
        await socket.join(roomName);
        socket.currentRoom = roomName;
        roomUsers[roomName].set(socket.id, socket.username);
        updateRoomUsers(roomName);
        socket.emit('roomJoined', roomName);
    });

    // Receive and broadcast chat messages.
    socket.on('chatMessage', (message) => {
        if (!socket.currentRoom) {
            socket.emit('chatError', 'Join a room before sending messages.');
            return;
        }

        if (typeof message !== 'string') {
            return;
        }

        const cleanMessage = message.trim();
        if (cleanMessage === '' || cleanMessage.length > 500) {
            return;
        }

        const messageData = {
            username: socket.username,
            message: cleanMessage,
            room: socket.currentRoom
        };

        io.to(socket.currentRoom).emit('newMessage', messageData);
    });

    // Handle disconnected sockets.
    socket.on('disconnect', () => {
        const roomName = socket.currentRoom;
        if (roomName) {
            roomUsers[roomName].delete(socket.id);
            updateRoomUsers(roomName);
        }
        console.log(`${socket.username} disconnected (Socket ID: ${socket.id})`);
    });
});

// Handle missing pages.
app.use((req, res) => {
    res.status(404).render('error', {
        title: 'Page Not Found',
        message: 'The page you are looking for does not exist.'
    });
});

// Start the server.
server.listen(PORT, () => {
    console.log(`Running here bro: http://localhost:${PORT}`);
});