import { z } from "zod";

/** Arabic validation messages (spec §16: Zod with clear Arabic messages). */
z.config({
  customError: (issue) => {
    switch (issue.code) {
      case "invalid_type":
        return issue.input === undefined ? "هذا الحقل مطلوب" : "القيمة المدخلة غير صحيحة";
      case "too_small":
        return issue.origin === "string" ? `يجب ألا يقل عن ${String(issue.minimum)} أحرف على الأقل` : `أقل قيمة مسموحة ${String(issue.minimum)}`;
      case "too_big":
        return issue.origin === "string" ? `الحد الأقصى ${String(issue.maximum)} حرف` : `أعلى قيمة مسموحة ${String(issue.maximum)}`;
      case "invalid_format":
        if (issue.format === "email") return "البريد الإلكتروني غير صحيح";
        return "الصيغة غير صحيحة";
      default:
        return undefined;
    }
  },
});
