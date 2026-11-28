const express = require("express");
const bcrypt = require('bcrypt');
const db = require('./database');
var session = require('express-session');
const app = express();
// Set EJS as view engine 
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: false }));
app.use(session({
    secret: "shushitsasupersecretsecret",
    resave: false,
    saveUninitialized: false,
    name: "ThisCookieSavesInfo",
    cookie: {
        httpOnly: true,
        sameSite: 'lax'
    }
}));

app.use((req, res, next) => {
    if (req.session.userId && req.session.username) {
        res.locals.username = req.session.username;
        res.locals.userId = req.session.userId;
        res.locals.isLoggedIn = true;
    }

    else {
        res.locals.isLoggedIn = false
    }

    next();
});

function isAuthenticated(req, res, next) {
    if (req.session.userId) {
        next();
    } else {
        res.redirect("/login");
    }
}

app.get('/', (req, res) => {
    const getThreadsQuery = db.prepare(`
        SELECT threadsTable.id AS thread_id,
               threadsTable.title,
               threadsTable.created_at,
               userTable.id AS user_id,
               userTable.username
        FROM threadsTable
        JOIN userTable ON threadsTable.user_id = userTable.id
        ORDER BY threadsTable.created_at ASC, threadsTable.id ASC
    `);

    const threads = getThreadsQuery.all();

    res.render("index",
        {
            title: "Forum Page",
            appName: "Hi, this is the Forum Page",
            message: "This is a ejs page alright visit /register to make an profile!",
            threads: threads
        });
});

// GET Register Route
app.get("/register", (req, res) => {
    if (req.session.userId) {
        res.redirect("/")
    }
    else {
        res.render("register", {
            title: "Dont' Have An profile? Sign up here!",
            message: "We encourage new users to sign up and join the fun!",
            error: null
        });
    }
});

// /POST Register Route
app.post("/register", (req, res) => {
    console.log("POST /register hit!");
    const username = req.body.username;
    const password = req.body.password;
    const trimmedUsername = username.trim();
    const trimmedPassword = password.trim();

    if (trimmedUsername === "" || trimmedPassword === "") {
        res.status(400).render('register', {
            title: "No Can Do! Your Missing Stuff!",
            message: "Please Fill Out All Fields!",
            error: "Please Fill All Fields In Order To Make An profile And try Again!"
        });
    }

    else if (trimmedUsername.length < 3 || trimmedUsername.length > 30) {
        res.status(400).render('register', {
            title: "Invalid username!",
            message: "The username provided isn't matched up to our requirements",
            error: "The username should be between 3 to 30 characters!"
        });
    }

    else if (trimmedPassword.length < 4 || trimmedPassword.length > 30) {
        res.status(400).render('register', {
            title: "Invalid password!",
            message: "The password provided isn't matched up to our requirements",
            error: "Your password should be between 3 to 30 characters!"
        });
    }

    else {
        const checkUserQuery = db.prepare('SELECT id FROM userTable WHERE username = ?');
        const existingUser = checkUserQuery.get(trimmedUsername);

        if (existingUser) {
            res.status(400).render('register', {
                title: "Can't Use That Username!",
                error: "Sorry! But that username is already in use!",
                message: "No Can Do! That Username Is In Use! Maybe Try Altering Some Things"
            });
        }
        else {
            const hashedPassword = bcrypt.hashSync(trimmedPassword, 10);

            const insertUser = db.prepare('INSERT INTO userTable (username, password_hash) VALUES (?, ?)');
            const result = insertUser.run(trimmedUsername, hashedPassword);

            req.session.userId = result.lastInsertRowid;
            req.session.username = trimmedUsername;

            res.redirect("/login");
        }
    }
});

// GET Login Route
app.get("/login", (req, res) => {
    if (req.session.userId) {
        res.redirect(
            "/profile"
        )
    }

    else {
        res.render("login", {
            title: "Welcome Back! Sign in here!",
            message: "We Welcome You back!",
            error: null
        })
    }
});

// POST Login Route
app.post("/login", (req, res) => {
    const username = req.body.username;
    const password = req.body.password;

    const trimmedUsername = username.trim();
    const trimmedPassword = password.trim();

    if (trimmedUsername === "" || trimmedPassword === "") {
        res.status(400).render('login', {
            title: "We Can't Accept Blank Fields!",
            message: "Make Sure You Fill Out Everything In The Login Fields!",
            error: "No Password Or Username Was Given!"
        });
    }
    else {
        const findUserQuery = db.prepare('SELECT id, username, password_hash FROM userTable WHERE username = ?');
        const user = findUserQuery.get(trimmedUsername);

        if (!user) {

            return res.status(400).render('login', {
                title: "Login Failed!",
                message: "We can't find ya! Try Again!",
                error: "Invalid username or password!!!"
            });
        }

        const passwordMatches = bcrypt.compareSync(trimmedPassword, user.password_hash);

        if (passwordMatches) {
            req.session.userId = user.id;
            req.session.username = user.username;
            res.redirect("/profile");
        }

        else {
            return res.status(400).render('login', {
                title: "Login Failed!",
                message: "We can't find ya! Try Again!",
                error: "Invalid username or password!!!"
            });
        }
    }
});

// GET profile Route
app.get("/profile", isAuthenticated, (req, res) => {
    if (!req.session.userId) {
        res.redirect("/login")
    }
    else {
        const getThreadsQuery = db.prepare(`
            SELECT id, title, body, created_at
            FROM threadsTable 
            WHERE user_id = ?
        `);
        const threads = getThreadsQuery.all(req.session.userId);

        const getRepliesQuery = db.prepare(`
            SELECT body, created_at, thread_id
            FROM repliesTable
            WHERE user_id = ?
        `);
        const replies = getRepliesQuery.all(req.session.userId);

        threads.forEach(thread => {
            thread.type = "thread";
        });

        replies.forEach(reply => {
            reply.type = "reply";
        });

        const allPosts = threads.concat(replies);

        allPosts.sort((a, b) => {
            if (a.created_at < b.created_at) return -1;
            if (a.created_at > b.created_at) return 1;
            return 0;
        });

        const getUserQuery = db.prepare('SELECT username, created_at FROM userTable WHERE id = ?');
        const user = getUserQuery.get(req.session.userId);

        res.render('profile', {
            title: "Here's Your profile!",
            message: "This Is Your profile! Just Relax And Hang Out Here!",
            posts: allPosts,
            user: user
        });
    }
});

// POST Logout
app.post("/logout", (req, res) => {
    req.session.destroy(error => {
        if (error) {
            return res.status(500).json({ message: "Logout failed!" });
        }
        res.redirect("/login")
    });
});


app.get('/threads/new', isAuthenticated, (req, res) => {
    res.render('newThread', {
        title: "It's Time To Make New Threads!",
        message: "Talk About Thing's You Like!",
    })
});

app.post('/threads', isAuthenticated, (req, res) => {
    const title = req.body.title;
    const body = req.body.body;

    const trimmedtitle = title.trim();
    const trimmedbody = body.trim();

    if (trimmedtitle === "" || trimmedbody === "") {
        res.status(400).render('newThread', {
            title: "This Shouldn't Be Empty!",
            message: "We Can't Accept This!",
            error: "Please Fill All Fields In Order To Make A Thread Post!"
        });
    }
    else if (trimmedtitle.length < 2 || trimmedtitle.length > 100) {
        res.status(400).render('newThread', {
            title: "Go Ahead Type More!",
            message: "Please See How Many Character Are Needed To Submit!",
            error: "All Thread Titles Must Be 2 to 100 Characters Long!"
        });
    }
    else if (trimmedbody.length < 10 || trimmedbody.length > 5000) {
        res.status(400).render('newThread', {
            title: "Why So Little?",
            message: "Come On! Go Ahead And Type More!",
            error: "All Threads Must Be 10 to 5000 Characters Long!"
        });
    }
    else {
        const userId = req.session.userId;
        const insertThread = db.prepare('INSERT INTO threadsTable (user_id, title, body) VALUES (?, ?, ?)');
        const result = insertThread.run(userId, trimmedtitle, trimmedbody);
        const threadId = result.lastInsertRowid;
        res.redirect(`/thread/${threadId}`)
    }
});

app.get('/thread/:id', (req, res) => {
    const threadId = req.params.id;

    const getThreadsQuery = db.prepare(`
        SELECT threadsTable.id AS thread_id,
               threadsTable.title,
               threadsTable.created_at,
               userTable.id AS user_id,
               userTable.username,
               threadsTable.body
        FROM threadsTable
        JOIN userTable ON threadsTable.user_id = userTable.id
       WHERE threadsTable.id = ?
    `);

    const thread = getThreadsQuery.get(threadId);

    if (!thread) {
        res.status(404).render('error', {
            title: "Thread ID Is Non-Existant!",
            message: "Sorry, No Thread Matches The ID you've given",
            error: "We Can't Find This Exact Thread ID, Try Again!"
        });
    }

    else {
        const replies = db.prepare(`
        SELECT repliesTable.body,
       repliesTable.created_at,
       userTable.username,
       userTable.id AS user_id
FROM repliesTable
JOIN userTable ON repliesTable.user_id = userTable.id
WHERE repliesTable.thread_id = ?
ORDER BY repliesTable.created_at ASC, repliesTable.id ASC`);
        const result = replies.all(threadId);

        res.render('thread', {
            title: "Here Is The Thread!",
            thread: thread,
            replies: result,
            message: "Here's The Thread"
        });
    }
});

app.post("/threads/:id/replies", isAuthenticated, (req, res) => {
    const threadId = req.params.id;

    const checkThreadQuery = db.prepare(`
    SELECT id FROM threadsTable WHERE id = ?
`);
    const thread = checkThreadQuery.get(threadId);

    if (!thread) {
        res.status(404).render('error', {
            title: "You Can't Reply Because This Thread Doesn't Exist!",
            message: "Sorry The Thread Your Replying Is Non-Existant",
            error: "Thread Does Not Exist"
        });
    }
    else {
        const body = req.body.body;
        const trimmedbody = body.trim();

        if (trimmedbody === "") {
            res.status(400).render('error', {
                title: "Reply's Can't Be Blank Silly!",
                message: "Make Sure Your Reply Isn't Empty",
                error: "Please Write Something For This Reply!"
            });
        }

        else if (trimmedbody.length < 10 || trimmedbody.length > 10000) {
            res.status(400).render('error', {
                title: "Short Reply Spotted!",
                message: "Your Reply Should Be Longer Then 10 Characters",
                error: "Your Reply Is Short, Try Writting More To Express Yourself More!"
            });
        }

        else {
            const userId = req.session.userId
            const insertReply = db.prepare(`
        INSERT INTO repliesTable (thread_id, user_id, body)
         VALUES (?, ?, ?)
         `)
            const result = insertReply.run(threadId, userId, trimmedbody);

            res.redirect(`/thread/${threadId}`);
        }
    }
});

app.get('/users/:id', (req, res) => {
    const userId = req.params.id;

    const getUserQuery = db.prepare('SELECT username, created_at FROM userTable WHERE id = ?');
    const user = getUserQuery.get(userId);

    if (!user) {
        res.status(404).render('error', {
            title: "User ID Is Non-Existant!",
            message: "Sorry, No User Matches The ID you've given",
            error: "We Can't Find This Exact User ID, Try Again!"
        });
    }

    else {
        const getThreadsQuery = db.prepare(`
    SELECT id, title, body, created_at
    FROM threadsTable 
    WHERE user_id = ?
`);
        const threads = getThreadsQuery.all(userId);

        const getRepliesQuery = db.prepare(`
    SELECT body, created_at, thread_id
    FROM repliesTable
    WHERE user_id = ?
`);
        const replies = getRepliesQuery.all(userId);

        threads.forEach(thread => {
            thread.type = "thread";
        });

        replies.forEach(reply => {
            reply.type = "reply";
        });

        const allPosts = threads.concat(replies);

        allPosts.sort((a, b) => {
            if (a.created_at < b.created_at) return -1;
            if (a.created_at > b.created_at) return 1;
            return 0;
        });

        res.render('profile', {
            title: "Here's Your profile!",
            message: "This Is Your profile! Just Relax And Hang Out Here!",
            posts: allPosts,
            user: user
        });
    }
});

const PORT = 4087; app.listen(PORT, function (err) {
    if (err) console.log("Error in server setup", err)
    console.log("Server listening on Port", PORT);
});