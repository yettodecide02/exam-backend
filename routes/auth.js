const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");

const router = express.Router();
const prisma = new PrismaClient();

// Register (Admin-only registration)
router.post("/register", async (req, res) => {
  try {
    const { rollNo, password, name } = req.body;

    if (!rollNo || !password || !name) {
      return res
        .status(400)
        .json({ error: "Roll No, password, and name are required" });
    }

    // Check if any admin exists - allow first admin registration without auth
    const adminCount = await prisma.user.count({ where: { role: "ADMIN" } });
    
    // If admin exists, verify request is from an admin
    if (adminCount > 0) {
      if (!req.user || req.user.role !== "ADMIN") {
        return res.status(403).json({ error: "Only admins can create new admin accounts" });
      }
    }

    const existingUser = await prisma.user.findUnique({ where: { rollNo } });
    if (existingUser) {
      return res.status(400).json({ error: "Roll No already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        rollNo,
        password: hashedPassword,
        name,
        role: "ADMIN",
      },
    });

    const token = jwt.sign(
      { id: user.id, rollNo: user.rollNo, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.status(201).json({
      message: "Admin registered successfully",
      user: {
        id: user.id,
        rollNo: user.rollNo,
        name: user.name,
        role: user.role,
      },
      token,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Login
router.post("/login", async (req, res) => {
  try {
    const { rollNo, password } = req.body;

    if (!rollNo || !password) {
      return res
        .status(400)
        .json({ error: "Roll No and password are required" });
    }

    const user = await prisma.user.findUnique({ where: { rollNo } });
    if (!user) {
      return res.status(400).json({ error: "Invalid credentials" });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ error: "Invalid credentials" });
    }

    const token = jwt.sign(
      { id: user.id, rollNo: user.rollNo, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      message: "Login successful",
      user: {
        id: user.id,
        rollNo: user.rollNo,
        name: user.name,
        role: user.role,
      },
      token,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get profile
router.get("/profile", (req, res) => {
  try {
    res.json({
      user: req.user,
    });
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
