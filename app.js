// Core Module
const path = require('path');
const os = require('os');

require('dotenv').config();

// External Module
const express = require('express');
const session = require('express-session');
const MongoDBStore = require('connect-mongodb-session')(session);
const { default: mongoose } = require('mongoose');
const multer = require('multer');
const DB_PATH = process.env.DB_PATH;

//Local Module
const storeRouter = require("./routes/storeRouter")
const hostRouter = require("./routes/hostRouter")
const authRouter = require("./routes/authRouter")
const rootDir = require("./utils/pathUtil");
const errorsController = require("./controllers/errors");

const app = express();

app.set('view engine', 'ejs');
app.set('views', 'views');

const store = new MongoDBStore({
  uri: DB_PATH,
  collection: 'sessions'
});

const randomString = (length) => {
  const characters = 'abcdefghijklmnopqrstuvwxyz';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * characters.length));
  }
  return result;
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, process.env.VERCEL ? os.tmpdir() : "uploads/");
  },
  filename: (req, file, cb) => {
    cb(null, randomString(10) + '-' + file.originalname);
  }
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype === 'image/png' || file.mimetype === 'image/jpg' || file.mimetype === 'image/jpeg') {
    cb(null, true);
  } else {
    cb(null, false);
  }
}

const multerOptions = {
  storage, fileFilter
};

// Increase body size limits to handle base64 images for description generation
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));
// Multer middleware removed - file uploads are now handled in specific routes
app.use(express.static(path.join(__dirname, 'public')))
app.use("/uploads", express.static(path.join(rootDir, 'uploads')))
app.use("/host/uploads", express.static(path.join(rootDir, 'uploads')))
app.use("/homes/uploads", express.static(path.join(rootDir, 'uploads')))

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: true,
}));

app.use((req, res, next) => {
  req.isLoggedIn = req.session.isLoggedIn
  next();
})

let dbConnectionPromise = null;
const connectDB = () => {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve();
  }
  if (!dbConnectionPromise) {
    dbConnectionPromise = mongoose.connect(DB_PATH, {
      serverSelectionTimeoutMS: 5000,
    }).catch((err) => {
      dbConnectionPromise = null;
      throw err;
    });
  }
  return dbConnectionPromise;
};

app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.log('Error while connecting to Mongo: ', err);
    res.status(500).send('Database connection error');
  }
});

app.use(authRouter)

app.use(storeRouter);
app.use("/host", (req, res, next) => {
  if (req.isLoggedIn) {
    next();
  } else {
    res.redirect("/login");
  }
});
app.use("/host", hostRouter);

app.use(errorsController.pageNotFound);

const PORT = process.env.PORT || 3000;

if (!process.env.VERCEL) {
  connectDB().then(() => {
    console.log('Connected to Mongo');
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on address http://localhost:${PORT}`);
    });
  }).catch(err => {
    console.log('Error while connecting to Mongo: ', err);
  });
}

module.exports = app;

