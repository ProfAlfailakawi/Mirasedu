/** An exam warning must belong to an active, server-recorded attempt. */
export function isActiveExamWarning(
  studentId: unknown,
  examId: unknown,
  sessionId: unknown,
  exam: { id?: unknown } | null | undefined,
  session: { studentId?: unknown; examId?: unknown; sessionId?: unknown; status?: unknown } | null | undefined,
): boolean {
  const student = String(studentId || "").trim();
  const examKey = String(examId || "").trim();
  const sessionKey = String(sessionId || "").trim();
  return Boolean(student && examKey && sessionKey && exam && session &&
    String(exam.id) === examKey && String(session.studentId) === student &&
    String(session.examId) === examKey && String(session.sessionId) === sessionKey &&
    session.status === "active");
}
