const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const bodyParser = require("body-parser");

const app = express();
app.use(cors());
app.use(bodyParser.json());

// MySQL DB config
const dbConfig = {
  host: "localhost",
  user: "root",       // your MySQL username
  password: "1234",   // your MySQL password
  database: "attendance_db" // your database name
};

// --- GET all students ---
app.get("/students", async (req, res) => {
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    const [rows] = await connection.execute("SELECT id, name, roll FROM students");
    res.json(rows.map(r => ({
      id: r.id,
      name: r.name,
      roll: r.roll,
      status: "none"
    })));
  } catch (err) {
    console.error(err);
    res.status(500).send("DB Error");
  } finally {
    if (connection) await connection.end();
  }
});

// --- POST attendance for multiple students ---
app.post("/attendance", async (req, res) => {
  const { attendances, className, date } = req.body;
  /*
    attendances = [
      { studentId: 1, status: "present" },
      { studentId: 2, status: "absent" },
      ...
    ]
  */
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);

    const sql = `INSERT INTO attendance (student_id, status, class_date, class_name)
                 VALUES (?, ?, ?, ?)`;

    const values = attendances.map(a => [a.studentId, a.status, date, className]);

    // executeMany equivalent using transaction
    await connection.beginTransaction();
    for (const val of values) {
      await connection.execute(sql, val);
    }
    await connection.commit();

    res.send("Attendance saved successfully");
  } catch (err) {
    if (connection) await connection.rollback();
    console.error(err);
    res.status(500).send("DB Error");
  } finally {
    if (connection) await connection.end();
  }
});

// ✅ --- Check attendance by UID with student name & roll ---
app.get("/attendance/:studentId", async (req, res) => {
  const studentIdParam = req.params.studentId;
  let connection;

  try {
    connection = await mysql.createConnection(dbConfig);

    // Support numeric id or roll string
    let [rows] = /^\d+$/.test(studentIdParam)
      ? await connection.execute("SELECT id, name, roll FROM students WHERE id = ?", [parseInt(studentIdParam, 10)])
      : await connection.execute("SELECT id, name, roll FROM students WHERE roll = ?", [studentIdParam]);

    if (!rows || rows.length === 0) {
      return res.json({ message: "Invalid UID. Student not found." });
    }

    const student = rows[0];

    // Fetch attendance records
    const [attendanceRows] = await connection.execute(
      "SELECT status FROM attendance WHERE student_id = ?",
      [student.id]
    );

    const totalClasses = attendanceRows.length;
    let totalAttendance = 0;

    attendanceRows.forEach(r => {
      const status = (r.status || "").toLowerCase();
      if (status === "present") totalAttendance += 1;
      else if (status === "late") totalAttendance += 0.5;
    });

    if (totalClasses === 0) {
      return res.json({
        name: student.name,
        roll: student.roll,
        totalClasses: 0,
        totalAttendance: 0,
        percentage: "0.00",
        message: "No attendance records found for this UID."
      });
    }

    const percentage = ((totalAttendance / totalClasses) * 100).toFixed(2);

    res.json({
      name: student.name,
      roll: student.roll,
      totalClasses,
      totalAttendance,
      percentage
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "DB Error" });
  } finally {
    if (connection) await connection.end();
  }
});

app.listen(5000, () => console.log("Server running on http://localhost:5000"));
