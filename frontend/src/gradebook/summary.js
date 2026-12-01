// Plain helpers for gradebook data, shared by the gradebook, roster and
// admin progress screens (and testable without React).

export function formatPercent(value) {
  return value === null || value === undefined ? "—" : `${Number(value).toFixed(2)}%`;
}

// A module counts as complete once every published quiz in it has been taken.
export function moduleComplete(module, student = module) {
  return module.quizCount > 0 && student.completedQuizCount === module.quizCount;
}

// Course-wide progress for administrators, built from the gradebook for every
// module: how many modules each student has finished and their average grade.
export function summarizeProgress(modules) {
  const students = new Map();
  for (const module of modules) {
    for (const student of module.students ?? []) {
      const entry = students.get(student.studentId) ?? {
        id: student.studentId,
        name: student.name,
        email: student.email,
        enrolled: 0,
        completed: 0,
        grades: [],
      };
      entry.enrolled += 1;
      if (moduleComplete(module, student)) entry.completed += 1;
      if (student.grade !== null && student.grade !== undefined) entry.grades.push(student.grade);
      students.set(student.studentId, entry);
    }
  }
  return [...students.values()]
    .map((entry) => ({
      ...entry,
      average: entry.grades.length
        ? Math.round((entry.grades.reduce((sum, grade) => sum + grade, 0) / entry.grades.length) * 100) / 100
        : null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
