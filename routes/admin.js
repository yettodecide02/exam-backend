const express = require("express");
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");
const XLSX = require("xlsx");

const router = express.Router();
const prisma = new PrismaClient();

// Apply auth and admin middleware to all routes
router.use(authMiddleware, adminMiddleware);

// Create Student (Admin only)
router.post("/students", async (req, res) => {
  try {
    const { rollNo, password, name } = req.body;

    if (!rollNo || !password || !name) {
      return res
        .status(400)
        .json({ error: "Roll No, password, and name are required" });
    }

    const existingUser = await prisma.user.findUnique({ where: { rollNo } });
    if (existingUser) {
      return res.status(400).json({ error: "Roll No already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const student = await prisma.user.create({
      data: {
        rollNo,
        password: hashedPassword,
        name,
        role: "STUDENT",
        createdByAdminId: req.user.id,
      },
    });

    res.status(201).json({
      message: "Student created successfully",
      student: {
        id: student.id,
        rollNo: student.rollNo,
        name: student.name,
        plainPassword: password, // Return plain password so admin can note it
        role: student.role,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get all students created by this admin
router.get("/students", async (req, res) => {
  try {
    const students = await prisma.user.findMany({
      where: { createdByAdminId: req.user.id, role: "STUDENT" },
      include: {
        studentSubmissions: {
          include: { result: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      students: students.map((student) => ({
        id: student.id,
        rollNo: student.rollNo,
        name: student.name,
        role: student.role,
        createdAt: student.createdAt,
        examsTaken: student.studentSubmissions.length,
        averageScore: student.studentSubmissions.filter((s) => s.result).length
          ? (
              student.studentSubmissions.reduce(
                (sum, sub) => sum + (sub.result?.percentage || 0),
                0
              ) / student.studentSubmissions.filter((s) => s.result).length
            ).toFixed(2)
          : null,
      })),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get specific student details (showing password field for admin reference)
router.get("/students/:id", async (req, res) => {
  try {
    const student = await prisma.user.findUnique({
      where: { id: parseInt(req.params.id) },
      include: {
        studentSubmissions: {
          include: {
            exam: {
              include: {
                examQuestions: {
                  include: { question: true },
                  orderBy: { order: "asc" },
                },
              },
            },
            result: true,
            answers: {
              include: { question: true },
            },
          },
          orderBy: { startTime: "desc" },
        },
      },
    });

    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }

    if (student.createdByAdminId !== req.user.id) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    res.json({
      student: {
        id: student.id,
        rollNo: student.rollNo,
        name: student.name,
        role: student.role,
        createdAt: student.createdAt,
        submissions: student.studentSubmissions.map((sub) => {
          // Build a map of question IDs to student answers
          const answerMap = {};
          sub.answers.forEach((ans) => {
            answerMap[ans.questionId] = ans.selectedAnswer;
          });

          // Build question details
          const questionDetails = sub.exam.examQuestions.map((eq) => {
            const attempted = answerMap.hasOwnProperty(eq.questionId);
            const selectedAnswer = answerMap[eq.questionId];
            const correctAnswer = eq.question.correctAnswer;
            const correct = attempted && selectedAnswer === correctAnswer;

            return {
              order: eq.order,
              questionText: eq.question.questionText,
              questionId: eq.question.id,
              attempted,
              selectedAnswer: selectedAnswer || null,
              correctAnswer: correctAnswer,
              correct,
            };
          });

          return {
            id: sub.id,
            examId: sub.examId,
            exam: {
              title: sub.exam.title,
            },
            startTime: sub.startTime,
            endTime: sub.endTime,
            submitted: sub.submitted,
            score: sub.score,
            result: sub.result
              ? {
                  totalMarks: sub.result.totalMarks,
                  obtainedMarks: sub.result.obtainedMarks,
                  percentage: sub.result.percentage,
                  correctAnswers: sub.result.correctAnswers,
                  totalQuestions: sub.result.totalQuestions,
                  questionDetails,
                }
              : null,
            answerCount: sub.answers.length,
          };
        }),
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Update student name
router.put("/students/:id", async (req, res) => {
  try {
    const { name } = req.body;
    const studentId = parseInt(req.params.id);

    const student = await prisma.user.findUnique({ where: { id: studentId } });

    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }

    if (student.createdByAdminId !== req.user.id) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    const updatedStudent = await prisma.user.update({
      where: { id: studentId },
      data: { name },
    });

    res.json({
      message: "Student updated successfully",
      student: {
        id: updatedStudent.id,
        rollNo: updatedStudent.rollNo,
        name: updatedStudent.name,
        role: updatedStudent.role,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Delete student
router.delete("/students/:id", async (req, res) => {
  try {
    const studentId = parseInt(req.params.id);

    const student = await prisma.user.findUnique({ where: { id: studentId } });

    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }

    if (student.createdByAdminId !== req.user.id) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    await prisma.user.delete({ where: { id: studentId } });

    res.json({ message: "Student deleted successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get exam report with detailed statistics
router.get(
  "/exams/:examId/report",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const examId = parseInt(req.params.examId);

      const exam = await prisma.exam.findUnique({
        where: { id: examId },
        include: {
          examQuestions: {
            include: { question: true },
            orderBy: { order: "asc" },
          },
          studentSubmissions: {
            include: {
              student: true,
              result: true,
              answers: {
                include: { question: true },
              },
            },
          },
        },
      });

      if (!exam) {
        return res.status(404).json({ error: "Exam not found" });
      }

      // Verify admin owns this exam by checking if any of their students took it
      const adminStudents = await prisma.user.findMany({
        where: { createdByAdminId: req.user.id },
        select: { id: true },
      });
      const adminStudentIds = adminStudents.map((s) => s.id);

      const adminSubmissions = exam.studentSubmissions.filter((sub) =>
        adminStudentIds.includes(sub.studentId)
      );

      if (adminSubmissions.length === 0) {
        return res
          .status(403)
          .json({ error: "No students from your list took this exam" });
      }

      // Calculate statistics
      const totalStudents = adminStudents.length;
      const attemptedStudents = adminSubmissions.length;
      const attendancePercentage =
        totalStudents > 0
          ? ((attemptedStudents / totalStudents) * 100).toFixed(2)
          : 0;

      const results = adminSubmissions.filter((sub) => sub.result);
      const scores = results.map((sub) => sub.result.percentage);

      const avgScore =
        scores.length > 0
          ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)
          : 0;

      // Question-wise accuracy
      const questionStats = {};
      exam.examQuestions.forEach((eq) => {
        questionStats[eq.questionId] = {
          questionId: eq.questionId,
          order: eq.order,
          questionText: eq.question.questionText.substring(0, 100),
          totalAttempts: 0,
          correctAnswers: 0,
          accuracy: 0,
        };
      });

      adminSubmissions.forEach((sub) => {
        sub.answers.forEach((answer) => {
          if (questionStats[answer.questionId]) {
            questionStats[answer.questionId].totalAttempts++;
            if (answer.selectedAnswer === answer.question.correctAnswer) {
              questionStats[answer.questionId].correctAnswers++;
            }
          }
        });
      });

      Object.keys(questionStats).forEach((qId) => {
        const stats = questionStats[qId];
        if (stats.totalAttempts > 0) {
          stats.accuracy = (
            (stats.correctAnswers / stats.totalAttempts) *
            100
          ).toFixed(2);
        }
      });

      res.json({
        exam: {
          id: exam.id,
          title: exam.title,
          description: exam.description,
          totalDuration: exam.totalDuration,
          scheduledTime: exam.scheduledTime,
          status: exam.status,
        },
        statistics: {
          totalStudents,
          attemptedStudents,
          attendancePercentage: parseFloat(attendancePercentage),
          averageScore: parseFloat(avgScore),
          highestScore: scores.length > 0 ? Math.max(...scores) : 0,
          lowestScore: scores.length > 0 ? Math.min(...scores) : 0,
        },
        submissions: adminSubmissions.map((sub) => ({
          studentId: sub.studentId,
          studentName: sub.student.name,
          studentRollNo: sub.student.rollNo,
          startTime: sub.startTime,
          endTime: sub.endTime,
          submitted: sub.submitted,
          score: sub.score,
          percentage: sub.result?.percentage || 0,
          correctAnswers: sub.result?.correctAnswers || 0,
          totalQuestions: sub.result?.totalQuestions || 0,
        })),
        questionStats: Object.values(questionStats).sort(
          (a, b) => a.order - b.order
        ),
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);
function safeFileName(name) {
  return name
    .replace(/[\r\n]+/g, " ")
    .replace(/[^a-zA-Z0-9 _.-]/g, "")
    .trim()
    .substring(0, 100);
}

// router.get(
//   "/exams/:examId/report/excel",
//   authMiddleware,
//   adminMiddleware,
//   async (req, res) => {
//     try {
//       const examId = Number(req.params.examId);
//       if (!examId || isNaN(examId)) {
//         return res.status(400).json({ error: "Invalid exam id" });
//       }

//       const exam = await prisma.exam.findUnique({
//         where: { id: examId },
//         include: {
//           examQuestions: {
//             orderBy: { order: "asc" },
//             include: { question: true },
//           },
//           studentSubmissions: {
//             include: {
//               student: true,
//               result: true,
//               answers: {
//                 include: { question: true },
//               },
//             },
//           },
//         },
//       });

//       if (!exam) {
//         return res.status(404).json({ error: "Exam not found" });
//       }

//       const adminStudents = await prisma.user.findMany({
//         where: { createdByAdminId: req.user.id },
//         select: { id: true },
//       });

//       if (adminStudents.length === 0) {
//         return res
//           .status(400)
//           .json({ error: "No students found for this admin" });
//       }

//       const adminStudentIds = adminStudents.map((s) => s.id);

//       const adminSubmissions = exam.studentSubmissions.filter((sub) =>
//         adminStudentIds.includes(sub.studentId)
//       );

//       if (adminSubmissions.length === 0) {
//         return res
//           .status(403)
//           .json({ error: "No students from your list took this exam" });
//       }

//       /* ---------- Workbook ---------- */
//       const workbook = XLSX.utils.book_new();

//       const totalStudents = adminStudents.length;
//       const attemptedStudents = adminSubmissions.length;

//       const scores = adminSubmissions
//         .map((s) => s.result?.percentage)
//         .filter((p) => typeof p === "number");

//       /* ---------- Summary Sheet ---------- */
//       const summaryData = [
//         { Metric: "Exam Title", Value: exam.title },
//         { Metric: "Total Duration (minutes)", Value: exam.totalDuration },
//         {
//           Metric: "Scheduled Time",
//           Value: exam.scheduledTime
//             ? new Date(exam.scheduledTime).toLocaleString()
//             : "N/A",
//         },
//         { Metric: "Total Students", Value: totalStudents },
//         { Metric: "Students Attempted", Value: attemptedStudents },
//         {
//           Metric: "Attendance %",
//           Value:
//             totalStudents > 0
//               ? ((attemptedStudents / totalStudents) * 100).toFixed(2)
//               : "0.00",
//         },
//         {
//           Metric: "Average Score %",
//           Value:
//             scores.length > 0
//               ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)
//               : "0.00",
//         },
//         {
//           Metric: "Highest Score %",
//           Value: scores.length > 0 ? Math.max(...scores) : 0,
//         },
//         {
//           Metric: "Lowest Score %",
//           Value: scores.length > 0 ? Math.min(...scores) : 0,
//         },
//         { Metric: "Export Date", Value: new Date().toLocaleString() },
//       ];

//       const summarySheet = XLSX.utils.json_to_sheet(summaryData);
//       summarySheet["!cols"] = [{ wch: 30 }, { wch: 25 }];
//       XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

//       /* ---------- Submissions Sheet ---------- */
//       const submissionsData = adminSubmissions.map((sub) => ({
//         "Student Name": sub.student?.name || "N/A",
//         "Roll No": sub.student?.rollNo || "N/A",
//         "Start Time": sub.startTime
//           ? new Date(sub.startTime).toLocaleString()
//           : "N/A",
//         "End Time": sub.endTime
//           ? new Date(sub.endTime).toLocaleString()
//           : "N/A",
//         Submitted: sub.submitted ? "Yes" : "No",
//         Score: sub.score ?? "N/A",
//         "Percentage %": sub.result?.percentage ?? "N/A",
//         "Correct Answers": sub.result?.correctAnswers ?? 0,
//         "Total Questions": sub.result?.totalQuestions ?? 0,
//       }));

//       const submissionsSheet = XLSX.utils.json_to_sheet(submissionsData);
//       submissionsSheet["!cols"] = [
//         { wch: 20 },
//         { wch: 12 },
//         { wch: 22 },
//         { wch: 22 },
//         { wch: 10 },
//         { wch: 10 },
//         { wch: 14 },
//         { wch: 18 },
//         { wch: 18 },
//       ];

//       XLSX.utils.book_append_sheet(workbook, submissionsSheet, "Submissions");

//       /* ---------- Question Analytics ---------- */
//       const questionStats = {};

//       exam.examQuestions.forEach((eq) => {
//         questionStats[eq.questionId] = {
//           "Question #": eq.order,
//           Subject: eq.question?.subject || "N/A",
//           "Question Text": eq.question?.questionText
//             ? eq.question.questionText.substring(0, 100)
//             : "[Image / No text]",
//           "Total Attempts": 0,
//           "Correct Answers": 0,
//           "Accuracy %": 0,
//         };
//       });

//       adminSubmissions.forEach((sub) => {
//         sub.answers.forEach((ans) => {
//           const stat = questionStats[ans.questionId];
//           if (!stat) return;

//           stat["Total Attempts"]++;

//           if (
//             ans.question &&
//             ans.selectedAnswer === ans.question.correctAnswer
//           ) {
//             stat["Correct Answers"]++;
//           }
//         });
//       });

//       Object.values(questionStats).forEach((stat) => {
//         if (stat["Total Attempts"] > 0) {
//           stat["Accuracy %"] = (
//             (stat["Correct Answers"] / stat["Total Attempts"]) *
//             100
//           ).toFixed(2);
//         }
//       });

//       const questionsSheet = XLSX.utils.json_to_sheet(
//         Object.values(questionStats).sort(
//           (a, b) => a["Question #"] - b["Question #"]
//         )
//       );

//       questionsSheet["!cols"] = [
//         { wch: 10 },
//         { wch: 12 },
//         { wch: 50 },
//         { wch: 16 },
//         { wch: 18 },
//         { wch: 14 },
//       ];

//       XLSX.utils.book_append_sheet(
//         workbook,
//         questionsSheet,
//         "Question Analytics"
//       );

//       /* ---------- Subject-Wise Report ---------- */
//       const subjectStats = {};

//       exam.examQuestions.forEach((eq) => {
//         const subject = eq.question?.subject || "UNKNOWN";
//         if (!subjectStats[subject]) {
//           subjectStats[subject] = {
//             totalQuestions: 0,
//             totalMarks: 0,
//             studentPerformance: {},
//           };
//         }
//         subjectStats[subject].totalQuestions++;
//         subjectStats[subject].totalMarks += eq.question?.marks || 0;
//       });

//       adminSubmissions.forEach((sub) => {
//         const studentId = sub.studentId;
//         const studentName = sub.student?.name || "N/A";
//         const rollNo = sub.student?.rollNo || "N/A";

//         sub.answers.forEach((ans) => {
//           const subject = ans.question?.subject || "UNKNOWN";
//           if (!subjectStats[subject]) return;

//           if (!subjectStats[subject].studentPerformance[studentId]) {
//             subjectStats[subject].studentPerformance[studentId] = {
//               studentName,
//               rollNo,
//               attempted: 0,
//               correct: 0,
//               marksObtained: 0,
//             };
//           }

//           const perf = subjectStats[subject].studentPerformance[studentId];
//           perf.attempted++;

//           if (
//             ans.question &&
//             ans.selectedAnswer === ans.question.correctAnswer
//           ) {
//             perf.correct++;
//             perf.marksObtained += ans.question.marks || 0;
//           }
//         });
//       });

//       const subjectWiseData = [];
//       Object.entries(subjectStats).forEach(([subject, stats]) => {
//         subjectWiseData.push({
//           Subject: subject,
//           "Total Questions": stats.totalQuestions,
//           "Total Marks": stats.totalMarks,
//           "Student Name": "",
//           "Roll No": "",
//           Performance: "",
//         });

//         Object.values(stats.studentPerformance).forEach((perf) => {
//           const accuracy =
//             perf.attempted > 0
//               ? ((perf.correct / perf.attempted) * 100).toFixed(2)
//               : "0.00";
//           subjectWiseData.push({
//             Subject: "",
//             "Total Questions": "",
//             "Total Marks": "",
//             "Student Name": perf.studentName,
//             "Roll No": perf.rollNo,
//             Performance: `${perf.correct}/${perf.attempted} (${accuracy}%) | Marks: ${perf.marksObtained}/${stats.totalMarks}`,
//           });
//         });

//         subjectWiseData.push({
//           Subject: "",
//           "Total Questions": "",
//           "Total Marks": "",
//           "Student Name": "",
//           "Roll No": "",
//           Performance: "",
//         });
//       });

//       const subjectSheet = XLSX.utils.json_to_sheet(subjectWiseData);
//       subjectSheet["!cols"] = [
//         { wch: 15 },
//         { wch: 16 },
//         { wch: 12 },
//         { wch: 20 },
//         { wch: 12 },
//         { wch: 40 },
//       ];
//       XLSX.utils.book_append_sheet(
//         workbook,
//         subjectSheet,
//         "Subject-Wise Report"
//       );

//       /* ---------- Student Question Attempts (All in One Sheet) ---------- */
//       const allStudentAttempts = [];

//       adminSubmissions.forEach((sub) => {
//         const studentName = sub.student?.name || "Unknown";
//         const rollNo = sub.student?.rollNo || "N/A";

//         allStudentAttempts.push({
//           "Student Name": studentName,
//           "Roll No": rollNo,
//           "Q#": "",
//           Subject: "",
//           Question: "--- Student Answers Below ---",
//           "Correct Answer": "",
//           "Student Answer": "",
//           Result: "",
//           Marks: "",
//         });

//         exam.examQuestions.forEach((eq) => {
//           const answer = sub.answers.find(
//             (a) => a.questionId === eq.questionId
//           );
//           const question = eq.question;

//           const isCorrect =
//             answer &&
//             question &&
//             answer.selectedAnswer === question.correctAnswer;

//           allStudentAttempts.push({
//             "Student Name": "",
//             "Roll No": "",
//             "Q#": eq.order,
//             Subject: question?.subject || "N/A",
//             Question: question?.questionText
//               ? question.questionText.substring(0, 60)
//               : "[Image]",
//             "Correct Answer": question?.correctAnswer || "N/A",
//             "Student Answer": answer?.selectedAnswer || "Not Attempted",
//             Result: answer
//               ? isCorrect
//                 ? "✓ Correct"
//                 : "✗ Wrong"
//               : "Not Attempted",
//             Marks: isCorrect ? question?.marks || 0 : 0,
//           });
//         });

//         allStudentAttempts.push({
//           "Student Name": "",
//           "Roll No": "",
//           "Q#": "",
//           Subject: "",
//           Question: "",
//           "Correct Answer": "",
//           "Student Answer": "",
//           Result: "",
//           Marks: "",
//         });
//       });

//       const studentAttemptsSheet = XLSX.utils.json_to_sheet(allStudentAttempts);
//       studentAttemptsSheet["!cols"] = [
//         { wch: 20 },
//         { wch: 12 },
//         { wch: 5 },
//         { wch: 12 },
//         { wch: 40 },
//         { wch: 15 },
//         { wch: 15 },
//         { wch: 15 },
//         { wch: 8 },
//       ];
//       XLSX.utils.book_append_sheet(
//         workbook,
//         studentAttemptsSheet,
//         "Student Attempts"
//       );

//       /* ---------- Send File ---------- */
//       const safeTitle = safeFileName(exam.title || "Exam_Report");
//       const fileName = `${safeTitle}_Report.xlsx`;

//       const buffer = XLSX.write(workbook, {
//         bookType: "xlsx",
//         type: "buffer",
//       });

//       res.setHeader(
//         "Content-Type",
//         "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
//       );

//       res.setHeader(
//         "Content-Disposition",
//         `attachment; filename="${fileName}"`
//       );

//       return res.send(buffer);
//     } catch (err) {
//       console.error("EXAM REPORT EXCEL ERROR:", err);
//       return res.status(500).json({ error: "Failed to generate Excel report" });
//     }
//   }
// );

router.get(
  "/exams/:examId/report/excel",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const examId = Number(req.params.examId);
      if (!examId || isNaN(examId)) {
        return res.status(400).json({ error: "Invalid exam id" });
      }

      const exam = await prisma.exam.findUnique({
        where: { id: examId },
        include: {
          examQuestions: {
            orderBy: { order: "asc" },
            include: { question: true },
          },
          studentSubmissions: {
            include: {
              student: true,
              result: true,
              answers: {
                include: { question: true },
              },
            },
          },
        },
      });

      if (!exam) {
        return res.status(404).json({ error: "Exam not found" });
      }

      const adminStudents = await prisma.user.findMany({
        where: { createdByAdminId: req.user.id },
        select: { id: true },
      });

      if (adminStudents.length === 0) {
        return res
          .status(400)
          .json({ error: "No students found for this admin" });
      }

      const adminStudentIds = adminStudents.map((s) => s.id);

      const adminSubmissions = exam.studentSubmissions.filter((sub) =>
        adminStudentIds.includes(sub.studentId)
      );

      if (adminSubmissions.length === 0) {
        return res
          .status(403)
          .json({ error: "No students from your list took this exam" });
      }

      /* ---------- Calculate Subject-wise Marks ---------- */
      const studentMarks = adminSubmissions.map((sub) => {
        const marks = {
          studentName: sub.student?.name || "N/A",
          rollNo: sub.student?.rollNo || "N/A",
          MATH: 0,
          PHYSICS: 0,
          CHEMISTRY: 0,
          total: 0,
        };

        sub.answers.forEach((ans) => {
          const question = ans.question;
          if (!question) return;

          const isCorrect = ans.selectedAnswer === question.correctAnswer;
          const subject = question.subject;
          const questionMarks = question.marks || 0;

          if (isCorrect) {
            // Correct answer: add marks
            if (subject === "MATH") marks.MATH += questionMarks;
            else if (subject === "PHYSICS") marks.PHYSICS += questionMarks;
            else if (subject === "CHEMISTRY") marks.CHEMISTRY += questionMarks;

            marks.total += questionMarks;
          } else {
            // Wrong answer: subtract 1 mark (negative marking)
            if (subject === "MATH") marks.MATH -= 1;
            else if (subject === "PHYSICS") marks.PHYSICS -= 1;
            else if (subject === "CHEMISTRY") marks.CHEMISTRY -= 1;

            marks.total -= 1;
          }
        });

        return marks;
      });

      // Sort by total marks in descending order
      studentMarks.sort((a, b) => b.total - a.total);

      /* ---------- Create Excel Workbook ---------- */
      const workbook = XLSX.utils.book_new();

      const excelData = studentMarks.map((student) => ({
        "Student Name": student.studentName,
        "Roll No": student.rollNo,
        Physics: student.PHYSICS,
        Chemistry: student.CHEMISTRY,
        Maths: student.MATH,
        "Total Marks": student.total,
      }));

      const worksheet = XLSX.utils.json_to_sheet(excelData);
      worksheet["!cols"] = [
        { wch: 25 },
        { wch: 15 },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
        { wch: 15 },
      ];

      XLSX.utils.book_append_sheet(workbook, worksheet, "Student Marks");

      /* ---------- Send File ---------- */
      const safeTitle = safeFileName(exam.title || "Exam_Report");
      const fileName = `${safeTitle}_Marks.xlsx`;

      const buffer = XLSX.write(workbook, {
        bookType: "xlsx",
        type: "buffer",
      });

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );

      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fileName}"`
      );

      return res.send(buffer);
    } catch (err) {
      console.error("EXAM REPORT EXCEL ERROR:", err);
      return res.status(500).json({ error: "Failed to generate Excel report" });
    }
  }
);

module.exports = router;
