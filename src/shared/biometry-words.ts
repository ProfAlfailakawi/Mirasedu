/**
 * Sign-in wording that matches the device's biometry.
 *
 * The iOS app tells the page what the hardware has before the first script runs
 * (`window.__mirasBiometry`, from LAContext.biometryType in MainViewController.swift):
 * Face ID reads «افتح بوجهك», Touch ID «افتح ببصمتك». A browser cannot know whether a
 * passkey uses a face, a finger or a PIN, so it gets a neutral line.
 */
export type MirasBiometryKind = "face" | "touch" | "optic" | "none";

export interface MirasBiometryWords {
  /** The unlock button label. */
  unlock: string;
  /** «الدخول …» suffix: بالوجه / بالبصمة / بقفل الجهاز. */
  method: string;
  /** The system refused the credential (NotAllowedError or a server rejection). */
  mismatch: string;
  /** The person cancelled the system sheet. */
  cancelled: string;
  /** The device or browser has no passkey support. */
  unsupported: string;
  /** Any other failure. */
  failed: string;
}

export function normalizeBiometryKind(value: unknown): MirasBiometryKind {
  return value === "face" || value === "touch" || value === "optic" ? value : "none";
}

export function readBiometryKind(): MirasBiometryKind {
  try {
    return normalizeBiometryKind((globalThis as any).__mirasBiometry);
  } catch {
    return "none";
  }
}

const FALLBACK = "حاول مرة أخرى أو استخدم كلمة المرور.";

export function biometryWords(kind: MirasBiometryKind = readBiometryKind()): MirasBiometryWords {
  switch (kind) {
    case "face":
      return {
        unlock: "افتح بوجهك",
        method: "بالوجه",
        mismatch: `الوجه غير مطابق أو لم يُعتمد. ${FALLBACK}`,
        cancelled: "أُلغي التحقق بالوجه.",
        unsupported: "هذا الجهاز لا يدعم الدخول بالوجه.",
        failed: `تعذّر الدخول بالوجه. ${FALLBACK}`,
      };
    case "touch":
      return {
        unlock: "افتح ببصمتك",
        method: "بالبصمة",
        mismatch: `البصمة غير مطابقة أو لم تُعتمد. ${FALLBACK}`,
        cancelled: "أُلغي التحقق بالبصمة.",
        unsupported: "هذا الجهاز لا يدعم الدخول بالبصمة.",
        failed: `تعذّر الدخول بالبصمة. ${FALLBACK}`,
      };
    case "optic":
      return {
        unlock: "افتح بعينك",
        method: "بالعين",
        mismatch: `العين غير مطابقة أو لم تُعتمد. ${FALLBACK}`,
        cancelled: "أُلغي التحقق بالعين.",
        unsupported: "هذا الجهاز لا يدعم الدخول بالعين.",
        failed: `تعذّر الدخول بالعين. ${FALLBACK}`,
      };
    default:
      return {
        unlock: "افتح بقفل جهازك",
        method: "بقفل الجهاز",
        mismatch: `لم يتم التحقق من هويتك. ${FALLBACK}`,
        cancelled: "أُلغي التحقق.",
        unsupported: "هذا الجهاز لا يدعم الدخول السريع.",
        failed: `تعذّر الدخول السريع. ${FALLBACK}`,
      };
  }
}
