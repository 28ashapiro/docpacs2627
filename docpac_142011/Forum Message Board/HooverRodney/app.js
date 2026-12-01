require('dotenv').config();
let express = require('express');
const app = express();
const session = require('express-session');
const bcrypt = require('bcrypt');
const db = require('./database.js');
const e = require('express');
const port = 3000;
const secret = process.env.SECRET;
app.set('view engine', 'ejs');

//Middleware
app.use(express.static('public')); //Static-File Middleware
app.use(express.urlencoded({ extended: false })); //URL-Encoding Middleware
app.use(session({ //Session Middleware
    secret: secret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: true
    }
}));

app.use((req, res, next) => {
    if (req.session.userId) {
        res.locals.currentUser = {
            id: req.session.userId,
            username: req.session.username
        };
    } else {
        res.locals.currentUser = null;
    }
    next();
});

app.get('/', (req, res) => {
    db.all(
        `SELECT 
            threads.id,
            threads.title,
            threads.created_at,
            users.id AS user_id,
            users.username
        FROM threads
        JOIN users ON threads.user_id = users.id
        ORDER BY threads.created_at ASC, threads.id ASC`,
        [],
        (err, threads) => {
            if (err) {
                return res.render('error', {
                    code: 500,
                    error: "Internal Server Error",
                    message: "The server failed to GET /threads/",
                    link: "/login",
                    linkText: "Return to login"
                });
            }
            else {
                res.render('index', {
                    threads: threads
                });
            }
        }
    );
});

app.get('/register', (req, res) => {
    res.render('register', {
        error: null
    });
});

app.post('/register', async (req, res) => {
    const username = req.body.username?.trim();
    const password = req.body.password;
    if (username.length <= 3 || username.length >= 20) {
        res.render('register', {
            error: "The submitted username doesn't meet the length requirements! Make sure you create a username between 3-20 characters!"
        });
    } else if (password.length < 8 || password.length >= 64) {
        res.render('register', {
            error: "The submitted username doesn't meet the length requirements! Make sure you create a password between 8-64 characters!"
        });
    } else {
        const saltRounds = 10;
        const password_hash = await bcrypt.hash(password, saltRounds);
        db.get('SELECT * FROM users WHERE username = ?', [username], (err, existingUser) => {
            if (err) {
                return res.render('register', {
                    error: "Database error"
                });
            }
            if (existingUser) {
                return res.render('register', {
                    error: "Username already taken!"
                });
            }
            // Insert new user
            db.run('INSERT INTO users (username, password_hash) VALUES (?, ?)',
                [username, password_hash], (err) => {
                    if (err) {
                        return res.render('register', {
                            error: "Error creating account"
                        });
                    }
                    res.redirect('/login');
                }
            );
        });
    }
});

app.get('/login', (req, res) => {
    res.render('login', {
        error: null
    })
});

app.post('/login', async (req, res) => {
    const username = req.body.username?.trim();
    const password = req.body.password;
    db.get('SELECT * FROM users WHERE username = ?', [username], (err, existingUser) => {
        if (err) {
            return res.render('error', {
                code: 500,
                error: "Internal Server Error",
                message: "Logout failed!",
                link: "/login",
                linkText: "Return to login page"
            });
        } else if (!existingUser) {
            return res.render('error', {
                code: 401,
                error: "Unauthorized",
                message: "Incorrect username or password!",
                link: "/login",
                linkText: "Return to login"
            });
        } else {
            bcrypt.compare(password, existingUser.password_HASH, (err, isMatch) => {
                if (err) {
                    console.error("Bcrypt error:", err);
                    return res.render('login', {
                        error: "An error occurred. Please try again later."
                    })
                } else if (isMatch === true) {
                    req.session.regenerate((err) => {
                        if (err) {
                            console.log("Session error");
                            return res.render('login', {
                                error: "Login failed. Please try again."
                            })
                        }
                        req.session.userId = existingUser.id;
                        req.session.username = existingUser.username;
                        res.redirect('/');
                    })
                } else if (isMatch === false) {
                    return res.render('login', {
                        error: "Incorrect username or password"
                    });
                }
            });
        }
    })
});

app.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.render('error', {
                code: 500,
                error: "Internal Server Error",
                message: "Logout failed. Please try again.",
                link: "/login",
                linkText: "Return to login"
            });
        }
        res.redirect('/');
    });
});

function isAuthenticated(req, res, next) {
    if (!req.session.userId || !req.session.username) {
        return res.redirect('/login');
    } else {
        next();
    }
}

app.get('/threads/new', isAuthenticated, (req, res) => {
    res.render('newThread');
});

app.post('/threads', isAuthenticated, (req, res) => {
    const threadTitle = req.body.threadTitle.trim();
    const threadBody = req.body.threadBody.trim();
    if (threadTitle == "" || threadBody == "") {
        return res.render('error', {
            code: 400,
            error: "Bad Request",
            message: "The thread fields were empty!",
            link: "/threads/new",
            linkText: "Create a new thread"
        });
    } else if (threadTitle.length > 64 || threadBody.length > 1024) {
        return res.render('error', {
            code: 400,
            error: "Bad Request",
            message: "The thread fields didn't meet the length requirements!",
            link: "/threads/new",
            linkText: "Create a new thread"
        });
    } else {
        const userId = req.session.userId;
        db.run('INSERT INTO threads (user_id, title, body) VALUES (?, ?, ?)',
            [userId, threadTitle, threadBody],
            function (err) {
                if (err) {
                    return res.render('error', {
                        code: 500,
                        error: "Internal Server Error",
                        message: "Failed to create thread. Please try again.",
                        link: "/login",
                        linkText: "Return to login"
                    });
                }
                const newThreadId = this.lastID;
                res.redirect(`/threads/${newThreadId}`);
            }
        );
    }
});

app.get('/threads/:id', (req, res) => {
    const threadId = req.params.id
    db.get(
        'SELECT threads.id, threads.title, threads.body, threads.created_at, users.id AS user_id, users.username FROM threads JOIN users ON threads.user_id = users.id WHERE threads.id = ?',
        [threadId],
        (err, thread) => {
            if (err) {
                return res.render('error', {
                    code: 500,
                    error: "Internal Server Error",
                    message: "Failed to retrieve thread. Please try again.",
                    link: "/",
                    linkText: "Return to homepage"
                });
            } else if (!thread) {
                return res.render('error', {
                    code: 404,
                    error: "Not Found",
                    message: "The thread you tried to access does not exist!",
                    link: "/",
                    linkText: "Return to homepage"
                });
            } else {
                db.all('SELECT replies.id, replies.body, replies.created_at, users.id AS user_id, users.username FROM replies JOIN users ON replies.user_id = users.id WHERE replies.thread_id = ? ORDER BY replies.created_at ASC, replies.id ASC',
                    [threadId],
                    (err, replies) => {
                        if (err) {
                            return res.render('error', {
                                code: 500,
                                error: "Internal Server Error",
                                message: "Failed to retrieve thread. Please try again.",
                                link: "/",
                                linkText: "Return to homepage"
                            });
                        } else {
                            res.render('thread', {
                                thread: thread,
                                replies: replies
                            });
                        }
                    }
                )
            }
        }
    );
});

app.post('/threads/:id/replies', isAuthenticated, (req, res) => {
    const threadId = req.params.id;
    const reply = req.body.reply?.trim();
    if (!reply || reply.length > 1024) {
        return res.render('error', {
            code: 400,
            error: "Bad Request",
            message: "The reply didn't meet the length requirements!",
            link: `/threads/${threadId}`,
            linkText: "Return to original thread"
        });
    } else {
        db.get(
            'SELECT threads.id FROM threads WHERE threads.id = ?',
            [threadId],
            (err, thread) => {
                if (err) {
                    return res.render('error', {
                        code: 500,
                        error: "Internal Server Error",
                        message: "Failed to retrieve thread. Please try again.",
                        link: "/",
                        linkText: "Return to homepage"
                    });
                } else if (!thread) {
                    return res.render('error', {
                        code: 404,
                        error: "Not Found",
                        message: "The thread you tried to reply to does not exist!",
                        link: "/",
                        linkText: "Return to homepage"
                    });
                } else {
                    const userId = req.session.userId;
                    db.run(
                        'INSERT INTO replies (thread_id, user_id, body) VALUES (?, ?, ?)',
                        [threadId, userId, reply],
                        (err) => {
                            if (err) {
                                return res.render('error', {
                                    code: 500,
                                    error: "Internal Server Error",
                                    message: "Failed to retrieve reply. Please try again.",
                                    link: "/",
                                    linkText: "Return to homepage"
                                });
                            } else {
                                res.redirect(`/threads/${threadId}`);
                            }
                        }
                    );
                }
            }
        );
    }
});

app.get('/users/:id', (req, res) => {
    const userId = req.params.id;

    db.get('SELECT users.id, users.username, users.created_at FROM users WHERE users.id = ?',
        [userId],
        (err, user) => {
            if (err) {
                return res.render('error', {
                    code: 500,
                    error: "Internal Server Error",
                    message: "Failed to retrieve user. Please try again.",
                    link: "/",
                    linkText: "Return to homepage"
                });
            } else if (!user) {
                return res.render('error', {
                    code: 404,
                    error: "Not Found",
                    message: "The user you tried to search for did not exist!",
                    link: "/",
                    linkText: "Return to homepage"
                });
            } else {
                db.all('SELECT threads.id, threads.title, threads.created_at, users.id AS user_id, users.username FROM threads JOIN users ON threads.user_id = users.id WHERE threads.user_id = ? ORDER BY threads.created_at ASC, threads.id ASC',
                    [userId],
                    (err, threads) => {
                        if (err) {
                            return res.render('error', {
                                code: 500,
                                error: "Internal Server Error",
                                message: "Failed to retrieve user threads information. Please try again.",
                                link: "/",
                                linkText: "Return to homepage"
                            });
                        } else {
                            db.all('SELECT replies.id, replies.body, replies.created_at, threads.id AS thread_id, threads.title AS thread_title FROM replies JOIN threads ON replies.thread_id = threads.id WHERE replies.user_id = ? ORDER BY replies.created_at ASC, replies.id ASC',
                                [userId],
                                (err, replies) => {
                                    if (err) {
                                        return res.render('error', {
                                            code: 500,
                                            error: "Internal Server Error",
                                            message: "Failed to retrieve user replies information. Please try again.",
                                            link: "/",
                                            linkText: "Return to homepage"
                                        });
                                    } else {
                                        threads.forEach(t => t.type = 'thread');
                                        replies.forEach(r => r.type = 'reply');
                                        const allPosts = [...threads, ...replies];
                                        
                                        allPosts.sort((a, b) => {
                                            return new Date(a.created_at) - new Date(b.created_at);
                                        });
                                        
                                        res.render('profile', {
                                            user: user,
                                            posts: allPosts
                                        });
                                    }
                                }
                            );
                        }
                    }
                )
            }
        }
    )
});

app.listen(port, () => {
    console.log(`Server is active on port: ${port}`);
});