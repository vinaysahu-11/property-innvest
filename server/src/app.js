const express = require('express');
const compression = require('compression');
const cors = require('cors');
const helmet = require('helmet');
const connectDB = require('./config/db');
const { ensureInitialSeed } = require('./seed/seedData');
const errorHandler = require('./middleware/errorHandler');
const { getUploadDir } = require('./middleware/upload');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const planRoutes = require('./routes/planRoutes');
const investmentRoutes = require('./routes/investmentRoutes');
const walletRoutes = require('./routes/walletRoutes');
const rechargeRoutes = require('./routes/rechargeRoutes');
const withdrawalRoutes = require('./routes/withdrawalRoutes');
const referralRoutes = require('./routes/referralRoutes');
const scratchCardRoutes = require('./routes/scratchCardRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const adminRoutes = require('./routes/adminRoutes');
const chatRoutes = require('./routes/chatRoutes');

const app = express();
app.disable('x-powered-by');
app.use(compression({ threshold: 512 }));
app.use(helmet({ contentSecurityPolicy: false }));

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '2mb' }));
const staticUploadOpts = { maxAge: '7d', immutable: false };
app.use('/uploads/properties', express.static(getUploadDir('properties'), staticUploadOpts));
app.use('/uploads/chat', express.static(getUploadDir('chat'), staticUploadOpts));
app.use('/uploads/proofs', express.static(getUploadDir('proofs'), staticUploadOpts));

// Ensure DB connection & single-flight initial seed across serverless cold starts
let seededOnce = false;
let seedPromise = null;
app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    if (!seededOnce) {
      if (!seedPromise) {
        seedPromise = ensureInitialSeed()
          .then(() => {
            seededOnce = true;
          })
          .catch((err) => {
            seedPromise = null;
            throw err;
          });
      }
      await seedPromise;
    }
    next();
  } catch (err) {
    next(err);
  }
});

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    service: 'PropVault Property Investment API',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/plans', planRoutes);
app.use('/api/investments', investmentRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/recharge', rechargeRoutes);
app.use('/api/withdrawals', withdrawalRoutes);
app.use('/api/referrals', referralRoutes);
app.use('/api/scratch-cards', scratchCardRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found.' });
});

app.use(errorHandler);

module.exports = app;
