const jwt = require("jsonwebtoken");

const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "No token provided" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ error: "Invalid token" });
  }
};

// Alias for authMiddleware
const authenticateToken = authMiddleware;

const authorizeRole = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return res
        .status(403)
        .json({ error: `Access denied. Required role: ${roles.join(" or ")}` });
    }
    next();
  };
};

const adminMiddleware = (req, res, next) => {
  if (req.user?.role !== "ADMIN") {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
};

const studentMiddleware = (req, res, next) => {
  if (req.user?.role !== "STUDENT") {
    return res.status(403).json({ error: "Student access required" });
  }
  next();
};

module.exports = {
  authMiddleware,
  authenticateToken,
  authorizeRole,
  adminMiddleware,
  studentMiddleware,
};
