const express = require("express");
const { PrismaClient } = require("@prisma/client");
const {
  authMiddleware,
  adminMiddleware,
  studentMiddleware,
} = require("../middleware/auth");

const router = express.Router();
const prisma = new PrismaClient();

// Create exam (Admin only)
router.post("/", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { title, description, totalDuration, scheduledTime } = req.body;

    if (!title || !totalDuration) {
      return res
        .status(400)
        .json({ error: "Title and total duration are required" });
    }

    const exam = await prisma.exam.create({
      data: {
        title,
        description: description || null,
        totalDuration: Number(totalDuration),
        scheduledTime: scheduledTime ? new Date(scheduledTime) : null,
        status: "DRAFT",
      },
    });

    res.status(201).json({ message: "Exam created", exam });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get all exams for admin (with draft and published)
router.get("/admin/all", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const exams = await prisma.exam.findMany({
      include: {
        examQuestions: {
          include: {
            question: {
              include: {
                options: {
                  orderBy: { order: "asc" },
                },
              },
            },
          },
          orderBy: { order: "asc" },
        },
        _count: {
          select: { studentSubmissions: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ exams });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get published exams for student
router.get("/", authMiddleware, studentMiddleware, async (req, res) => {
  try {
    const now = new Date();

    const exams = await prisma.exam.findMany({
      where: { status: "PUBLISHED" },
      include: {
        _count: {
          select: {
            examQuestions: true,
            examKeys: true, // 👈 count keys
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const examsWithStatus = exams.map((exam) => {
      let accessStatus = "not_scheduled";
      let accessibleAt = null;
      let canAccess = false;

      if (exam.scheduledTime) {
        const fiveMinBefore = new Date(
          exam.scheduledTime.getTime() - 5 * 60 * 1000
        );
        const examEndTime = new Date(
          exam.scheduledTime.getTime() + exam.totalDuration * 60 * 1000
        );

        if (now < fiveMinBefore) {
          accessStatus = "not_yet";
          accessibleAt = fiveMinBefore;
        } else if (now >= fiveMinBefore && now <= examEndTime) {
          accessStatus = "available";
          canAccess = true;
        } else {
          accessStatus = "expired";
        }
      } else {
        accessStatus = "available";
        canAccess = true;
      }

      return {
        ...exam,
        hasAnswerKey: exam._count.examKeys > 0, // ✅ key exists
        accessStatus,
        accessibleAt,
        canAccess,
      };
    });

    res.json({ exams: examsWithStatus });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});


// Get single exam with questions (student)
router.get("/:id", authMiddleware, studentMiddleware, async (req, res) => {
  try {
    const exam = await prisma.exam.findUnique({
      where: { id: parseInt(req.params.id) },
      include: {
        examQuestions: {
          include: {
            question: {
              include: {
                options: {
                  orderBy: { order: "asc" },
                  select: {
                    id: true,
                    optionText: true,
                    optionImage: true,
                    order: true,
                  },
                },
              },
            },
          },
          orderBy: { order: "asc" },
        },
      },
    });

    if (!exam || exam.status !== "PUBLISHED") {
      return res.status(404).json({ error: "Exam not found or not published" });
    }

    // Check access window: can open 5 min before, closes at scheduled end time
    const now = new Date();
    let canAccess = true;
    let accessMessage = "Exam available";

    if (exam.scheduledTime) {
      const fiveMinBefore = new Date(exam.scheduledTime.getTime() - 5 * 60000);
      const examEndTime = new Date(
        exam.scheduledTime.getTime() + exam.totalDuration * 60000
      );

      if (now < fiveMinBefore) {
        canAccess = false;
        accessMessage = `Exam opens at ${fiveMinBefore.toLocaleString()}`;
      } else if (now > examEndTime) {
        canAccess = false;
        accessMessage = "Exam time has expired";
      } else if (now < exam.scheduledTime) {
        accessMessage = `Exam will start at ${exam.scheduledTime.toLocaleString()}`;
      }
    }

    res.json({
      exam,
      canAccess,
      accessMessage,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Add questions to exam (Admin only)
router.post(
  "/:id/questions",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { questionIds } = req.body;

      if (!questionIds || questionIds.length === 0) {
        return res.status(400).json({ error: "Question IDs are required" });
      }

      const examId = parseInt(req.params.id);

      // Delete existing questions
      await prisma.examQuestion.deleteMany({
        where: { examId },
      });

      // Create new exam questions
      const examQuestions = await prisma.examQuestion.createMany({
        data: questionIds.map((qId, index) => ({
          examId,
          questionId: qId,
          order: index + 1,
        })),
      });

      res.json({
        message: "Questions added to exam",
        count: examQuestions.count,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// Publish exam (Admin only)
router.patch(
  "/:id/publish",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const exam = await prisma.exam.update({
        where: { id: parseInt(req.params.id) },
        data: { status: "PUBLISHED" },
      });

      res.json({ message: "Exam published", exam });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// Close exam (Admin only)
router.patch(
  "/:id/close",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const exam = await prisma.exam.update({
        where: { id: parseInt(req.params.id) },
        data: { status: "CLOSED" },
      });

      res.json({ message: "Exam closed", exam });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// Update exam (Admin only)
router.put("/:id", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { title, description, totalDuration, scheduledTime } = req.body;

    const exam = await prisma.exam.update({
      where: { id: parseInt(req.params.id) },
      data: {
        title,
        description,
        totalDuration,
        scheduledTime: scheduledTime ? new Date(scheduledTime) : null,
      },
      include: {
        examQuestions: {
          include: {
            question: {
              include: {
                options: {
                  orderBy: { order: "asc" },
                },
              },
            },
          },
          orderBy: { order: "asc" },
        },
      },
    });

    res.json({ message: "Exam updated", exam });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
