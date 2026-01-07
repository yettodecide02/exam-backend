require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { authMiddleware } = require("./middleware/auth");

// Import routes
const authRoutes = require("./routes/auth");
const questionsRoutes = require("./routes/questions");
const examsRoutes = require("./routes/exams");
const submissionsRoutes = require("./routes/submissions");
const adminRoutes = require("./routes/admin");
const examkeysRoutes = require("./routes/examkeys");

const app = express();

// Middleware
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cors());

// Routes

app.use("/api/auth", authRoutes);

// Questions routes
app.use("/api/questions", questionsRoutes);

// Exams routes
app.use("/api/exams", examsRoutes);

// Exam Keys routes
app.use("/api/examkeys", examkeysRoutes);

// Submissions routes
app.use("/api/submissions", submissionsRoutes);

// Admin routes
app.use("/api/admin", adminRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({ message: "Server is running" });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
